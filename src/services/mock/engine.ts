/**
 * MOCK ONLY — simulated Software Factory execution.
 *
 * A single interval interprets the persisted, serializable step queue of each
 * project. Because all progress (queue, waits, streaming position, timestamps)
 * is persisted, a refresh resumes exactly where the simulation left off. This
 * does NOT represent real background execution: nothing runs while the
 * browser is closed; on reopen the simulation simply continues.
 */
import {
  STAGE_KEYS,
  type ConversationEvent,
  type Message,
  type ProjectId,
  type Question,
  type Reference,
  type Review,
  type StageKey,
  type UatScenario,
} from "@/domain/types";
import { emit, getDb, nextId, nowIso, persist, type MockDb, type MockDocument } from "./db";
import { createDesignModel, type DesignComponent, type DesignModel } from "./design-model";
import type { EngineState, HandlerName, Step } from "./engine-types";
import { DOCUMENTS, STAGE_DOCUMENTS } from "./scenario/documents";
import { QUESTIONS, REVIEWS } from "./scenario/script";
import { applicationFiles, cicdFiles } from "./scenario/code";
import { newEngineState } from "./seed";

const TICK_MS = 60;
const CHARS_PER_TICK = 16;
const STEP_GAP_MS = 380;
const ANSWER_GRACE_MS = 3500;
const SIMULATED_REVIEWER_DELAY_MS = 6000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const docId = (projectId: ProjectId, key: string) => `${projectId}__${key}`;
const docKeyOf = (id: string) => id.split("__")[1] ?? id;

function emitP(event: ConversationEvent) {
  emit(event);
}

function touchProject(db: MockDb, pid: ProjectId) {
  db.projects[pid].updatedAt = nowIso();
  emitP({ type: "project.updated", projectId: pid });
  emit({ type: "projects.changed" });
}

function fill(db: MockDb, pid: ProjectId, text: string) {
  const p = db.projects[pid];
  return text
    .replaceAll("{project}", p.name)
    .replaceAll("{appRepo}", p.repositories.application.fullName)
    .replaceAll("{isoRepo}", p.repositories.isoDeliverables.fullName);
}

function resolveRefs(db: MockDb, pid: ProjectId, refs: Reference[] = []): Reference[] {
  const out: Reference[] = [];
  for (const r of refs) {
    if (r.kind === "input" && r.targetId === "*") {
      Object.values(db.inputs)
        .filter((n) => n.projectId === pid && n.kind === "file" && !n.deleted && !n.system)
        .filter((n) => db.inputs[n.parentId ?? ""]?.system !== "human_answer_attachments")
        .slice(0, 6)
        .forEach((n) => out.push({ kind: "input", targetId: n.id, label: n.name }));
    } else if (r.kind === "document") {
      out.push({ ...r, targetId: docId(pid, r.targetId) });
    } else out.push(r);
  }
  return out;
}

function postMessage(
  db: MockDb,
  pid: ProjectId,
  stage: StageKey,
  partial: Partial<Message> & Pick<Message, "kind">,
  stream?: { st: EngineState; text: string },
) {
  const id = nextId("msg");
  const msg = {
    id,
    projectId: pid,
    stage,
    author: { type: "ai" as const },
    content: stream ? "" : (partial.content ?? ""),
    createdAt: nowIso(),
    streaming: Boolean(stream),
    references: [],
    ...partial,
    ...(stream ? { content: "", fullText: stream.text } : {}),
  };
  db.messages[id] = msg;
  if (stream) stream.st.stream = { messageId: id, startedAt: Date.now() };
  emitP({ type: "message.created", projectId: pid, messageId: id });
  return msg;
}

function say(db: MockDb, pid: ProjectId, st: EngineState, text: string, refs: Reference[] = []) {
  postMessage(db, pid, st.stage, { kind: "text", references: refs }, { st, text: fill(db, pid, text) });
}

function status(db: MockDb, pid: ProjectId, stage: StageKey, text: string, refs: Reference[] = []) {
  postMessage(db, pid, stage, { kind: "status", content: fill(db, pid, text), references: refs });
}

function eligibleReviewers(db: MockDb, pid: ProjectId) {
  return db.projects[pid].members
    .filter((m) => db.roleCapabilities[m.roleId]?.includes("stage.review"))
    .map((m) => m.userId);
}

function answerers(db: MockDb, pid: ProjectId) {
  return db.projects[pid].members
    .filter((m) => db.roleCapabilities[m.roleId]?.includes("question.answer"))
    .map((m) => m.userId);
}

function upsertDocument(db: MockDb, pid: ProjectId, key: string, opts: { locked: boolean; round?: number }) {
  const spec = DOCUMENTS[key];
  const id = docId(pid, key);
  const existing = db.documents[id];
  const doc: MockDocument = existing
    ? { ...existing, lockedByAi: opts.locked, processing: opts.locked ? "not_ready" : "ready" }
    : {
        id,
        projectId: pid,
        title: spec.title,
        stage: spec.stage,
        format: "markdown",
        version: 1,
        updatedAt: nowIso(),
        processing: opts.locked ? "not_ready" : "ready",
        lockedByAi: opts.locked,
        editable: true,
        folderId: spec.folder,
        content: fill(db, pid, spec.content),
      };
  if (opts.round) doc.changedInRound = opts.round;
  db.documents[id] = doc;
  emitP({ type: "documents.updated", projectId: pid });
  return doc;
}

function reviseDocument(db: MockDb, pid: ProjectId, key: string, note: string, round?: number) {
  const id = docId(pid, key);
  const doc = db.documents[id];
  if (!doc) return;
  doc.content = `${doc.content.trimEnd()}\n\n${note}\n`;
  doc.version += 1;
  doc.updatedAt = nowIso();
  if (round) doc.changedInRound = round;
  emitP({ type: "documents.updated", projectId: pid });
}

function createQuestions(db: MockDb, pid: ProjectId, st: EngineState, keys: string[], extra?: (q: Question, i: number) => Partial<Question>) {
  const ids: string[] = [];
  const groupId = keys.length > 1 ? nextId("grp") : undefined;
  keys.forEach((key, i) => {
    const spec = QUESTIONS[key];
    const id = nextId("q");
    const base: Question = {
      id,
      projectId: pid,
      stage: st.stage,
      groupId,
      type: spec.type,
      title: spec.title,
      prompt: fill(db, pid, spec.prompt),
      explanation: spec.explanation,
      references: (spec.docRefs ?? [])
        .filter((k) => db.documents[docId(pid, k)])
        .map((k) => ({ kind: "document", targetId: docId(pid, k), label: DOCUMENTS[k].title })),
      options: spec.options,
      recommended: spec.recommended,
      allowAttachments: Boolean(spec.allowAttachments),
      assigneeIds: answerers(db, pid),
      status: "open",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    db.questions[id] = { ...base, ...(extra?.(base, i) ?? {}) };
    ids.push(id);
  });
  return ids;
}

function postQuestions(db: MockDb, pid: ProjectId, st: EngineState, ids: string[], then?: HandlerName, groupTitle?: string) {
  if (groupTitle) ids.forEach((id) => (db.questions[id].groupTitle = groupTitle));
  postMessage(db, pid, st.stage, { kind: "question", questionIds: ids, content: groupTitle ?? "" });
  st.wait = { type: "questions", questionIds: ids, then };
  emit({ type: "projects.changed" });
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

function createReview(db: MockDb, pid: ProjectId, st: EngineState, now: number) {
  const stage = st.stage;
  const spec = REVIEWS[stage];
  const prior = Object.values(db.reviews).filter((r) => r.projectId === pid && r.stage === stage);
  const round = prior.length + 1;
  const docs = [...STAGE_DOCUMENTS[stage]].filter((k) => db.documents[docId(pid, k)]);
  const verification = structuredClone(spec.verification);
  const issues = [...(spec.issues ?? [])];

  if (stage === "testing" && st.vars.perfDeviation) {
    const v = verification.find((x) => x.id === "v3");
    if (v) {
      v.outcome = "warning";
      v.detail = "2.9 s on Exhibitions — accepted as a known deviation";
    }
    issues.push("NFR-02 performance target not met on the Exhibitions page (accepted deviation).");
  }
  let uatScenarios: UatScenario[] | undefined;
  if (stage === "uat") {
    uatScenarios = uatScenarioList(pid, String(st.vars.uat07 ?? "not_tested"));
    const evidence = uatScenarios.flatMap((s) => s.evidenceDocumentIds.map(docKeyOf));
    docs.push(...evidence);
    if (st.vars.uat07 !== "excluded") issues.push("UAT-07 remains Not Tested (third-party ticketing site).");
  }
  if (stage === "cicd") {
    verification.push(
      st.vars.credsDeferred
        ? { id: "v6", label: "Required credentials", outcome: "warning", detail: "Deferred — listed as handoff prerequisites" }
        : { id: "v6", label: "Required credentials", outcome: "pass", detail: "All named entries exist; values not read" },
    );
  }

  const review: Review = {
    id: nextId("rev"),
    projectId: pid,
    stage,
    kind: spec.kind ?? "stage",
    round,
    status: "pending",
    summary: fill(db, pid, spec.summary),
    requiredDocumentIds: docs.map((k) => docId(pid, k)),
    verification,
    unresolvedIssues: issues,
    changesSinceLastRound: (st.vars.pendingChanges as string[] | undefined) ?? [],
    changedDocumentIds: ((st.vars.changedDocs as string[] | undefined) ?? []).map((k) => docId(pid, k)),
    uatScenarios,
    policy: db.projects[pid].approvalPolicy,
    eligibleReviewerIds: eligibleReviewers(db, pid),
    decisions: [],
    createdAt: nowIso(),
  };
  delete st.vars.pendingChanges;
  delete st.vars.changedDocs;
  db.reviews[review.id] = review;
  db.reviewOpens[review.id] = {};
  postMessage(db, pid, stage, { kind: "review", reviewId: review.id, content: review.summary });
  st.wait = { type: "review", reviewId: review.id };

  // Simulated co-reviewers (every eligible reviewer except the signed-in user).
  st.simulatedDecisions = review.eligibleReviewerIds
    .filter((u) => u !== db.currentUserId)
    .map((u) => ({ reviewId: review.id, userId: u, at: now + SIMULATED_REVIEWER_DELAY_MS }));
  emitP({ type: "review.updated", projectId: pid, reviewId: review.id });
  emit({ type: "projects.changed" });
}

function uatScenarioList(pid: ProjectId, uat07: string): UatScenario[] {
  const ev = (n: string) => [docId(pid, `uat-evidence-${n}`)];
  return [
    { id: "UAT-01", title: "Visitor browses featured exhibitions", requirementId: "FR-01", status: "passed", evidenceDocumentIds: ev("01") },
    { id: "UAT-02", title: "Visitor filters exhibitions by date", requirementId: "FR-02", status: "passed", evidenceDocumentIds: ev("02") },
    { id: "UAT-03", title: "Visitor reads exhibition detail", requirementId: "FR-03", status: "passed", evidenceDocumentIds: ev("03") },
    { id: "UAT-04", title: "Visitor checks opening hours", requirementId: "FR-04", status: "passed", evidenceDocumentIds: ev("04") },
    { id: "UAT-05", title: "Editor creates a bilingual exhibition", requirementId: "FR-06", status: "passed", evidenceDocumentIds: ev("05") },
    { id: "UAT-06", title: "Publisher approves scheduled publication", requirementId: "FR-07", status: "passed", evidenceDocumentIds: ev("06") },
    {
      id: "UAT-07",
      title: "Visitor completes purchase on ticketing site",
      requirementId: "FR-05",
      status: "not_tested",
      evidenceDocumentIds: [],
      reason:
        uat07 === "excluded"
          ? "Excluded from acceptance scope by human decision: third-party ticketing provider is outside the delivered system."
          : "Third-party ticketing provider has no test environment; outside the delivered system.",
    },
    { id: "UAT-08", title: "Visitor switches language", requirementId: "FR-08", status: "passed", evidenceDocumentIds: ev("08") },
  ];
}

/** Backend-side decision logic shared by the approval adapter and simulated co-reviewers. */
export function applyDecision(reviewId: string, userId: string, decision: "approved" | "rejected", reason?: string, simulated = false) {
  const db = getDb();
  const review = db.reviews[reviewId];
  if (!review || review.status !== "pending") return review;
  review.decisions = review.decisions.filter((d) => d.userId !== userId);
  review.decisions.push({ userId, decision, reason, decidedAt: nowIso(), simulated: simulated || undefined });
  if (decision === "rejected") review.status = "rejected";
  else {
    const approvedBy = new Set(review.decisions.filter((d) => d.decision === "approved").map((d) => d.userId));
    const done =
      review.policy === "any" ? approvedBy.size > 0 : review.eligibleReviewerIds.every((u) => approvedBy.has(u));
    if (done) review.status = "approved";
  }
  emitP({ type: "review.updated", projectId: review.projectId, reviewId });
  emit({ type: "projects.changed" });
  persist();
  return review;
}

// ---------------------------------------------------------------------------
// Stage transitions
// ---------------------------------------------------------------------------

function completeStage(db: MockDb, pid: ProjectId, st: EngineState) {
  const project = db.projects[pid];
  const idx = STAGE_KEYS.indexOf(st.stage);
  const stage = project.stages[idx];
  stage.status = "completed";
  stage.completedAt = nowIso();

  // Instructions still queued when the stage completes are not applied.
  Object.values(db.messages)
    .filter((m) => m.projectId === pid && m.stage === st.stage && m.queueStatus && m.queueStatus !== "done")
    .forEach((m) => (m.queueStatus = "not_applied"));

  const docCount = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]).length;
  const next = STAGE_KEYS[idx + 1];
  postMessage(db, pid, st.stage, {
    kind: "completion",
    content: `Stage ${idx + 1} completed. ${docCount} work product${docCount === 1 ? "" : "s"} approved.${next ? " The next stage has started automatically." : ""}`,
  });
  emitP({ type: "stage.updated", projectId: pid, stage: st.stage });

  if (next) {
    const ns = project.stages[idx + 1];
    ns.status = "active";
    ns.startedAt = nowIso();
    project.currentStage = next;
    const fresh = newEngineState(next);
    fresh.nextAt = Date.now() + 900;
    db.engine[pid] = fresh;
    emitP({ type: "stage.updated", projectId: pid, stage: next });
  }
  touchProject(db, pid);
}

// ---------------------------------------------------------------------------
// Design (Stage 4)
// ---------------------------------------------------------------------------

function publishDesignBuild(db: MockDb, pid: ProjectId) {
  const model = db.design[pid];
  model.version += 1;
  db.previews[pid].design = { buildId: `design-${model.version}`, verifiedAt: nowIso(), model: structuredClone(model) };
  emitP({ type: "preview.updated", projectId: pid });
}

function findComponent(model: DesignModel, id: string): DesignComponent | undefined {
  for (const s of model.screens) for (const c of s.components) if (c.id === id) return c;
}

const COLORS: Record<string, string> = {
  blue: "#1d4ed8", navy: "#1e3a8a", green: "#15803d", teal: "#0f766e", red: "#b91c1c", orange: "#c2410c",
  purple: "#6d28d9", black: "#111827", gold: "#a16207", pink: "#be185d", gray: "#4b5563", grey: "#4b5563",
};

/** Mock design agent: naive keyword interpretation of a plain-language instruction. */
function applyInstruction(db: MockDb, pid: ProjectId, msg: Message): string {
  const model = db.design[pid];
  const text = msg.content.toLowerCase();
  const targets = (msg.componentRefs ?? []).map((r) => findComponent(model, r.componentId)).filter(Boolean) as DesignComponent[];
  const quoted = msg.content.match(/["“”'‘’]([^"“”'‘’]{1,80})["“”'‘’]/)?.[1];
  const color = Object.keys(COLORS).find((c) => new RegExp(`\\b${c}\\b`).test(text));
  const changes: string[] = [];

  const mark = (c: DesignComponent, note: string) => {
    c.revisedByHuman = true;
    c.revisedNote = note;
    changes.push(`${c.label}: ${note}`);
  };

  if (/\bdate\b/.test(text) && (targets.some((t) => t.type === "filters") || targets.length === 0)) {
    const f = findComponent(model, "exhibitions-filters");
    if (f) {
      f.props.date = true;
      mark(f, "added a date-range filter");
    }
  } else if (targets.length && /\b(hide|remove|delete)\b/.test(text)) {
    targets.forEach((c) => {
      c.hidden = true;
      mark(c, "hidden");
    });
  } else if (targets.length && quoted) {
    const c = targets[0];
    const key = ["cta", "title", "text", "primary"].find((k) => typeof c.props[k] === "string" && (k !== "cta" || /button|cta|label|call/.test(text) || c.type === "cta")) ??
      ["title", "text", "cta", "primary"].find((k) => typeof c.props[k] === "string");
    if (key) {
      c.props[key] = quoted;
      mark(c, `${key === "cta" ? "call-to-action label" : key} set to "${quoted}"`);
    }
  } else if (color) {
    if (targets.length) targets.forEach((c) => { c.props.accent = COLORS[color]; mark(c, `accent colour changed to ${color}`); });
    else {
      model.accent = COLORS[color];
      changes.push(`Site accent colour changed to ${color}`);
    }
  } else if (targets.length && /\b(bigger|larger|increase|prominent)\b/.test(text)) {
    targets.forEach((c) => { c.props.size = "lg"; mark(c, "made more prominent"); });
  } else if (targets.length && /\b(smaller|reduce|compact|decrease)\b/.test(text)) {
    targets.forEach((c) => { c.props.size = "sm"; mark(c, "made more compact"); });
  } else if (targets.length) {
    targets.forEach((c) => { c.props.emphasis = !c.props.emphasis; mark(c, "visual emphasis adjusted"); });
  } else if (quoted) {
    const hero = findComponent(model, "home-hero");
    if (hero) {
      hero.props.title = quoted;
      mark(hero, `title set to "${quoted}"`);
    }
  }

  if (!changes.length) {
    return "I could not map this instruction to a concrete change. Select the component you mean, or use wording such as: make it blue, make it larger, hide it, or set the label to \"Book tickets\".";
  }
  publishDesignBuild(db, pid);
  return `Updated the prototype:\n${changes.map((c) => `- ${c}`).join("\n")}\n\nThe preview now shows design build ${model.version}.`;
}

/** Processes queued Stage 4 instructions one at a time. Returns true when state changed. */
function processInstructions(db: MockDb, pid: ProjectId, st: EngineState, now: number) {
  if (st.processingInstructionId) {
    if (now < (st.instructionDoneAt ?? 0)) return false;
    const msg = db.messages[st.processingInstructionId];
    st.processingInstructionId = undefined;
    if (msg) {
      msg.queueStatus = "done";
      emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
      say(db, pid, st, applyInstruction(db, pid, msg), [{ kind: "preview", targetId: "home", label: "Design preview" }]);
    }
    return true;
  }
  const queued = Object.values(db.messages)
    .filter((m) => m.projectId === pid && m.stage === "design" && m.queueStatus === "queued")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  if (!queued) return false;
  queued.queueStatus = "processing";
  st.processingInstructionId = queued.id;
  st.instructionDoneAt = now + 1600;
  emitP({ type: "message.updated", projectId: pid, messageId: queued.id });
  touchProject(db, pid);
  return true;
}

function hasPendingInstructions(db: MockDb, pid: ProjectId) {
  return Object.values(db.messages).some((m) => m.projectId === pid && m.stage === "design" && (m.queueStatus === "queued" || m.queueStatus === "processing"));
}

type Discrepancy = { kind: "filters" | "cta" | "footer" | "human"; componentId: string; screenId: string };

function computeDiscrepancies(db: MockDb, pid: ProjectId): (Discrepancy & { question: Partial<Question> })[] {
  const model = db.design[pid];
  const out: (Discrepancy & { question: Partial<Question> })[] = [];
  const reqDoc = docId(pid, "requirements-spec");
  const designDoc = docId(pid, "software-design");
  const OPTION_PROTO = { id: "prototype", label: "Update the prototype to match the specification" };
  const OPTION_SPEC = { id: "spec", label: "Update the specification to match the prototype" };
  const OPTION_EDIT = { id: "edit", label: "Return to design editing" };

  const filters = findComponent(model, "exhibitions-filters");
  if (filters && !filters.props.date) {
    out.push({
      kind: "filters", componentId: filters.id, screenId: "exhibitions",
      question: {
        title: "Exhibition filters",
        prompt: "The prototype filters exhibitions by status only. FR-02 requires filtering by status and date range.",
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: filters.revisedByHuman ? "spec" : "prototype" },
        comparison: {
          prototype: { screenId: "exhibitions", componentId: filters.id, label: filters.label, excerpt: `Filters: ${(filters.props.options as string[]).join(", ")}` },
          specification: { documentId: reqDoc, section: "FR-02 Exhibition listing", excerpt: "Visitors can browse exhibitions and filter them by status (current, upcoming, past) and by date range." },
        },
      },
    });
  }
  const hero = findComponent(model, "home-hero");
  if (hero && hero.props.cta !== "Book tickets" && !hero.hidden) {
    out.push({
      kind: hero.revisedByHuman ? "human" : "cta", componentId: hero.id, screenId: "home",
      question: {
        title: "Hero call-to-action label",
        prompt: `The hero button reads "${hero.props.cta}". FR-05 specifies the label "Book tickets" linking to the existing provider.${hero.revisedByHuman ? " This label came from your design instruction." : ""}`,
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: hero.revisedByHuman ? "spec" : "prototype" },
        comparison: {
          prototype: { screenId: "home", componentId: hero.id, label: hero.label, excerpt: `Button: "${hero.props.cta}"` },
          specification: { documentId: reqDoc, section: "FR-05 Ticket booking link", excerpt: 'Calls to action use the label "Book tickets" and open the provider\'s site.' },
        },
      },
    });
  }
  const footer = findComponent(model, "home-footer");
  if (footer && !footer.props.accessibilityLink) {
    out.push({
      kind: "footer", componentId: footer.id, screenId: "home",
      question: {
        title: "Accessibility statement link",
        prompt: "The footer has no link to an accessibility statement. NFR-01 requires one on every page.",
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: "prototype" },
        comparison: {
          prototype: { screenId: "home", componentId: footer.id, label: footer.label, excerpt: String(footer.props.text) },
          specification: { documentId: reqDoc, section: "NFR-01 Accessibility", excerpt: "Every page links to an accessibility statement from the footer." },
        },
      },
    });
  }
  for (const screen of model.screens) {
    for (const c of screen.components) {
      if (!c.revisedByHuman || out.some((d) => d.componentId === c.id) || c.id.endsWith("-nav")) continue;
      if (out.filter((d) => d.kind === "human").length >= 2) break;
      out.push({
        kind: "human", componentId: c.id, screenId: screen.id,
        question: {
          title: `${c.label} (${screen.name})`,
          prompt: `Your instruction changed this component (${c.revisedNote}). The Software Design still describes the original ${c.label.toLowerCase()}.`,
          options: [
            { id: "spec", label: "Update the specification to match the prototype" },
            { id: "prototype", label: "Revert the prototype to the specification" },
            OPTION_EDIT,
          ],
          recommended: { type: "single_choice", optionId: "spec" },
          comparison: {
            prototype: { screenId: screen.id, componentId: c.id, label: c.label, excerpt: c.revisedNote ?? "Changed" },
            specification: { documentId: designDoc, section: "2. Screens", excerpt: `${screen.name}: ${c.label} as originally generated.` },
          },
        },
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

type HandlerFn = (db: MockDb, pid: ProjectId, st: EngineState, ctx: { questionIds: string[]; now: number }) => Step[] | void;

const answerOf = (db: MockDb, id: string) => db.questions[id]?.answer?.value;

const HANDLERS: Record<HandlerName, HandlerFn> = {
  "intake.afterQuestions": (db, pid, _st, { questionIds }) => {
    const t = answerOf(db, questionIds[1]);
    if (t?.type === "yes_no" && t.value) {
      return [{ t: "say", text: "Noted: online ticket sales are in scope. I will record payment processing as an additional scope item that needs a payment provider decision during Planning." }];
    }
  },

  "design.generate": (db, pid) => {
    const name = db.projects[pid].name.replace(/\s*(Website|Web site)?\s*(&|and)?\s*CMS\s*$/i, "").trim();
    db.design[pid] = createDesignModel(name || db.projects[pid].name);
    db.design[pid].version = 0;
    publishDesignBuild(db, pid);
    return [{ t: "say", kind: "status", text: "Design prototype generated — 4 screens" }];
  },

  "design.enterEditing": (db, pid, st) => {
    const [qid] = createQuestions(db, pid, st, ["design.editingComplete"]);
    postMessage(db, pid, st.stage, { kind: "question", questionIds: [qid] });
    st.wait = { type: "design_editing", questionId: qid };
    emit({ type: "projects.changed" });
  },

  "design.afterEditingAnswer": (db, _pid, _st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "yes_no" && a.value) {
      return [
        { t: "say", text: "Checking the prototype against the Requirements Specification and the Software Design…" },
        { t: "pause", ms: 1400 },
        { t: "call", handler: "design.consistencyCheck" },
      ];
    }
    return [{ t: "say", text: "Understood. Continue editing; I will ask again." }, { t: "call", handler: "design.enterEditing" }];
  },

  "design.consistencyCheck": (db, pid, st) => {
    const found = computeDiscrepancies(db, pid);
    if (!found.length) {
      return [
        { t: "say", text: "No discrepancies found between the prototype and the specifications." },
        { t: "review", key: "design" },
      ];
    }
    st.vars.discrepancies = JSON.stringify(found.map(({ question: _q, ...d }) => d));
    const ids = found.map(() => "").map((_, i) => {
      const id = nextId("q");
      db.questions[id] = {
        id,
        projectId: pid,
        stage: st.stage,
        groupId: "",
        type: "single_choice",
        title: "",
        prompt: "",
        references: [{ kind: "document", targetId: found[i].question.comparison!.specification.documentId, label: DOCUMENTS[docKeyOf(found[i].question.comparison!.specification.documentId)].title }],
        allowAttachments: false,
        assigneeIds: answerers(db, pid),
        status: "open",
        createdAt: nowIso(),
        updatedAt: nowIso(),
        ...found[i].question,
      } as Question;
      return id;
    });
    const groupId = nextId("grp");
    ids.forEach((id) => (db.questions[id].groupId = groupId));
    return [
      { t: "say", text: `I found ${ids.length} discrepanc${ids.length === 1 ? "y" : "ies"} between the prototype and the specifications. Each comparison shows the affected prototype area next to the relevant specification. I will not override your design decisions without asking.` },
      { t: "call", handler: "design.applyResolutions", arg: JSON.stringify(ids) },
    ];
  },

  "design.applyResolutions": (db, pid, st, { questionIds }) => {
    // First invocation (arg carries ids): post the grouped questions and wait.
    if (!questionIds.length) {
      const ids = JSON.parse(String(st.vars.currentArg ?? "[]")) as string[];
      postQuestions(db, pid, st, ids, "design.applyResolutions", `Design consistency check — ${ids.length} item${ids.length === 1 ? "" : "s"}`);
      return;
    }
    const list = JSON.parse(String(st.vars.discrepancies ?? "[]")) as Discrepancy[];
    const model = db.design[pid];
    const original = createDesignModel(model.siteName);
    let returnToEditing = false;
    const applied: string[] = [];
    const specNotes: string[] = [];
    questionIds.forEach((qid, i) => {
      const a = answerOf(db, qid);
      const d = list[i];
      if (!d || a?.type !== "single_choice") return;
      const c = findComponent(model, d.componentId);
      if (!c) return;
      if (a.optionId === "edit") returnToEditing = true;
      else if (a.optionId === "prototype") {
        if (d.kind === "filters") c.props.date = true;
        else if (d.kind === "cta") c.props.cta = "Book tickets";
        else if (d.kind === "footer") {
          for (const s of model.screens) s.components.filter((x) => x.type === "footer").forEach((x) => (x.props.accessibilityLink = true));
        } else {
          const o = findComponent(original, c.id);
          if (o) {
            c.props = o.props;
            c.hidden = false;
          }
          c.revisedByHuman = false;
        }
        applied.push(`Prototype updated: ${c.label}`);
      } else if (a.optionId === "spec") {
        specNotes.push(`- ${c.label}: ${c.revisedNote ?? `prototype behaviour retained (${db.questions[qid].title})`}`);
        applied.push(`Specification updated: ${c.label}`);
      }
    });
    if (applied.some((x) => x.startsWith("Prototype"))) publishDesignBuild(db, pid);
    if (specNotes.length) {
      reviseDocument(db, pid, "software-design", `## Design decisions confirmed by stakeholders\n${specNotes.join("\n")}`);
    }
    const steps: Step[] = [];
    if (applied.length) steps.push({ t: "say", text: applied.map((x) => `- ${x}`).join("\n") });
    if (returnToEditing) {
      steps.push({ t: "say", text: "Returning to design editing as requested. Tell me when you want another consistency check." }, { t: "call", handler: "design.enterEditing" });
    } else {
      steps.push({ t: "say", kind: "status", text: "Design consistency check passed" }, { t: "review", key: "design" });
    }
    return steps;
  },

  "code.application": (db, pid) => {
    const files = applicationFiles(db.projects[pid].repositories.application.name);
    files.forEach((f) => (db.code[pid][f.path] = f));
    emitP({ type: "code.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: `Application source generated — ${files.length} files`, refs: [{ kind: "code", targetId: "app/(site)/page.tsx", label: "Code" }] }];
  },

  "impl.firstBuild": (db, pid) => {
    db.previews[pid].application = { buildId: "build-1", verifiedAt: nowIso(), model: structuredClone(db.design[pid] ?? createDesignModel(db.projects[pid].name)) };
    db.previews[pid].applicationBuilding = true;
    emitP({ type: "preview.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: "Build 1 verified — preview updated", refs: [{ kind: "preview", targetId: "home", label: "Application preview" }] }];
  },

  "impl.secondBuild": (db, pid) => {
    db.previews[pid].application = { buildId: "build-2", verifiedAt: nowIso(), model: structuredClone(db.design[pid] ?? createDesignModel(db.projects[pid].name)) };
    db.previews[pid].applicationBuilding = false;
    emitP({ type: "preview.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: "Build 2 verified — preview updated" }];
  },

  "code.cicd": (db, pid) => {
    const files = cicdFiles(db.projects[pid].repositories.application.name);
    files.forEach((f) => (db.code[pid][f.path] = f));
    db.credentialRequirements[pid] = [
      { name: "AWS_DEPLOY_ROLE_ARN", purpose: "GitHub Actions OIDC role used by the Release workflow" },
      { name: "CMS_DATABASE_URL", purpose: "Production database connection for the CMS" },
      { name: "CMS_SESSION_SECRET", purpose: "Session signing secret for the CMS" },
    ];
    emitP({ type: "code.updated", projectId: pid });
    emitP({ type: "credentials.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: `CI/CD and Terraform configuration generated — ${files.length} files`, refs: [{ kind: "code", targetId: ".github/workflows/ci.yml", label: "ci.yml" }] }];
  },

  "testing.afterPerformance": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "single_choice" && a.optionId === "accept") {
      st.vars.perfDeviation = true;
      return [{ t: "say", text: "Recorded as a known deviation in the Test Report. It will appear as an unresolved issue in the review." }];
    }
    return [
      { t: "say", text: "Optimizing responsive images on the Exhibitions page and re-running the performance test." },
      { t: "pause", ms: 1600 },
      { t: "say", kind: "status", text: "Re-test: Exhibitions LCP 2.1 s — target met" },
    ];
  },

  "uat.run": (db, pid) => {
    const evidenceKeys = ["01", "02", "03", "04", "05", "06", "08"].map((n) => `uat-evidence-${n}`);
    evidenceKeys.forEach((k) => upsertDocument(db, pid, k, { locked: false }));
    const ref = (n: string) => [{ kind: "document" as const, targetId: `uat-evidence-${n}`, label: `UAT evidence ${n}` }];
    return [
      { t: "say", kind: "status", text: "UAT-01 Visitor browses featured exhibitions — Passed", refs: ref("01") },
      { t: "pause", ms: 500 },
      { t: "say", kind: "status", text: "UAT-02 Visitor filters exhibitions by date — Passed", refs: ref("02") },
      { t: "pause", ms: 500 },
      { t: "say", kind: "status", text: "UAT-03 Visitor reads exhibition detail — Passed", refs: ref("03") },
      { t: "say", kind: "status", text: "UAT-04 Visitor checks opening hours — Passed", refs: ref("04") },
      { t: "pause", ms: 500 },
      { t: "say", text: "UAT-05 failed on the first run: the CMS preview showed Gregorian dates on Thai pages. I corrected the date formatting and re-ran the scenario." },
      { t: "pause", ms: 900 },
      { t: "say", kind: "status", text: "UAT-05 Editor creates a bilingual exhibition — Passed after fix", refs: ref("05") },
      { t: "say", kind: "status", text: "UAT-06 Publisher approves scheduled publication — Passed", refs: ref("06") },
      { t: "say", kind: "status", text: "UAT-08 Visitor switches language — Passed", refs: ref("08") },
      { t: "say", kind: "status", text: "UAT-07 Visitor completes purchase on ticketing site — Not Tested" },
      { t: "ask", questions: ["uat.exclusion"], then: "uat.afterExclusion" },
    ];
  },

  "uat.afterExclusion": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    st.vars.uat07 = a?.type === "single_choice" && a.optionId === "exclude" ? "excluded" : "not_tested";
    return [
      { t: "docs", keys: ["acceptance-record"] },
      { t: "say", text: "Acceptance results: 7 of 8 scenarios passed with evidence. UAT-07 is Not Tested and is not counted as passed. Please review the overall acceptance results." },
      { t: "review", key: "uat" },
    ];
  },

  "cicd.afterCredentials": (db, pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    const required = db.credentialRequirements[pid] ?? [];
    const present = new Set(Object.values(db.credentials).filter((c) => c.projectId === pid && c.hasValue).map((c) => c.name));
    const missing = required.filter((r) => !present.has(r.name)).map((r) => r.name);
    const finish: Step[] = [
      { t: "docs", keys: ["software-configuration", "infra-guide", "dev-setup", "release-prep"] },
      { t: "say", text: "CI verification in the factory environment passed. Terraform was validated but not applied — provisioning and production deployment happen after handoff under your team's ownership." },
      { t: "review", key: "cicd" },
    ];
    if (a?.type === "single_choice" && a.optionId === "later") {
      st.vars.credsDeferred = true;
      return [{ t: "say", text: `Proceeding. ${missing.length ? missing.join(", ") : "No credentials"} will be listed as handoff prerequisites.` }, ...finish];
    }
    if (missing.length) {
      return [
        { t: "say", text: `I still cannot find these named entries: **${missing.join(", ")}**. Add them in Project Settings → Credentials and confirm again.`, refs: [{ kind: "external", targetId: "settings:credentials", label: "Project Settings → Credentials" }] },
        { t: "ask", questions: ["cicd.credentials"], then: "cicd.afterCredentials" },
      ];
    }
    Object.values(db.credentials).filter((c) => c.projectId === pid).forEach((c) => {
      c.targets = c.targets.map((t) => ({ ...t, status: "configured" }));
    });
    emitP({ type: "credentials.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: "All required credential entries exist — configuration targets updated (simulated)" }, ...finish];
  },

  "rejection.afterClarification": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "free_text") st.vars.clarification = [String(st.vars.clarification ?? ""), a.text].filter(Boolean).join(" ");
    return [{ t: "call", handler: "rejection.plan" }];
  },

  "rejection.plan": (db, pid, st) => {
    const docs = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]).map((k) => DOCUMENTS[k].title);
    const intent = [st.vars.rejectReason, st.vars.clarification].filter(Boolean).join(" — ");
    return [
      {
        t: "say",
        text: `**Intended correction:** ${intent}\n\n**Correction plan**\n1. Revise ${docs.join(", ") || "the affected deliverables"}${st.stage === "design" ? " and the prototype" : ""}.\n2. Re-run this stage's verification.\n3. Resubmit for review with the changes highlighted.`,
      },
      { t: "ask", questions: ["rejection.plan"], then: "rejection.afterPlan" },
    ];
  },

  "rejection.afterPlan": (db, _pid, _st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "yes_no" && a.value) {
      return [{ t: "say", text: "Applying the approved corrections." }, { t: "call", handler: "rejection.redo" }];
    }
    return [{ t: "ask", questions: ["rejection.planChange"], then: "rejection.afterClarification" }];
  },

  "rejection.redo": (db, pid, st) => {
    const keys = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]);
    const round = Object.values(db.reviews).filter((r) => r.projectId === pid && r.stage === st.stage).length + 1;
    const intent = [st.vars.rejectReason, st.vars.clarification].filter(Boolean).join(" — ");
    keys.forEach((k) => {
      reviseDocument(db, pid, k, `## Revision for review round ${round}\n- Addressed reviewer feedback: ${intent}`, round);
      db.documents[docId(pid, k)].lockedByAi = true;
      db.documents[docId(pid, k)].processing = "not_ready";
    });
    if (st.stage === "design" && db.design[pid]) publishDesignBuild(db, pid);
    st.vars.pendingChanges = [`Addressed: ${intent}`, ...keys.map((k) => `${DOCUMENTS[k].title} revised (v${db.documents[docId(pid, k)].version})`)];
    st.vars.changedDocs = keys;
    delete st.vars.rejectReason;
    delete st.vars.clarification;
    return [
      { t: "pause", ms: 1500 },
      { t: "docs.finish", keys },
      { t: "say", kind: "status", text: "Stage verification re-run — passed" },
      { t: "review", key: st.stage },
    ];
  },

  "handoff.finalize": (db, pid, st) => {
    const project = db.projects[pid];
    project.status = "finalizing";
    db.handoff[pid].state = "finalizing";
    postMessage(db, pid, st.stage, { kind: "finalization", finalization: "finalizing", content: "Finalizing Handoff" });
    st.vars.finalizationMessageId = Object.values(db.messages).filter((m) => m.projectId === pid && m.kind === "finalization").at(-1)!.id;
    emitP({ type: "handoff.updated", projectId: pid });
    touchProject(db, pid);
    return [{ t: "pause", ms: 2500 }, { t: "call", handler: "handoff.publish" }, { t: "pause", ms: 2500 }, { t: "call", handler: "handoff.verify" }];
  },

  "handoff.publish": (db, pid) => {
    const h = db.handoff[pid];
    h.commitSha = Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    h.publishedAt = nowIso();
    h.publishedDocumentIds = Object.values(db.documents).filter((d) => d.projectId === pid).map((d) => d.id);
    emitP({ type: "handoff.updated", projectId: pid });
  },

  "handoff.verify": (db, pid, st) => {
    const h = db.handoff[pid];
    const project = db.projects[pid];
    const msg = db.messages[String(st.vars.finalizationMessageId)];
    if (st.vars.forceFinalizationFailure) {
      h.state = "failed";
      h.ciVerification = [{ id: "ci", label: "CI workflow on published application repository", outcome: "fail" }];
      haltWithFailure(db, pid, st);
      if (msg) {
        msg.finalization = "failed";
        emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
      }
      return;
    }
    h.ciVerification = [
      { id: "ci", label: "CI workflow on published application repository", outcome: "pass", url: `${project.repositories.application.url}/actions` },
    ];
    h.state = "completed";
    h.completedAt = nowIso();
    const stage = project.stages[8];
    stage.status = "completed";
    stage.completedAt = nowIso();
    project.status = "completed";
    st.halted = true;
    if (msg) {
      msg.finalization = "completed";
      emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
    }
    status(db, pid, st.stage, "Mock mode: publication and CI verification were simulated. No GitHub repositories were modified.");
    emitP({ type: "handoff.updated", projectId: pid });
    emitP({ type: "stage.updated", projectId: pid, stage: "handoff" });
    closeOpenQuestions(db, pid);
    touchProject(db, pid);
  },
};

function closeOpenQuestions(db: MockDb, pid: ProjectId) {
  Object.values(db.questions)
    .filter((q) => q.projectId === pid && (q.status === "open" || q.status === "answered"))
    .forEach((q) => {
      q.status = q.answer ? "locked" : "closed";
      emitP({ type: "question.updated", projectId: pid, questionId: q.id });
    });
  Object.values(db.reviews)
    .filter((r) => r.projectId === pid && r.status === "pending")
    .forEach((r) => {
      r.status = "superseded";
      emitP({ type: "review.updated", projectId: pid, reviewId: r.id });
    });
}

function haltWithFailure(db: MockDb, pid: ProjectId, st: EngineState) {
  const project = db.projects[pid];
  project.status = "failed";
  st.halted = true;
  st.queue = [];
  st.wait = null;
  postMessage(db, pid, st.stage, {
    kind: "status",
    author: { type: "system" },
    content:
      "Execution stopped after automatic recovery was exhausted. The factory administrator is responsible for investigating this project. (Mock mode: no real notification was sent.)",
  });
  closeOpenQuestions(db, pid);
  touchProject(db, pid);
}

// ---------------------------------------------------------------------------
// Step execution
// ---------------------------------------------------------------------------

function execute(db: MockDb, pid: ProjectId, st: EngineState, step: Step, now: number) {
  st.nextAt = now + STEP_GAP_MS;
  switch (step.t) {
    case "say":
      if (step.kind === "status") status(db, pid, st.stage, step.text, resolveRefs(db, pid, step.refs));
      else say(db, pid, st, step.text, resolveRefs(db, pid, step.refs));
      break;
    case "pause":
      st.nextAt = now + step.ms;
      break;
    case "docs":
      step.keys.forEach((k) => upsertDocument(db, pid, k, { locked: true }));
      status(db, pid, st.stage, `Drafting ${step.keys.map((k) => DOCUMENTS[k].title).join(", ")}…`);
      st.queue.unshift({ t: "pause", ms: 1400 }, { t: "docs.finish", keys: step.keys });
      break;
    case "docs.finish":
      step.keys.forEach((k) => {
        const d = db.documents[docId(pid, k)];
        if (d) {
          d.lockedByAi = false;
          d.processing = "ready";
          d.updatedAt = nowIso();
        }
      });
      emitP({ type: "documents.updated", projectId: pid });
      status(
        db, pid, st.stage,
        `${step.keys.length === 1 ? "Work product" : "Work products"} ready`,
        step.keys.map((k) => ({ kind: "document", targetId: docId(pid, k), label: DOCUMENTS[k].title })),
      );
      break;
    case "ask": {
      const ids = createQuestions(db, pid, st, step.questions);
      postQuestions(db, pid, st, ids, step.then);
      break;
    }
    case "review":
      createReview(db, pid, st, now);
      break;
    case "complete_stage":
      completeStage(db, pid, st);
      break;
    case "call": {
      st.vars.currentArg = step.arg ?? "";
      const more = HANDLERS[step.handler](db, pid, st, { questionIds: [], now });
      if (more?.length) st.queue.unshift(...more);
      break;
    }
  }
}

/** Returns true when the current wait is satisfied and execution may continue. */
function checkWait(db: MockDb, pid: ProjectId, st: EngineState, now: number): boolean {
  const w = st.wait;
  if (!w) return true;
  if (w.type === "review") {
    const r = db.reviews[w.reviewId];
    if (!r || r.status === "pending") return false;
    st.wait = null;
    st.simulatedDecisions = [];
    if (r.status === "approved") {
      st.queue.unshift(r.kind === "handoff" ? { t: "call", handler: "handoff.finalize" } : { t: "complete_stage" });
    } else if (r.status === "rejected") {
      const d = r.decisions.find((x) => x.decision === "rejected");
      const who = db.users.find((u) => u.id === d?.userId)?.name ?? "a reviewer";
      st.vars.rejectReason = d?.reason ?? "";
      st.vars.clarification = "";
      const steps: Step[] = [{ t: "say", text: `${who} rejected the review: “${d?.reason ?? ""}”.` }];
      if ((d?.reason ?? "").trim().length < 25) steps.push({ t: "ask", questions: ["rejection.clarify"], then: "rejection.afterClarification" });
      else steps.push({ t: "call", handler: "rejection.plan" });
      st.queue.unshift(...steps);
    }
    st.nextAt = now + 500;
    return true;
  }
  const ids = w.type === "questions" ? w.questionIds : [w.questionId];
  const qs = ids.map((id) => db.questions[id]).filter(Boolean);
  const attachmentsReady = qs.every((q) =>
    (q.answer?.attachmentIds ?? []).every((a) => !db.inputs[a] || db.inputs[a].deleted || db.inputs[a].processing === "ready"),
  );
  const allAnswered = qs.every((q) => q.status === "answered" || q.status === "locked");
  const instructionsBusy = w.type === "design_editing" && hasPendingInstructions(db, pid);
  if (!allAnswered || !attachmentsReady || instructionsBusy) {
    if (w.graceUntil) {
      w.graceUntil = undefined;
      return false;
    }
    return false;
  }
  if (!w.graceUntil) {
    w.graceUntil = now + ANSWER_GRACE_MS;
    return false;
  }
  if (now < w.graceUntil) return false;
  // AI resumes: answers become locked.
  qs.forEach((q) => {
    q.status = "locked";
    q.updatedAt = nowIso();
    emitP({ type: "question.updated", projectId: pid, questionId: q.id });
  });
  st.wait = null;
  const then = w.type === "design_editing" ? "design.afterEditingAnswer" : w.then;
  if (then) {
    const more = HANDLERS[then](db, pid, st, { questionIds: ids, now });
    if (more?.length) st.queue.unshift(...more);
  }
  st.nextAt = now + 300;
  emit({ type: "projects.changed" });
  return true;
}

function deriveStatus(db: MockDb, pid: ProjectId, st: EngineState) {
  const p = db.projects[pid];
  if (["completed", "cancelled", "failed", "finalizing"].includes(p.status)) return;
  const next =
    st.wait?.type === "review" ? "in_review" : st.wait ? "waiting_for_human" : "running";
  if (p.status !== next) {
    p.status = next;
    touchProject(db, pid);
  }
}

function runProject(db: MockDb, pid: ProjectId, now: number): boolean {
  const st = db.engine[pid];
  const project = db.projects[pid];
  if (!st || !project || st.halted) return false;
  if (["cancelled", "completed", "failed"].includes(project.status)) {
    st.halted = true;
    return true;
  }
  let changed = false;

  // Simulated co-reviewer decisions (clearly flagged as simulated).
  if (st.simulatedDecisions?.length) {
    const due = st.simulatedDecisions.filter((d) => d.at <= now);
    if (due.length) {
      st.simulatedDecisions = st.simulatedDecisions.filter((d) => d.at > now);
      due.forEach((d) => applyDecision(d.reviewId, d.userId, "approved", undefined, true));
      changed = true;
    }
  }

  // Progressive streaming of the current AI message.
  if (st.stream) {
    const m = db.messages[st.stream.messageId];
    if (!m || !m.fullText) st.stream = null;
    else {
      const remaining = m.fullText.slice(m.content.length);
      // Time-based reveal so throttled background tabs catch up instead of stalling.
      const elapsedTarget = Math.floor(((now - (st.stream.startedAt ?? now)) / TICK_MS) * CHARS_PER_TICK);
      let take = Math.min(Math.max(CHARS_PER_TICK, elapsedTarget - m.content.length), remaining.length);
      const space = remaining.indexOf(" ", take);
      if (space > -1 && space - take < 8) take = space + 1;
      const delta = remaining.slice(0, take);
      m.content += delta;
      if (m.content.length >= m.fullText.length) {
        m.streaming = false;
        m.content = m.fullText;
        delete m.fullText;
        st.stream = null;
        emitP({ type: "message.updated", projectId: pid, messageId: m.id });
      } else emitP({ type: "message.delta", projectId: pid, messageId: m.id, delta });
    }
    return true;
  }

  if (st.wait?.type === "design_editing" && processInstructions(db, pid, st, now)) return true;

  if (st.wait && !checkWait(db, pid, st, now)) {
    deriveStatus(db, pid, st);
    return changed;
  }
  if (now < st.nextAt) return changed;
  const step = st.queue.shift();
  if (!step) {
    deriveStatus(db, pid, st);
    return changed;
  }
  execute(db, pid, db.engine[pid] === st ? st : db.engine[pid], step, now);
  deriveStatus(db, pid, db.engine[pid]);
  return true;
}

/** Simulated ingestion of uploaded Project Inputs (Ready / Not Ready). */
function tickInputs(db: MockDb, now: number) {
  let changed = false;
  for (const n of Object.values(db.inputs)) {
    if (n.kind === "file" && n.processing === "not_ready" && !n.escalated && n.readyAt && n.readyAt <= now) {
      if (/corrupt/i.test(n.name)) n.escalated = true;
      else n.processing = "ready";
      n.readyAt = undefined;
      emitP({ type: "inputs.updated", projectId: n.projectId });
      changed = true;
    }
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Engine loop & cross-tab leadership
// ---------------------------------------------------------------------------

const LEADER_KEY = "wewebplus.mock.leader";
const tabId = Math.random().toString(36).slice(2);
let started = false;
let lastHeartbeat = 0;

function isLeader(now: number) {
  try {
    const raw = window.localStorage.getItem(LEADER_KEY);
    const rec = raw ? (JSON.parse(raw) as { id: string; at: number }) : null;
    if (!rec || rec.id === tabId || now - rec.at > 3000) {
      if (now - lastHeartbeat > 1000 || rec?.id !== tabId) {
        window.localStorage.setItem(LEADER_KEY, JSON.stringify({ id: tabId, at: now }));
        lastHeartbeat = now;
      }
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function startEngine() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.setInterval(() => {
    const now = Date.now();
    if (!isLeader(now)) return;
    const db = getDb();
    let changed = tickInputs(db, now);
    for (const pid of Object.keys(db.engine)) {
      if (runProject(db, pid, now)) changed = true;
    }
    if (changed) persist();
  }, TICK_MS);
}

// ---------------------------------------------------------------------------
// Operations invoked by mock adapters
// ---------------------------------------------------------------------------

export function haltProject(pid: ProjectId) {
  const db = getDb();
  const st = db.engine[pid];
  if (st) {
    st.halted = true;
    st.queue = [];
    st.wait = null;
    st.stream = null;
  }
  const streaming = Object.values(db.messages).filter((m) => m.projectId === pid && m.streaming);
  streaming.forEach((m) => {
    m.streaming = false;
    if (m.fullText) m.content = m.fullText;
    delete m.fullText;
  });
  closeOpenQuestions(db, pid);
}

/** Development helper: simulate exhausted autonomous recovery. */
export function simulateFailure(pid: ProjectId) {
  const db = getDb();
  const st = db.engine[pid];
  if (!st) return;
  haltWithFailure(db, pid, st);
  persist();
}

/** Development helper: make the next handoff CI verification fail. */
export function failNextFinalization(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.forceFinalizationFailure = true;
  persist();
}
