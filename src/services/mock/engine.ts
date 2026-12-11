/**
 * MOCK ONLY — simulated Software Factory execution.
 *
 * A single interval interprets the persisted, serializable step queue of each
 * project. Because all progress (queue, waits, streaming window, timestamps)
 * is persisted, a refresh resumes exactly where the simulation left off. This
 * does NOT represent real background execution: nothing runs while the
 * browser is closed; on reopen the simulation simply continues.
 *
 * All factory-generated text is bilingual (see ./l10n.ts) and resolved to the
 * selected language by the mock adapters.
 */
import {
  STAGE_KEYS,
  type AgentRunStatus,
  type CodeDefect,
  type ConversationEvent,
  type Message,
  type ProjectId,
  type OpenItem,
  type ReplyFileInput,
  type Reference,
  type ReviewDecisionKind,
  type StageKey,
  type UserId,
  type UatScenario,
  type VerificationResult,
} from "@/domain/types";
import { emit, getDb, nextId, nowIso, persist, type MockDb, type MockDocument, type MockMessage, type MockReview, type MockRun } from "./db";
import { createDesignModel } from "./design-model";
import type { EngineState, HandlerName, Step, Wait } from "./engine-types";
import { DOCUMENTS, STAGE_DOCUMENTS } from "./scenario/documents";
import { APPROVAL_STEPS, QUESTIONS, REVIEWS, REWORK_SCRIPTS } from "./scenario/script";
import { applicationFiles, releaseFiles } from "./scenario/code";
import { newEngineState } from "./seed";
import { L, LL, isL, mapL, sameText, tx, type Lang } from "./l10n";

const TICK_MS = 60;
/** Streaming speed of AI messages (characters per millisecond). */
const STREAM_CHARS_PER_MS = 0.27;
const STEP_GAP_MS = 380;
const ANSWER_GRACE_MS = 3500;
/** Simulated co-members respond 1–3 s after they become the blocker. */
const coMemberDelay = () => 1000 + Math.floor(Math.random() * 2000);
/** Simulated mandatory checks on a new review card finish one by one within this time. */
const CHECKS_MS = 1800;
/** A card with a failed check stays visible this long before it goes back to the AI. */
const AUTO_FIX_DELAY_MS = 2500;
/** As in Slack: a failed check sends the card back to the AI automatically at most twice per step. */
export const MAX_AUTO_FIXES = 2;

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
  return mapL(text, (s) =>
    s
      .replaceAll("{project}", p.name)
      .replaceAll("{app}", p.repositories.application.name)
      .replaceAll("{productionUrl}", productionUrl(p.repositories.application.name))
      .replaceAll("{appRepo}", p.repositories.application.fullName)
      .replaceAll("{isoRepo}", p.repositories.isoDeliverables.fullName),
  );
}

/** The production address Release deploys to, as Org Brain names Vercel projects (iso-<id>). */
const productionUrl = (app: string) => `https://iso-${app}.vercel.app`;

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

function streamDuration(text: string) {
  const len = isL(text) ? Math.max(text.th.length, text.en.length) : text.length;
  return Math.max(400, Math.round(len / STREAM_CHARS_PER_MS));
}

function postMessage(
  db: MockDb,
  pid: ProjectId,
  stage: StageKey,
  partial: Partial<Message> & Pick<Message, "kind">,
  stream?: { st: EngineState; text: string },
) {
  const id = nextId("msg");
  const now = Date.now();
  const msg: MockMessage = {
    id,
    projectId: pid,
    stage,
    author: { type: "ai" as const },
    content: partial.content ?? "",
    createdAt: nowIso(),
    streaming: Boolean(stream),
    references: [],
    ...partial,
    ...(stream ? { content: stream.text, streamStartAt: now, streamEndAt: now + streamDuration(stream.text) } : {}),
  };
  db.messages[id] = msg;
  if (stream) stream.st.stream = { messageId: id, startedAt: now };
  emitP({ type: "message.created", projectId: pid, messageId: id });
  return msg;
}

function say(db: MockDb, pid: ProjectId, st: EngineState, text: string, refs: Reference[] = [], summary?: string) {
  postMessage(db, pid, st.stage, { kind: "text", references: refs, summary }, { st, text: fill(db, pid, text) });
}

function status(db: MockDb, pid: ProjectId, stage: StageKey, text: string, refs: Reference[] = []) {
  postMessage(db, pid, stage, { kind: "status", content: fill(db, pid, text), references: refs });
}

/** Who may approve a step: members who review stages; for Closure only the PM (the mock's Project Lead role). */
/** D6: who approves each step now (shown in Settings). */
export function stageApprovers(db: MockDb, pid: ProjectId): Record<StageKey, UserId[]> {
  return Object.fromEntries(
    STAGE_KEYS.map((k) => [k, eligibleReviewers(db, pid, REVIEWS[k]?.approverRole, k)]),
  ) as Record<StageKey, UserId[]>;
}

function eligibleReviewers(db: MockDb, pid: ProjectId, role?: string, stage?: StageKey) {
  const members = db.projects[pid].members;
  // Projects set up with per-member approval ticks (SU-08): the ticks decide who approves each step.
  if (stage && members.some((m) => m.approverFor)) return members.filter((m) => m.approverFor?.includes(stage)).map((m) => m.userId);
  return members
    .filter((m) => db.roleCapabilities[m.roleId]?.includes("stage.review"))
    .filter((m) => !role || m.roleId === role)
    .map((m) => m.userId);
}

function answerers(db: MockDb, pid: ProjectId) {
  return db.projects[pid].members
    .filter((m) => db.roleCapabilities[m.roleId]?.includes("question.answer"))
    .map((m) => m.userId);
}

const docTitle = (key: string) => DOCUMENTS[key].title;
const docRef = (pid: ProjectId, key: string): Reference => ({ kind: "document", targetId: docId(pid, key), label: docTitle(key) });

/** Joins bilingual titles per language: "A, B". */
function joinL(items: string[], sep = ", ") {
  return LL((lang) => items.map((i) => tx(i, lang)).join(sep));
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

/** Appends a (bilingual) note. A document a human has edited is plain text: the note is appended in Thai and English. */
function reviseDocument(db: MockDb, pid: ProjectId, key: string, note: string, round?: number) {
  const id = docId(pid, key);
  const doc = db.documents[id];
  if (!doc) return;
  doc.content = isL(doc.content)
    ? mapL(doc.content, (s, lang) => `${s.trimEnd()}\n\n${tx(note, lang)}\n`)
    : `${doc.content.trimEnd()}\n\n${isL(note) ? `${note.th}\n\n${note.en}` : note}\n`;
  doc.version += 1;
  doc.updatedAt = nowIso();
  if (round) doc.changedInRound = round;
  emitP({ type: "documents.updated", projectId: pid });
}

function createQuestions(db: MockDb, pid: ProjectId, st: EngineState, keys: string[]) {
  const ids: string[] = [];
  const groupId = keys.length > 1 ? nextId("grp") : undefined;
  keys.forEach((key) => {
    const spec = QUESTIONS[key];
    const id = nextId("q");
    // Role-specific questions go to that role's members (fallback: everyone who can answer).
    const roleMembers = spec.assignRole
      ? db.projects[pid].members.filter((m) => m.roleId === spec.assignRole).map((m) => m.userId)
      : [];
    const assigneeIds = roleMembers.length ? roleMembers : answerers(db, pid);
    db.questions[id] = {
      id,
      specKey: key,
      projectId: pid,
      stage: st.stage,
      groupId,
      type: spec.type,
      title: spec.title,
      prompt: fill(db, pid, spec.prompt),
      explanation: spec.explanation,
      references: (spec.docRefs ?? []).filter((k) => db.documents[docId(pid, k)]).map((k) => docRef(pid, k)),
      options: spec.options,
      recommended: spec.recommended,
      allowAttachments: Boolean(spec.allowAttachments),
      assigneeIds,
      status: "open",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    ids.push(id);
  });
  return ids;
}

/** Backend-side answer on behalf of a simulated co-member (flagged as simulated). */
function applySimulatedAnswer(db: MockDb, questionId: string, userId: string) {
  const q = db.questions[questionId];
  if (!q || q.status !== "open" || !q.assigneeIds.includes(userId)) return;
  const spec = Object.values(QUESTIONS).find((s) => sameText(s.title, q.title));
  const value =
    spec?.simulatedAnswer ??
    q.recommended ??
    (q.type === "free_text"
      ? { type: "free_text" as const, text: L("ยืนยันแล้ว", "Confirmed.") }
      : q.type === "yes_no"
        ? { type: "yes_no" as const, value: true }
        : q.type === "single_choice"
          ? { type: "single_choice" as const, optionId: q.options![0].id }
          : { type: "multi_choice" as const, optionIds: [q.options![0].id] });
  q.answer = { value, attachmentIds: [], answeredBy: userId, answeredAt: nowIso(), simulated: true };
  q.status = "answered";
  q.updatedAt = nowIso();
  emitP({ type: "question.updated", projectId: q.projectId, questionId });
  emit({ type: "projects.changed" });
}

function postQuestions(db: MockDb, pid: ProjectId, st: EngineState, ids: string[], then?: HandlerName) {
  postMessage(db, pid, st.stage, { kind: "question", questionIds: ids, content: "" });
  st.wait = { type: "questions", questionIds: ids, then };
  emit({ type: "projects.changed" });
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

function createReview(db: MockDb, pid: ProjectId, st: EngineState) {
  const stage = st.stage;
  const spec = REVIEWS[stage];
  const prior = Object.values(db.reviews).filter((r) => r.projectId === pid && r.stage === stage);
  const round = prior.length + 1;
  const docs = [...STAGE_DOCUMENTS[stage]].filter((k) => db.documents[docId(pid, k)]);
  const verification: VerificationResult[] = structuredClone(spec.verification);
  const items: OpenItem[] = (spec.issues ?? []).map((text, i) => ({ id: `oi${i + 1}`, text, dueBy: "cls" }));

  // The mock's open items are accepted deviations recorded for Closure, so
  // none is due by the step that raises it (see docs/frontend/mock-behavior.md).
  if (stage === "tst" && st.vars.perfDeviation) {
    const v = verification.find((x) => x.id === "v3");
    if (v) {
      v.outcome = "warning";
      v.detail = L("2.9 วินาทีบนหน้านิทรรศการ — ยอมรับเป็นความคลาดเคลื่อนที่ทราบแล้ว", "2.9 s on Exhibitions — accepted as a known deviation");
    }
    items.push({
      id: "oi-nfr02",
      text: L("หน้านิทรรศการยังไม่ผ่านเป้าหมายประสิทธิภาพ NFR-02 (ยอมรับความคลาดเคลื่อน)", "NFR-02 performance target not met on the Exhibitions page (accepted deviation)."),
      dueBy: "cls",
    });
  }
  // D12: an open major defect in the report (dev helper openDefectsOnNextTesting).
  let defects: CodeDefect[] | undefined;
  let summary = spec.summary;
  if (stage === "tst" && st.vars.openDefects) {
    delete st.vars.openDefects;
    defects = [DEF_01];
    summary = L(
      "การตรวจสอบทางเทคนิคเสร็จสิ้น ผ่านกรณีทดสอบ 9 จาก 10 รายการ มีข้อบกพร่องระดับ major ที่ยังเปิดอยู่ 1 รายการ",
      "Technical verification is complete. 9 of 10 test cases passed; 1 major defect is open.",
    );
    const v = verification.find((x) => x.id === "v1");
    if (v) {
      v.outcome = "warning";
      v.label = L("กรณีทดสอบด้านฟังก์ชัน 9/10", "Functional test cases 9/10");
      v.detail = L("DEF-01 (major) ยังเปิดอยู่", "DEF-01 (major) open");
    }
  }
  let uatScenarios: UatScenario[] | undefined;
  if (stage === "uat") {
    uatScenarios = uatScenarioList(pid, String(st.vars.uat07 ?? "not_tested"));
    const evidence = uatScenarios.flatMap((s) => s.evidenceDocumentIds.map(docKeyOf));
    docs.push(...evidence);
    if (st.vars.uat07 !== "excluded")
      items.push({ id: "oi-uat07", text: L("UAT-07 ยังไม่ได้ทดสอบ (เว็บไซต์จำหน่ายตั๋วของบุคคลภายนอก)", "UAT-07 remains Not Tested (third-party ticketing site)."), dueBy: "cls" });
  }

  // Facts with values from this run: the Release card's file count and known limitations.
  // UAT-07 is never tested; an accepted performance deviation from Testing is the other limitation.
  const perfDeviation = Object.values(db.reviews).some((r) => r.projectId === pid && r.openItems.some((i) => i.id === "oi-nfr02"));
  const limitations = 1 + (perfDeviation ? 1 : 0);
  const facts = spec.facts?.map((f) => {
    const v = (text: string) =>
      mapL(fill(db, pid, text), (x) =>
        x.replaceAll("{files}", String(Object.keys(db.code[pid] ?? {}).length)).replaceAll("{limitations}", String(limitations)),
      );
    return { ...f, label: v(f.label), value: v(f.value), ...(f.url ? { url: v(f.url) } : {}) };
  });

  // Mandatory checks start running; they finish one by one (see advanceChecks).
  const now = Date.now();
  const failCheck = Boolean(st.vars.failNextChecks);
  delete st.vars.failNextChecks;
  // ST-BLD-08: Build cards normally follow an independent review; a dev helper skips it.
  const independentReview = stage === "bld" ? !st.vars.skipIndependentReview : undefined;
  if (stage === "bld") delete st.vars.skipIndependentReview;
  const review: MockReview = {
    id: nextId("rev"),
    projectId: pid,
    stage,
    kind: spec.kind ?? "stage",
    round,
    status: "pending",
    summary: fill(db, pid, summary),
    requiredDocumentIds: docs.map((k) => docId(pid, k)),
    verification: verification.map((v) => ({ id: v.id, label: v.label, outcome: "running" })),
    finalVerification: verification,
    checksStartAt: now,
    failCheck: failCheck || undefined,
    independentReview,
    autoFixesUsed: Number(st.vars.autoFixes ?? 0),
    openItems: items,
    changesSinceLastRound: (st.vars.pendingChanges as string[] | undefined) ?? [],
    changedDocumentIds: ((st.vars.changedDocs as string[] | undefined) ?? []).map((k) => docId(pid, k)),
    uatScenarios,
    featureIssues: spec.featureIssues ? structuredClone(spec.featureIssues) : undefined,
    defects,
    facts,
    policy: db.projects[pid].stagePolicies?.[stage] ?? db.projects[pid].approvalPolicy,
    eligibleReviewerIds: eligibleReviewers(db, pid, spec.approverRole, stage),
    decisions: [],
    createdAt: nowIso(),
  };
  delete st.vars.pendingChanges;
  delete st.vars.changedDocs;
  db.reviews[review.id] = review;
  postMessage(db, pid, stage, { kind: "review", reviewId: review.id, content: review.summary });
  st.wait = { type: "review", reviewId: review.id };
  // Co-reviewers act only after the signed-in reviewer approves (see applyDecision).
  st.simulatedDecisions = [];
  emitP({ type: "review.updated", projectId: pid, reviewId: review.id });
  emit({ type: "projects.changed" });
}

/** A card closed while its checks still run keeps no spinner: those checks are marked as not finished. */
function settleChecks(r: MockReview) {
  if (!r.verification.some((v) => v.outcome === "running")) return;
  r.verification = r.verification.map((v) => (v.outcome === "running" ? { ...v, outcome: "info", detail: L("ยังไม่เสร็จ", "not finished") } : v));
  delete r.finalVerification;
}

/**
 * Simulated mandatory checks: each finishes at checksStartAt + (i + 1) × CHECKS_MS / n
 * with its scripted outcome; with failCheck the first one fails. Returns true when
 * something changed.
 */
function advanceChecks(db: MockDb, pid: ProjectId, st: EngineState, r: MockReview, now: number) {
  const final = r.finalVerification ?? [];
  const n = r.verification.length;
  let changed = false;
  r.verification.forEach((v, i) => {
    if (v.outcome !== "running" || now < (r.checksStartAt ?? 0) + ((i + 1) * CHECKS_MS) / n) return;
    const f = final[i] ?? { ...v, outcome: "pass" as const };
    r.verification[i] = r.failCheck && i === 0 ? { ...f, outcome: "fail", detail: L("ล้มเหลว (จำลอง)", "failed (simulated)") } : f;
    changed = true;
  });
  if (!changed) return false;
  if (!r.verification.some((v) => v.outcome === "running")) {
    delete r.finalVerification;
    if (r.verification.some((v) => v.outcome === "fail") && (r.autoFixesUsed ?? 0) < MAX_AUTO_FIXES) st.vars.autoFixAt = now + AUTO_FIX_DELAY_MS;
  }
  emitP({ type: "review.updated", projectId: pid, reviewId: r.id });
  emit({ type: "projects.changed" });
  return true;
}

function uatScenarioList(pid: ProjectId, uat07: string): UatScenario[] {
  const ev = (n: string) => [docId(pid, `uat-evidence-${n}`)];
  const s = (id: string, th: string, en: string, req: string, n: string): UatScenario => ({
    id,
    title: L(th, en),
    requirementId: req,
    status: "passed",
    evidenceDocumentIds: ev(n),
  });
  return [
    s("UAT-01", "ผู้เยี่ยมชมดูนิทรรศการแนะนำ", "Visitor browses featured exhibitions", "FR-01", "01"),
    s("UAT-02", "ผู้เยี่ยมชมกรองนิทรรศการตามวันที่", "Visitor filters exhibitions by date", "FR-02", "02"),
    s("UAT-03", "ผู้เยี่ยมชมอ่านรายละเอียดนิทรรศการ", "Visitor reads exhibition detail", "FR-03", "03"),
    s("UAT-04", "ผู้เยี่ยมชมตรวจสอบเวลาทำการ", "Visitor checks opening hours", "FR-04", "04"),
    s("UAT-05", "บรรณาธิการสร้างนิทรรศการสองภาษา", "Editor creates a bilingual exhibition", "FR-06", "05"),
    s("UAT-06", "ผู้เผยแพร่อนุมัติการเผยแพร่ตามกำหนดเวลา", "Publisher approves scheduled publication", "FR-07", "06"),
    {
      id: "UAT-07",
      title: L("ผู้เยี่ยมชมชำระเงินซื้อตั๋วบนเว็บไซต์จำหน่ายตั๋ว", "Visitor completes purchase on ticketing site"),
      requirementId: "FR-05",
      status: "not_tested",
      evidenceDocumentIds: [],
      reason:
        uat07 === "excluded"
          ? L(
              "ตัดออกจากขอบเขตการตรวจรับตามการตัดสินใจของผู้ใช้: ระบบจำหน่ายตั๋วของบุคคลภายนอกอยู่นอกระบบที่ส่งมอบ",
              "Excluded from acceptance scope by human decision: third-party ticketing provider is outside the delivered system.",
            )
          : L(
              "ผู้ให้บริการจำหน่ายตั๋วไม่มีสภาพแวดล้อมทดสอบ และอยู่นอกระบบที่ส่งมอบ",
              "Third-party ticketing provider has no test environment; outside the delivered system.",
            ),
    },
    s("UAT-08", "ผู้เยี่ยมชมสลับภาษา", "Visitor switches language", "FR-08", "08"),
  ];
}

/**
 * Every approval the card's rule needs is in. Only approvals from people who approve
 * the step now count (D6, as Slack's CD-045).
 */
export function approvalSetComplete(r: Pick<MockReview, "policy" | "eligibleReviewerIds" | "decisions">) {
  const approved = new Set(r.decisions.filter((d) => d.decision === "approved" && r.eligibleReviewerIds.includes(d.userId)).map((d) => d.userId));
  return r.policy === "any" ? approved.size > 0 : r.eligibleReviewerIds.every((u) => approved.has(u));
}

/**
 * Backend-side decision logic shared by the approval adapter and simulated co-reviewers.
 * Approve counts towards the review policy; Request revision, Reject draft and Reject
 * decide the card at once.
 */
export function applyDecision(reviewId: string, userId: string, decision: ReviewDecisionKind, reason?: string, simulated = false) {
  const db = getDb();
  const review = db.reviews[reviewId];
  if (!review || review.status !== "pending") return review;
  review.decisions = review.decisions.filter((d) => d.userId !== userId);
  review.decisions.push({ userId, decision, reason, decidedAt: nowIso(), simulated: simulated || undefined });
  if (decision !== "approved") review.status = decision;
  else {
    if (approvalSetComplete(review)) review.status = "approved";
  }
  // When the signed-in reviewer approves, the remaining (simulated) reviewers respond shortly after.
  const st = db.engine[review.projectId];
  if (st && review.status === "pending" && decision === "approved" && userId === db.currentUserId) {
    const waiting = review.eligibleReviewerIds.filter((u) => u !== userId && !review.decisions.some((d) => d.userId === u));
    st.simulatedDecisions = waiting.map((u, i) => ({ reviewId, userId: u, at: Date.now() + coMemberDelay() + i * 800 }));
  }
  if (review.status !== "pending") {
    settleChecks(review);
    if (st) delete st.vars.autoFixAt;
  }
  emitP({ type: "review.updated", projectId: review.projectId, reviewId });
  emit({ type: "projects.changed" });
  persist();
  return review;
}

/**
 * D6: after the Project Lead saves approvers, every waiting card follows the change,
 * as Slack's card does. Its approvers and rule are read again, recorded decisions are kept
 * (only those of people still named count), and the card is never decided by the change
 * itself: the next Approve by a named approver completes it. Returns the stages touched.
 */
export function refreshWaitingCards(db: MockDb, pid: ProjectId, changedBy: UserId): StageKey[] {
  const p = db.projects[pid];
  const st = db.engine[pid];
  const touched: StageKey[] = [];
  for (const r of Object.values(db.reviews)) {
    if (r.projectId !== pid || r.status !== "pending") continue;
    const eligible = eligibleReviewers(db, pid, REVIEWS[r.stage]?.approverRole, r.stage);
    const policy = p.stagePolicies?.[r.stage] ?? p.approvalPolicy;
    if (policy === r.policy && eligible.length === r.eligibleReviewerIds.length && eligible.every((u) => r.eligibleReviewerIds.includes(u)))
      continue;
    r.eligibleReviewerIds = eligible;
    r.policy = policy;
    touched.push(r.stage);
    if (st) {
      // Simulated co-members who were removed don't press; new ones respond once the signed-in reviewer has approved.
      st.simulatedDecisions = (st.simulatedDecisions ?? []).filter((d) => d.reviewId !== r.id || eligible.includes(d.userId));
      const iApproved = r.decisions.some((d) => d.userId === db.currentUserId && d.decision === "approved");
      if (iApproved) {
        const scheduled = new Set(st.simulatedDecisions.filter((d) => d.reviewId === r.id).map((d) => d.userId));
        const fresh = eligible.filter((u) => u !== db.currentUserId && !scheduled.has(u) && !r.decisions.some((d) => d.userId === u && d.decision === "approved"));
        st.simulatedDecisions.push(...fresh.map((u, i) => ({ reviewId: r.id, userId: u, at: Date.now() + coMemberDelay() + i * 800 })));
      }
      // The change completed the set but the signed-in user can't press: a named co-member presses Approve again.
      const presser = eligible.find((u) => u !== db.currentUserId);
      if (approvalSetComplete(r) && !eligible.includes(db.currentUserId) && presser && !st.simulatedDecisions.some((d) => d.reviewId === r.id))
        st.simulatedDecisions.push({ reviewId: r.id, userId: presser, at: Date.now() + coMemberDelay() });
    }
    const who = db.users.find((u) => u.id === changedBy)?.name ?? "";
    status(db, pid, r.stage, L(`${who} เปลี่ยนผู้อนุมัติของขั้นนี้`, `Approvers changed by ${who}`));
    emitP({ type: "review.updated", projectId: pid, reviewId: r.id });
  }
  return touched;
}

/**
 * Terminal Reject: the pull request is closed, nothing is merged and the project
 * stops for good, with a closing status line as in Slack.
 */
export function rejectProject(reviewId: string) {
  const db = getDb();
  const review = db.reviews[reviewId];
  if (!review || review.status !== "rejected") return;
  const pid = review.projectId;
  const project = db.projects[pid];
  const d = review.decisions.find((x) => x.decision === "rejected");
  const who = db.users.find((u) => u.id === d?.userId)?.name ?? "";
  const reason = d?.reason ?? "";
  haltProject(pid);
  project.status = "rejected";
  postMessage(db, pid, review.stage, {
    kind: "status",
    author: { type: "system" },
    content: L(
      `${who} ปฏิเสธ: “${reason}” ปิดพูลรีเควสต์แล้ว ไม่มีการรวมโค้ดใด ๆ`,
      `Rejected by ${who}: “${reason}”. The pull request was closed; nothing was merged.`,
    ),
  });
  emitP({ type: "stage.updated", projectId: pid, stage: review.stage });
  touchProject(db, pid);
  persist();
}

// ---------------------------------------------------------------------------
// Stage transitions
// ---------------------------------------------------------------------------

/** How long the mock takes to record an approval (Slack: a recording pull request merges). */
const RECORDING_MS = 2500;
const DEFAULT_RECORDING_BLOCK = L(
  "การตรวจสอบของพูลรีเควสต์บันทึกผลไม่ผ่านภายใน 5 นาที (จำลอง)",
  "the recording pull request's check did not pass within 5 minutes (simulated)",
);

/** D11: after Approve the step stays active while Org Brain records the approval. */
function beginRecording(db: MockDb, pid: ProjectId, st: EngineState, now: number) {
  // A string, or a bilingual value from L() (typed as string but an object at runtime).
  const blocked = st.vars.blockNextRecording ? (st.vars.blockNextRecording as string) : undefined;
  delete st.vars.blockNextRecording;
  st.wait = { type: "recording", until: now + RECORDING_MS, blocked };
  const stage = db.projects[pid].stages.find((s) => s.key === st.stage);
  if (stage) stage.recording = { state: "recording", since: nowIso() };
  emitP({ type: "stage.updated", projectId: pid, stage: st.stage });
  touchProject(db, pid);
}

/** Recording finishes (the next step may start) or is blocked for good: no retry, as in Slack. */
function checkRecording(db: MockDb, pid: ProjectId, st: EngineState, w: Extract<Wait, { type: "recording" }>, now: number): boolean {
  if (now < w.until) return false;
  const stage = db.projects[pid].stages.find((s) => s.key === st.stage);
  if (w.blocked) {
    if (!w.reported) {
      w.reported = true;
      // The conversation shows this from stage.recording (RecordingNotice); no extra message.
      if (stage) stage.recording = { state: "blocked", since: nowIso(), reason: w.blocked };
      emitP({ type: "stage.updated", projectId: pid, stage: st.stage });
      touchProject(db, pid);
      persist();
    }
    return false;
  }
  if (stage) delete stage.recording;
  st.wait = null;
  emitP({ type: "stage.updated", projectId: pid, stage: st.stage });
  return true;
}

const DEF_01: CodeDefect = {
  id: "DEF-01",
  severity: "major",
  title: L("นิทรรศการที่ตั้งเวลาเผยแพร่ถูกเผยแพร่ช้าไป 1 ชั่วโมง (เขตเวลา)", "Scheduled exhibitions publish one hour late (time-zone offset)"),
};

/** D12: the defects that send Testing back to Build when it is approved. */
export function blockingDefects(r: { stage: StageKey; defects?: CodeDefect[] }) {
  return r.stage === "tst" ? (r.defects ?? []).filter((d) => d.severity === "major" || d.severity === "critical") : [];
}

/**
 * D12: Testing was approved with open major or critical defects. As in Slack, the recording
 * marks Build and Testing as needs-review and a defect-fix build starts; Testing runs again after it.
 */
function startDefectFix(db: MockDb, pid: ProjectId) {
  const project = db.projects[pid];
  const bld = project.stages.find((s) => s.key === "bld")!;
  const tst = project.stages.find((s) => s.key === "tst")!;
  postMessage(db, pid, "tst", {
    kind: "status",
    author: { type: "system" },
    content: L(
      "อนุมัติโดยมีข้อบกพร่องที่ยังเปิดอยู่ (DEF-01) บันทึกขั้นพัฒนาและขั้นทดสอบเป็น needs review แล้ว บิลด์แก้ไขข้อบกพร่องจะเริ่มต่อไป และขั้นทดสอบจะทำอีกครั้งหลังจากนั้น",
      "Approved with open defects (DEF-01). Build and Testing are recorded as needs review; a defect-fix build runs next, then Testing again.",
    ),
  });
  tst.status = "completed";
  tst.completedAt = nowIso();
  tst.needsReview = true;
  bld.status = "active";
  bld.startedAt = nowIso();
  delete bld.completedAt;
  delete bld.needsReview;
  bld.round = (bld.round ?? 1) + 1;
  project.currentStage = "bld";
  const fresh = newEngineState("bld");
  fresh.queue = structuredClone(REWORK_SCRIPTS.bld!);
  fresh.nextAt = Date.now() + 900;
  db.engine[pid] = fresh;
  emitP({ type: "stage.updated", projectId: pid, stage: "tst" });
  emitP({ type: "stage.updated", projectId: pid, stage: "bld" });
  touchProject(db, pid);
}

function completeStage(db: MockDb, pid: ProjectId, st: EngineState) {
  const project = db.projects[pid];
  const idx = STAGE_KEYS.indexOf(st.stage);
  const stage = project.stages[idx];
  stage.status = "completed";
  stage.completedAt = nowIso();

  const docCount = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]).length;
  const next = STAGE_KEYS[idx + 1];
  postMessage(db, pid, st.stage, {
    kind: "completion",
    content: L(
      `ขั้นที่ ${idx + 1} เสร็จสิ้น อนุมัติผลงาน ${docCount} รายการ${next ? " ขั้นถัดไปเริ่มต้นโดยอัตโนมัติแล้ว" : ""}`,
      `Stage ${idx + 1} completed. ${docCount} work product${docCount === 1 ? "" : "s"} approved.${next ? " The next stage has started automatically." : ""}`,
    ),
  });
  emitP({ type: "stage.updated", projectId: pid, stage: st.stage });

  if (next) {
    const ns = project.stages[idx + 1];
    ns.status = "active";
    ns.startedAt = nowIso();
    project.currentStage = next;
    const fresh = newEngineState(next);
    // D12: a step set aside by the defect-fix loop runs again as its next round.
    if (ns.needsReview) {
      delete ns.needsReview;
      delete ns.completedAt;
      ns.round = (ns.round ?? 1) + 1;
      if (REWORK_SCRIPTS[next]) fresh.queue = structuredClone(REWORK_SCRIPTS[next]!);
    }
    if (st.vars.openDefects) fresh.vars.openDefects = true;
    if (st.vars.skipIndependentReview) fresh.vars.skipIndependentReview = true;
    fresh.nextAt = Date.now() + 900;
    db.engine[pid] = fresh;
    emitP({ type: "stage.updated", projectId: pid, stage: next });
  }
  touchProject(db, pid);
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

type HandlerFn = (db: MockDb, pid: ProjectId, st: EngineState, ctx: { questionIds: string[]; now: number }) => Step[] | void;

const answerOf = (db: MockDb, id: string) => db.questions[id]?.answer?.value;

/** The reviewer's reason plus any clarification, in one language (the reason may be bilingual). */
const correctionIntent = (st: EngineState, lang: Lang) =>
  [tx(st.vars.rejectReason, lang), tx(st.vars.clarification, lang)].filter(Boolean).join(" — ");

/** Each verified Build gets its own preview deployment; the newest one is the default preview. */
function publishBuild(db: MockDb, pid: ProjectId, buildId: string) {
  const pv = db.previews[pid];
  const build = { buildId, verifiedAt: nowIso(), model: createDesignModel() };
  pv.builds = [...(pv.builds ?? (pv.application ? [pv.application] : [])).filter((b) => b.buildId !== buildId), build];
  pv.application = build;
}

const HANDLERS: Record<HandlerName, HandlerFn> = {
  "tor.afterQuestions": (db, _pid, _st, { questionIds }) => {
    const t = answerOf(db, questionIds[1]);
    if (t?.type === "yes_no" && t.value) {
      return [
        {
          t: "say",
          text: L(
            "รับทราบ: การจำหน่ายตั๋วออนไลน์อยู่ในขอบเขต ผมจะบันทึกการรับชำระเงินเป็นขอบเขตเพิ่มเติมที่ต้องตัดสินใจเลือกผู้ให้บริการชำระเงินในขั้นวางแผน",
            "Noted: online ticket sales are in scope. I will record payment processing as an additional scope item that needs a payment provider decision during Planning.",
          ),
        },
      ];
    }
  },

  "code.application": (db, pid) => {
    const files = applicationFiles(db.projects[pid].repositories.application.name);
    files.forEach((f) => (db.code[pid][f.path] = f));
    emitP({ type: "code.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L(`สร้างซอร์สโค้ดแอปพลิเคชันแล้ว — ${files.length} ไฟล์`, `Application source generated — ${files.length} files`),
        refs: [{ kind: "code", targetId: "app/(site)/page.tsx", label: L("โค้ด", "Code") }],
      },
    ];
  },

  "bld.firstBuild": (db, pid) => {
    publishBuild(db, pid, "build-1");
    db.previews[pid].applicationBuilding = true;
    emitP({ type: "preview.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L("บิลด์ 1 ผ่านการตรวจสอบ — อัปเดตตัวอย่างแล้ว", "Build 1 verified — preview updated"),
        refs: [{ kind: "preview", targetId: "home", label: L("ตัวอย่างแอปพลิเคชัน", "Application preview") }],
      },
    ];
  },

  "bld.secondBuild": (db, pid) => {
    publishBuild(db, pid, "build-2");
    db.previews[pid].applicationBuilding = false;
    emitP({ type: "preview.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: L("บิลด์ 2 ผ่านการตรวจสอบ — อัปเดตตัวอย่างแล้ว", "Build 2 verified — preview updated") }];
  },

  "code.release": (db, pid) => {
    const files = releaseFiles();
    files.forEach((f) => (db.code[pid][f.path] = f));
    emitP({ type: "code.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L(`สร้างการกำหนดค่าการออกรุ่น (CI และ Vercel) แล้ว — ${files.length} ไฟล์`, `Release configuration (CI and Vercel) generated — ${files.length} files`),
        refs: [{ kind: "code", targetId: ".github/workflows/ci.yml", label: "ci.yml" }],
      },
    ];
  },

  /** After the Feature-issue plan is approved (Slack ST-ISS-08): GitHub issues, then hosting and the database. */
  "iss.setup": (db, pid) => {
    const p = db.projects[pid];
    const issues = REVIEWS.iss.featureIssues ?? [];
    const first = issues[0]?.id ?? "";
    const last = issues[issues.length - 1]?.id ?? "";
    return [
      {
        t: "say",
        kind: "status",
        text: L(
          `สร้างอิสชูใน GitHub แล้ว ${issues.length} รายการใน ${p.repositories.application.fullName}: ${first} ถึง ${last}`,
          `GitHub issues created in ${p.repositories.application.fullName}: ${first} to ${last} (${issues.length}).`,
        ),
        refs: [{ kind: "external", targetId: `${p.repositories.application.url}/issues`, label: L("อิสชูใน GitHub", "GitHub issues") }],
      },
      { t: "pause", ms: 500 },
      {
        t: "say",
        kind: "status",
        text: L("โฮสติ้งของ `{app}`: UAT: Vercel preview deployment; ออกรุ่น: Vercel production", "Hosting for `{app}`: UAT: Vercel preview deployments; release: Vercel production."),
      },
      { t: "say", kind: "status", text: L("พื้นที่จัดเก็บข้อมูล: Neon Postgres", "Storage: Neon Postgres.") },
      {
        t: "say",
        kind: "status",
        text: L(
          "สร้างฐานข้อมูล Neon ในภูมิภาคสิงคโปร์ (aws-ap-southeast-1) แล้ว มี branch production สำหรับระบบใช้งานจริงและ branch preview สำหรับพรีวิว",
          "A Neon database was created in Singapore (aws-ap-southeast-1), with a production branch for production and a preview branch for the previews.",
        ),
      },
      {
        t: "say",
        kind: "status",
        text: L(
          "โหมดจำลอง: ไม่มีการสร้างอิสชู โปรเจกต์ Vercel หรือฐานข้อมูลจริง",
          "Mock mode: no GitHub issues, Vercel project or database were actually created.",
        ),
      },
    ];
  },

  /** After Release is approved (Slack ST-REL-08): the production deployment of the approved commit starts. */
  "rel.deploy": (db, pid) => {
    const p = db.projects[pid];
    const h = db.handoff[pid];
    h.productionUrl = productionUrl(p.repositories.application.name);
    h.releaseId = "1.0.0";
    emitP({ type: "handoff.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L(
          "เริ่มนำ `{app}` ขึ้นใช้งานจริงแล้ว: {productionUrl} จะใช้งานได้เมื่อบิลด์เสร็จ",
          "Production deployment started for `{app}`: {productionUrl} goes live when the build finishes.",
        ),
        refs: [{ kind: "external", targetId: h.productionUrl, label: L("ระบบใช้งานจริง", "Production") }],
      },
      { t: "pause", ms: 900 },
      { t: "say", kind: "status", text: L("โหมดจำลอง: ไม่มีการนำขึ้นใช้งานจริง", "Mock mode: nothing was actually deployed.") },
    ];
  },

  /** ST-TST-08: the pull request waits for browser verification (up to 30 minutes in Slack); shown on the run line. */
  "tst.browserVerify": (db, pid) => {
    const run = currentRun(db, pid);
    if (run) {
      run.progress = { current: 3, total: RUN_STAGES.length, label: L("รอการตรวจสอบบนเบราว์เซอร์ นาทีที่ 1 จากไม่เกิน 30", "Waiting for browser verification, minute 1 of up to 30") };
      run.lastActivityAt = nowIso();
      emitRun(pid, run);
    }
    return [{ t: "pause", ms: 2500 }];
  },

  "tst.defectFix": (db, pid) => {
    startDefectFix(db, pid);
  },

  "bld.defectFix": (db, pid, st) => {
    publishBuild(db, pid, "build-3");
    db.previews[pid].applicationBuilding = false;
    emitP({ type: "preview.updated", projectId: pid });
    const round = db.projects[pid].stages.find((s) => s.key === "bld")?.round;
    reviseDocument(
      db,
      pid,
      "impl-verification",
      L("รอบแก้ไขข้อบกพร่อง: แก้ DEF-01 (เขตเวลาของการตั้งเวลาเผยแพร่) เพิ่ม unit test 2 รายการ ผ่านทั้งหมด 66 รายการ", "Defect-fix round: DEF-01 fixed (scheduled publishing time zone); 2 unit tests added, 66 of 66 pass."),
      round,
    );
    st.vars.pendingChanges = [L("แก้ DEF-01: การตั้งเวลาเผยแพร่ใช้เขตเวลา Asia/Bangkok", "Fixed DEF-01: scheduled publishing uses the Asia/Bangkok time zone")];
    st.vars.changedDocs = ["impl-verification"];
    return [{ t: "say", kind: "status", text: L("บิลด์ 3 ผ่านการตรวจสอบ — อัปเดตตัวอย่างแล้ว", "Build 3 verified — preview updated") }];
  },

  "tst.retest": (db, pid, st) => {
    const round = db.projects[pid].stages.find((s) => s.key === "tst")?.round;
    reviseDocument(db, pid, "test-report", L("รอบที่ทดสอบซ้ำ: ผ่าน 10/10 DEF-01 ปิดแล้ว", "Retest round: 10/10 passed; DEF-01 closed."), round);
    st.vars.pendingChanges = [L("DEF-01 ปิดแล้วหลังบิลด์แก้ไขข้อบกพร่อง", "DEF-01 closed after the defect-fix build")];
    st.vars.changedDocs = ["test-report"];
  },

  "tst.afterPerformance": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "single_choice" && a.optionId === "accept") {
      st.vars.perfDeviation = true;
      return [
        {
          t: "say",
          text: L(
            "บันทึกเป็นความคลาดเคลื่อนที่ทราบแล้วในรายงานผลการทดสอบ และจะแสดงเป็นรายการค้างในการตรวจทาน",
            "Recorded as a known deviation in the Test Report. It will appear as an open item in the review.",
          ),
        },
      ];
    }
    return [
      { t: "say", text: L("กำลังปรับขนาดรูปภาพบนหน้านิทรรศการและทดสอบประสิทธิภาพซ้ำ", "Optimizing responsive images on the Exhibitions page and re-running the performance test.") },
      { t: "pause", ms: 1600 },
      { t: "say", kind: "status", text: L("ทดสอบซ้ำ: LCP หน้านิทรรศการ 2.1 วินาที — ผ่านเป้าหมาย", "Re-test: Exhibitions LCP 2.1 s — target met") },
    ];
  },

  "uat.run": (db, pid) => {
    const evidenceKeys = ["01", "02", "03", "04", "05", "06", "08"].map((n) => `uat-evidence-${n}`);
    evidenceKeys.forEach((k) => upsertDocument(db, pid, k, { locked: false }));
    const ref = (n: string) => [{ kind: "document" as const, targetId: `uat-evidence-${n}`, label: docTitle(`uat-evidence-${n}`) }];
    const line = (th: string, en: string, n?: string): Step => ({ t: "say", kind: "status", text: L(th, en), refs: n ? ref(n) : undefined });
    return [
      line("UAT-01 ผู้เยี่ยมชมดูนิทรรศการแนะนำ — ผ่าน", "UAT-01 Visitor browses featured exhibitions — Passed", "01"),
      { t: "pause", ms: 400 },
      line("UAT-02 ผู้เยี่ยมชมกรองนิทรรศการตามวันที่ — ผ่าน", "UAT-02 Visitor filters exhibitions by date — Passed", "02"),
      line("UAT-03 ผู้เยี่ยมชมอ่านรายละเอียดนิทรรศการ — ผ่าน", "UAT-03 Visitor reads exhibition detail — Passed", "03"),
      line("UAT-04 ผู้เยี่ยมชมตรวจสอบเวลาทำการ — ผ่าน", "UAT-04 Visitor checks opening hours — Passed", "04"),
      { t: "pause", ms: 400 },
      {
        t: "say",
        text: L(
          "UAT-05 ไม่ผ่านในการทดสอบรอบแรก: ตัวอย่างใน CMS แสดงวันที่แบบคริสต์ศักราชบนหน้าภาษาไทย ผมแก้ไขรูปแบบวันที่และทดสอบสถานการณ์นี้ซ้ำแล้ว",
          "UAT-05 failed on the first run: the CMS preview showed Gregorian dates on Thai pages. I corrected the date formatting and re-ran the scenario.",
        ),
      },
      { t: "pause", ms: 700 },
      line("UAT-05 บรรณาธิการสร้างนิทรรศการสองภาษา — ผ่านหลังแก้ไข", "UAT-05 Editor creates a bilingual exhibition — Passed after fix", "05"),
      line("UAT-06 ผู้เผยแพร่อนุมัติการเผยแพร่ตามกำหนดเวลา — ผ่าน", "UAT-06 Publisher approves scheduled publication — Passed", "06"),
      line("UAT-08 ผู้เยี่ยมชมสลับภาษา — ผ่าน", "UAT-08 Visitor switches language — Passed", "08"),
      line("UAT-07 ผู้เยี่ยมชมชำระเงินซื้อตั๋วบนเว็บไซต์จำหน่ายตั๋ว — ยังไม่ได้ทดสอบ", "UAT-07 Visitor completes purchase on ticketing site — Not Tested"),
      { t: "ask", questions: ["uat.exclusion"], then: "uat.afterExclusion" },
    ];
  },

  "uat.afterExclusion": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    st.vars.uat07 = a?.type === "single_choice" && a.optionId === "exclude" ? "excluded" : "not_tested";
    return [
      { t: "docs", keys: ["acceptance-record"] },
      {
        t: "say",
        text: L(
          "ผลการตรวจรับ: ผ่าน 7 จาก 8 สถานการณ์พร้อมหลักฐาน UAT-07 ยังไม่ได้ทดสอบและไม่นับเป็นผ่าน กรุณาตรวจทานผลการตรวจรับโดยรวม",
          "Acceptance results: 7 of 8 scenarios passed with evidence. UAT-07 is Not Tested and is not counted as passed. Please review the overall acceptance results.",
        ),
      },
      { t: "review", key: "uat" },
    ];
  },

  "rel.finish": () => [
    { t: "docs", keys: ["release-notes", "software-configuration", "dev-setup"] },
    {
      t: "say",
      text: L(
        "ฐานที่อนุมัติแล้วทั้ง 8 ขั้นตรงกับคอมมิตที่จะออกรุ่น และ CI ผ่าน การนำขึ้นใช้งานจริงยังไม่เริ่ม — จะเริ่มเมื่อขั้นออกรุ่นได้รับการอนุมัติ ผ่านการเชื่อมต่อโฮสติ้งขององค์กร",
        "All 8 approved baselines match the release commit and CI passes. The production deployment has not started: it starts when Release is approved, through the organization's hosting connection.",
      ),
      refs: [{ kind: "document", targetId: "release-notes", label: L("บันทึกการออกรุ่น", "Release Notes") }],
    },
    { t: "review", key: "rel" },
  ],

  "rejection.afterClarification": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "free_text") st.vars.clarification = [String(st.vars.clarification ?? ""), tx(a.text, "en")].filter(Boolean).join(" ");
    return [{ t: "call", handler: "rejection.plan" }];
  },

  "rejection.plan": (db, pid, st) => {
    const docs = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]).map(docTitle);
    const intentIn = (lang: Lang) => correctionIntent(st, lang);
    return [
      {
        t: "say",
        text: LL((lang) =>
          lang === "th"
            ? `**การแก้ไขที่ต้องการ:** ${intentIn("th")}\n\n**แผนการแก้ไข**\n1. ปรับปรุง${docs.map((d) => tx(d, "th")).join(", ") || "ผลงานที่เกี่ยวข้อง"}\n2. ตรวจสอบขั้นนี้ซ้ำ\n3. ส่งตรวจทานอีกครั้งพร้อมไฮไลต์การเปลี่ยนแปลง`
            : `**Intended correction:** ${intentIn("en")}\n\n**Correction plan**\n1. Revise ${docs.map((d) => tx(d, "en")).join(", ") || "the affected deliverables"}.\n2. Re-run this stage's verification.\n3. Resubmit for review with the changes highlighted.`,
        ),
      },
      { t: "ask", questions: ["rejection.plan"], then: "rejection.afterPlan" },
    ];
  },

  "rejection.afterPlan": (db, _pid, _st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "yes_no" && a.value) {
      return [{ t: "say", text: L("กำลังดำเนินการแก้ไขตามแผนที่อนุมัติ", "Applying the approved corrections.") }, { t: "call", handler: "rejection.redo" }];
    }
    return [{ t: "ask", questions: ["rejection.planChange"], then: "rejection.afterClarification" }];
  },

  "rejection.redo": (db, pid, st) => {
    const keys = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]);
    const round = Object.values(db.reviews).filter((r) => r.projectId === pid && r.stage === st.stage).length + 1;
    const th = correctionIntent(st, "th");
    const en = correctionIntent(st, "en");
    keys.forEach((k) => {
      reviseDocument(
        db, pid, k,
        L(`## การแก้ไขสำหรับการตรวจทานรอบที่ ${round}\n- บันทึกความเห็นของผู้ตรวจทาน: ${th}`, `## Revision for review round ${round}\n- Reviewer feedback recorded: ${en}`),
        round,
      );
      db.documents[docId(pid, k)].lockedByAi = true;
      db.documents[docId(pid, k)].processing = "not_ready";
    });
    st.vars.pendingChanges = [
      // The mock only appends a revision note; it must not claim the correction was made.
      L(`เพิ่มบันทึกการแก้ไขแล้ว (จำลอง): ${th}`, `Revision note added (simulated): ${en}`),
      ...keys.map((k) => {
        const v = db.documents[docId(pid, k)].version;
        return LL((lang) => (lang === "th" ? `ปรับปรุง${tx(docTitle(k), "th")}แล้ว (v${v})` : `${tx(docTitle(k), "en")} revised (v${v})`));
      }),
    ];
    st.vars.changedDocs = keys;
    delete st.vars.rejectReason;
    delete st.vars.clarification;
    return [
      { t: "pause", ms: 1500 },
      { t: "docs.finish", keys },
      { t: "say", kind: "status", text: L("ตรวจสอบขั้นนี้ซ้ำแล้ว — ผ่าน", "Stage verification re-run — passed") },
      { t: "review", key: st.stage },
    ];
  },

  /**
   * Stage 1 opening. The script was written for the sample project's inputs;
   * any other project replays it, so the AI does not claim to have read them
   * and a status line says the conversation is a scripted sample.
   */
  "tor.readInputs": (db, pid) => {
    const refs: Reference[] = [{ kind: "input", targetId: "*", label: L("ขอบเขตงาน (TOR)", "Terms of reference") }];
    if (db.engine[pid]?.vars.scriptMatchesInputs) {
      return [
        {
          t: "say",
          text: L(
            "ผมได้รับ TOR ของ **{project}** และอ่านแล้ว TOR อธิบายเว็บไซต์พิพิธภัณฑ์สองภาษาพร้อม CMS สำหรับนิทรรศการและข้อมูลการเยี่ยมชม",
            "I have received the terms of reference for **{project}** and read them. They describe a bilingual museum website with a CMS for exhibitions and visiting information.",
          ),
          refs,
        },
      ];
    }
    return [
      { t: "say", text: L("ผมได้รับ TOR ของ **{project}** แล้ว", "I have received the terms of reference for **{project}**."), refs },
      {
        t: "say",
        kind: "status",
        text: L(
          "โหมดจำลอง: บทสนทนานี้เป็นตัวอย่างตามสคริปต์ของโครงการพิพิธภัณฑ์ริมน้ำ ไม่ได้อิงจาก TOR ของคุณ",
          "Mock mode: this conversation replays the Riverside Museum sample script. It is not based on your TOR.",
        ),
      },
    ];
  },

  "closure.finalize": (db, pid, st) => {
    const project = db.projects[pid];
    project.status = "finalizing";
    db.handoff[pid].state = "finalizing";
    const msg = postMessage(db, pid, st.stage, { kind: "finalization", finalization: "finalizing", content: L("กำลังปิดโครงการ", "Closing the project") });
    st.vars.finalizationMessageId = msg.id;
    emitP({ type: "handoff.updated", projectId: pid });
    touchProject(db, pid);
    return [{ t: "pause", ms: 2500 }, { t: "call", handler: "closure.publish" }, { t: "pause", ms: 2500 }, { t: "call", handler: "closure.verify" }];
  },

  "closure.publish": (db, pid) => {
    const h = db.handoff[pid];
    h.commitSha = Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    h.publishedAt = nowIso();
    h.publishedDocumentIds = Object.values(db.documents).filter((d) => d.projectId === pid).map((d) => d.id);
    h.approvalCount = Object.values(db.reviews).filter((r) => r.projectId === pid && r.status === "approved").length;
    h.guides = [
      { kind: "setup", documentId: docId(pid, "dev-setup") },
      { kind: "release", documentId: docId(pid, "release-notes") },
      { kind: "closure", documentId: docId(pid, "closure-report") },
    ];
    emitP({ type: "handoff.updated", projectId: pid });
  },

  "closure.verify": (db, pid, st) => {
    const h = db.handoff[pid];
    const project = db.projects[pid];
    const msg = db.messages[String(st.vars.finalizationMessageId)];
    const ciLabel = L("เวิร์กโฟลว์ CI บนคอมมิตที่ออกรุ่น", "CI workflow on the released commit");
    if (st.vars.forceFinalizationFailure) {
      h.state = "failed";
      h.ciVerification = [{ id: "ci", label: ciLabel, outcome: "fail" }];
      haltWithFailure(db, pid, st);
      if (msg) {
        msg.finalization = "failed";
        emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
      }
      return;
    }
    h.ciVerification = [{ id: "ci", label: ciLabel, outcome: "pass", url: `${project.repositories.application.url}/actions` }];
    h.state = "completed";
    h.completedAt = nowIso();
    const stage = project.stages[STAGE_KEYS.length - 1];
    stage.status = "completed";
    stage.completedAt = nowIso();
    project.status = "completed";
    st.halted = true;
    if (msg) {
      msg.finalization = "completed";
      emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
    }
    status(db, pid, st.stage, L("อนุมัติการปิดโครงการแล้ว · ทุกขั้นตอนของโครงการนี้ได้รับการอนุมัติ", "Closure approved · every step of this project is approved."));
    status(
      db, pid, st.stage,
      L(
        "โหมดจำลอง: การเผยแพร่และการตรวจสอบ CI เป็นการจำลอง ไม่มีการเปลี่ยนแปลงรีโพสิทอรี GitHub ใด ๆ",
        "Mock mode: publication and CI verification were simulated. No GitHub repositories were modified.",
      ),
    );
    emitP({ type: "handoff.updated", projectId: pid });
    emitP({ type: "stage.updated", projectId: pid, stage: "cls" });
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
      settleChecks(r);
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
    content: L(
      "การทำงานหยุดลงหลังการกู้คืนอัตโนมัติไม่สำเร็จ ผู้ดูแลโรงงานซอฟต์แวร์จะเป็นผู้ตรวจสอบโครงการนี้ (โหมดจำลอง: ไม่มีการส่งการแจ้งเตือนจริง)",
      "Execution stopped after automatic recovery was exhausted. The factory administrator is responsible for investigating this project. (Mock mode: no real notification was sent.)",
    ),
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
      status(db, pid, st.stage, LL((lang: Lang) => `${lang === "th" ? "กำลังจัดทำ" : "Drafting"} ${tx(joinL(step.keys.map(docTitle)), lang)}…`));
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
        step.keys.length === 1 ? L("ผลงานพร้อมแล้ว", "Work product ready") : L("ผลงานพร้อมแล้ว", "Work products ready"),
        step.keys.map((k) => docRef(pid, k)),
      );
      break;
    case "ask": {
      const ids = createQuestions(db, pid, st, step.questions);
      postQuestions(db, pid, st, ids, step.then);
      break;
    }
    case "review":
      createReview(db, pid, st);
      break;
    case "complete_stage":
      completeStage(db, pid, st);
      break;
    case "call": {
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
  if (w.type === "recording") return checkRecording(db, pid, st, w, now);
  if (w.type === "review") {
    const r = db.reviews[w.reviewId];
    if (r?.status === "pending") {
      if (r.verification.some((v) => v.outcome === "running")) {
        if (advanceChecks(db, pid, st, r, now)) persist();
        return false;
      }
      // A failed check sends the card back to the AI automatically (at most MAX_AUTO_FIXES times per step).
      if (typeof st.vars.autoFixAt === "number" && now >= st.vars.autoFixAt) {
        delete st.vars.autoFixAt;
        r.status = "revision_requested";
        st.vars.autoFixes = Number(st.vars.autoFixes ?? 0) + 1;
        emitP({ type: "review.updated", projectId: pid, reviewId: r.id });
        emit({ type: "projects.changed" });
      } else return false;
    }
    if (!r) return false;
    st.wait = null;
    st.simulatedDecisions = [];
    const decided = r.decisions.find((x) => x.decision === r.status);
    const who = db.users.find((u) => u.id === decided?.userId)?.name;
    const reason = decided?.reason ?? "";
    if (r.status === "approved") {
      // Closure closes the project; other steps run their after-approval work (ST-ISS-08, ST-REL-08), then the next step starts.
      st.queue.unshift(
        ...(r.kind === "closure"
          ? [{ t: "call", handler: "closure.finalize" } as const]
          : blockingDefects(r).length
            ? // D12: Testing approved with open major or critical defects: a defect-fix build, then Testing again.
              [{ t: "call", handler: "tst.defectFix" } as const]
            : [...structuredClone(APPROVAL_STEPS[r.stage] ?? []), { t: "complete_stage" } as const]),
      );
      // D11: the approval is recorded first; the work above waits until it is.
      beginRecording(db, pid, st, now);
    } else if (r.status === "revision_requested" && decided && st.vars.failNextRevisionDelivery) {
      // ST-REV-01: the decision is recorded, but the revision does not reach the agent. A reply sends it again.
      delete st.vars.failNextRevisionDelivery;
      st.vars.rejectReason = reason;
      st.vars.undeliveredRevision = r.id;
      r.revisionNotDelivered = true;
      emitP({ type: "review.updated", projectId: pid, reviewId: r.id });
      status(db, pid, st.stage, L(
        "บันทึกคำขอให้แก้ไขแล้ว แต่ส่งไม่ถึงเอเจนต์ ตอบกลับด้านล่างเพื่อส่งอีกครั้ง",
        "The revision request was recorded, but it did not reach the agent. Reply below to send it again.",
      ));
    } else if (r.status === "revision_requested" && decided) {
      st.vars.rejectReason = reason;
      st.vars.clarification = "";
      // The reviewer's reason is used directly; the AI restates it and proposes a correction plan.
      st.queue.unshift(
        {
          t: "say",
          text: L(`${who ?? "ผู้ตรวจทาน"} ขอให้แก้ไข: “${reason}”`, `${who ?? "A reviewer"} requested a revision: “${reason}”.`),
        },
        { t: "call", handler: "rejection.plan" },
      );
    } else if (r.status === "revision_requested") {
      // Sent back automatically after a failed check.
      const failed = r.verification.find((v) => v.outcome === "fail");
      const n = Number(st.vars.autoFixes ?? 1);
      st.vars.rejectReason = LL((lang) => (lang === "th" ? `แก้ไขการตรวจสอบที่ล้มเหลว: ${tx(failed?.label ?? "", "th")}` : `Fix the failed check: ${tx(failed?.label ?? "", "en")}`));
      st.vars.clarification = "";
      st.queue.unshift(
        {
          t: "say",
          kind: "status",
          text: LL((lang) =>
            lang === "th"
              ? `การตรวจสอบล้มเหลว: ${tx(failed?.label ?? "", "th")} การ์ดกลับไปให้ AI แก้ไข (ครั้งที่ ${n} จาก ${MAX_AUTO_FIXES})`
              : `A check failed: ${tx(failed?.label ?? "", "en")}. The card went back to the AI to fix it (attempt ${n} of ${MAX_AUTO_FIXES}).`,
          ),
        },
        { t: "call", handler: "rejection.redo" },
      );
    } else if (r.status === "draft_rejected") {
      st.vars.rejectReason = reason || L("ร่างถูกปฏิเสธ", "Draft rejected");
      st.vars.clarification = "";
      st.queue.unshift(
        {
          t: "say",
          text: reason
            ? L(`${who ?? "ผู้ตรวจทาน"} ปฏิเสธร่าง: “${reason}” AI จะร่างแผนใหม่อีกครั้ง`, `${who ?? "A reviewer"} rejected the draft: “${reason}”. The AI will draft the plan again.`)
            : L(`${who ?? "ผู้ตรวจทาน"} ปฏิเสธร่าง AI จะร่างแผนใหม่อีกครั้ง`, `${who ?? "A reviewer"} rejected the draft. The AI will draft the plan again.`),
        },
        { t: "call", handler: "rejection.redo" },
      );
    }
    // rejected: the adapter already stopped the project (rejectProject).
    st.nextAt = now + 500;
    return true;
  }
  const ids = w.questionIds;
  const qs = ids.map((id) => db.questions[id]).filter(Boolean);
  const attachmentsReady = qs.every((q) =>
    (q.answer?.attachmentIds ?? []).every((a) => !db.inputs[a] || db.inputs[a].deleted || db.inputs[a].processing === "ready"),
  );
  const allAnswered = qs.every((q) => q.status === "answered" || q.status === "locked");
  // Once only questions assigned to other members remain open, those (simulated) members answer shortly.
  const othersOnly = qs.filter((q) => q.status === "open");
  if (othersOnly.length && othersOnly.every((q) => !q.assigneeIds.includes(db.currentUserId))) {
    const scheduled = new Set((st.simulatedAnswers ?? []).map((a) => a.questionId));
    othersOnly
      .filter((q) => !scheduled.has(q.id) && q.assigneeIds.length)
      .forEach((q) => {
        st.simulatedAnswers = [...(st.simulatedAnswers ?? []), { questionId: q.id, userId: q.assigneeIds[0], at: now + coMemberDelay() }];
      });
  }
  if (!allAnswered || !attachmentsReady) {
    w.graceUntil = undefined;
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
  if (w.then) {
    const more = HANDLERS[w.then](db, pid, st, { questionIds: ids, now });
    if (more?.length) st.queue.unshift(...more);
  }
  st.nextAt = now + 300;
  emit({ type: "projects.changed" });
  return true;
}

function deriveStatus(db: MockDb, pid: ProjectId, st: EngineState) {
  const p = db.projects[pid];
  if (["completed", "cancelled", "failed", "finalizing", "rejected"].includes(p.status)) return;
  const next =
    st.wait?.type === "review" ? "in_review" : st.wait?.type === "recording" ? "recording" : st.wait ? "waiting_for_human" : "running";
  if (p.status !== next) {
    p.status = next;
    touchProject(db, pid);
  }
}

function advanceProject(db: MockDb, pid: ProjectId, now: number): boolean {
  const st = db.engine[pid];
  const project = db.projects[pid];
  if (!st || !project || st.halted) return false;
  if (["cancelled", "completed", "failed", "rejected"].includes(project.status)) {
    st.halted = true;
    return true;
  }
  let changed = false;

  // Simulated co-member actions (flagged as simulated).
  if (st.simulatedDecisions?.length) {
    const due = st.simulatedDecisions.filter((d) => d.at <= now);
    if (due.length) {
      st.simulatedDecisions = st.simulatedDecisions.filter((d) => d.at > now);
      due.forEach((d) => applyDecision(d.reviewId, d.userId, "approved", undefined, true));
      changed = true;
    }
  }
  if (st.simulatedAnswers?.length) {
    const due = st.simulatedAnswers.filter((a) => a.at <= now);
    if (due.length) {
      st.simulatedAnswers = st.simulatedAnswers.filter((a) => a.at > now);
      due.forEach((a) => applySimulatedAnswer(db, a.questionId, a.userId));
      changed = true;
    }
  }

  // Progressive streaming of the current AI message (time-based, so throttled tabs catch up).
  if (st.stream) {
    const m = db.messages[st.stream.messageId];
    if (!m || !m.streaming || now >= (m.streamEndAt ?? 0)) {
      if (m) {
        m.streaming = false;
        delete m.streamStartAt;
        delete m.streamEndAt;
        emitP({ type: "message.updated", projectId: pid, messageId: m.id });
      }
      st.stream = null;
    } else emitP({ type: "message.delta", projectId: pid, messageId: m.id, delta: "" });
    return true;
  }

  if (st.wait && !checkWait(db, pid, st, now)) {
    deriveStatus(db, pid, st);
    return changed;
  }
  // A decision can start a new wait (D11: recording the approval).
  if (st.wait) {
    deriveStatus(db, pid, st);
    return true;
  }
  if (now < st.nextAt) return changed;
  const step = st.queue.shift();
  if (!step) {
    deriveStatus(db, pid, st);
    return changed;
  }
  execute(db, pid, st, step, now);
  noteRunActivity(db, pid, step, now);
  deriveStatus(db, pid, db.engine[pid]);
  return true;
}

function runProject(db: MockDb, pid: ProjectId, now: number): boolean {
  const st = db.engine[pid];
  if (!st || !db.projects[pid]) return false;
  if (st.halted) return deriveRun(db, pid, now);
  const pre = prepareRun(db, pid, st, now);
  if (pre.paused) return pre.changed;
  const changed = advanceProject(db, pid, now);
  return deriveRun(db, pid, now) || pre.changed || changed;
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
// Agent runs (D3)
// ---------------------------------------------------------------------------

/** Slack's status message counts the agent's work on a step in stages ("stage k of 4"). */
const RUN_STAGES = [
  L("อ่านข้อมูลนำเข้าและขั้นก่อนหน้า", "Reading the inputs and earlier steps"),
  L("จัดทำเอกสาร", "Drafting the documents"),
  L("ตรวจสอบงาน", "Checking the work"),
  L("เตรียมการ์ดสำหรับการตรวจทาน", "Preparing the card for review"),
];
/** A new run shows "starting" this long before the agent's first step. */
const RUN_START_MS = 1200;
/** After Try again, "starting" stays a little longer, so the new run is visible. */
const RUN_RETRY_START_MS = 2500;
/** As Slack's phase watch: a run with no activity for this long may have stopped. */
export const RUN_STALL_MS = 10 * 60 * 1000;
/** States the engine does not leave by itself: the agent waits for Check now or Try again. */
const HELD: ReadonlySet<AgentRunStatus> = new Set(["may_have_stopped", "failed", "stopped_before_start"]);
const DEFAULT_RUN_ERROR = L("เซสชันของเอเจนต์จบลงโดยไม่คาดคิด (จำลอง)", "the agent's session ended unexpectedly (simulated)");

/** What the development helpers can force a run into. "quiet": may have stopped, but the agent is only quiet. */
export type ForcedRunState = "may_have_stopped" | "quiet" | "failed" | "stopped_before_start";

type StoredRun = MockRun & { startsAt?: number };

export function currentRun(db: MockDb, pid: ProjectId): StoredRun | undefined {
  const id = db.engine[pid]?.runId;
  return id ? (db.runs[id] as StoredRun | undefined) : undefined;
}

const emitRun = (pid: ProjectId, run: MockRun) => emitP({ type: "run.updated", projectId: pid, runId: run.id });

function startRun(db: MockDb, pid: ProjectId, st: EngineState, now: number, startMs = RUN_START_MS): StoredRun {
  const run: StoredRun = {
    id: nextId("run"),
    projectId: pid,
    step: st.stage,
    status: "starting",
    progress: { current: 1, total: RUN_STAGES.length, label: RUN_STAGES[0] },
    startedAt: new Date(now).toISOString(),
    lastActivityAt: new Date(now).toISOString(),
    startsAt: now + startMs,
  };
  db.runs ??= {};
  db.runs[run.id] = run;
  st.runId = run.id;
  st.nextAt = Math.max(st.nextAt, now + startMs);
  emitRun(pid, run);
  return run;
}

/** Ends a message that is still streaming at once (the agent stopped). */
function endStream(db: MockDb, pid: ProjectId, st: EngineState) {
  if (!st.stream) return;
  const m = db.messages[st.stream.messageId];
  if (m) {
    m.streaming = false;
    delete m.streamStartAt;
    delete m.streamEndAt;
    emitP({ type: "message.updated", projectId: pid, messageId: m.id });
  }
  st.stream = null;
}

function forceRun(db: MockDb, pid: ProjectId, st: EngineState, kind: ForcedRunState, now: number) {
  let run = currentRun(db, pid);
  if (!run || run.step !== st.stage) run = startRun(db, pid, st, now);
  endStream(db, pid, st);
  delete run.startsAt;
  delete run.paused;
  delete run.error;
  if (kind === "may_have_stopped" || kind === "quiet") {
    run.status = "may_have_stopped";
    run.lastActivityAt = new Date(now - RUN_STALL_MS).toISOString();
    run.paused = kind === "quiet" ? "quiet" : "stopped";
  } else if (kind === "failed") {
    run.status = "failed";
    run.error = typeof st.vars.forceRunError === "string" && st.vars.forceRunError ? st.vars.forceRunError : DEFAULT_RUN_ERROR;
  } else {
    run.status = "stopped_before_start";
    run.progress = undefined;
  }
  delete st.vars.forceRunError;
  emitRun(pid, run);
}

/**
 * Before the engine advances a project: applies a forced run state (development
 * helpers, or `vars.forceRun` in the stored DB), starts a run when the step has
 * work and no current run, and holds the project while its run waits for Check
 * now or Try again.
 */
function prepareRun(db: MockDb, pid: ProjectId, st: EngineState, now: number): { paused: boolean; changed: boolean } {
  const forced = st.vars.forceRun;
  if (typeof forced === "string") {
    delete st.vars.forceRun;
    forceRun(db, pid, st, forced as ForcedRunState, now);
    return { paused: true, changed: true };
  }
  const run = currentRun(db, pid);
  if (run && run.step === st.stage && HELD.has(run.status)) return { paused: true, changed: false };
  const busy = st.queue.length > 0 || Boolean(st.stream);
  if (!st.wait && busy && (!run || run.step !== st.stage || run.status === "finished")) {
    startRun(db, pid, st, now);
    return { paused: false, changed: true };
  }
  return { paused: false, changed: false };
}

/** After the engine advanced: the run's status follows what the agent is doing. */
function deriveRun(db: MockDb, pid: ProjectId, now: number): boolean {
  const st = db.engine[pid];
  const run = currentRun(db, pid);
  if (!st || !run) return false;
  const project = db.projects[pid];
  const over = st.halted || ["completed", "cancelled", "failed", "rejected"].includes(project.status) || run.step !== st.stage;
  if (!over && HELD.has(run.status)) return false;
  let status: AgentRunStatus;
  if (over || st.wait?.type === "review" || st.wait?.type === "recording") status = "finished";
  else if (run.startsAt && now < run.startsAt) status = "starting";
  else if (st.wait?.type === "questions") status = "waiting_for_answer";
  else if (!st.queue.length && !st.stream) status = "finished";
  else status = "running";
  if (status === run.status) return false;
  run.status = status;
  if (status !== "starting") delete run.startsAt;
  if (status === "finished") delete run.paused;
  emitRun(pid, run);
  return true;
}

/** Each step the agent takes counts as activity, and moves "stage k of n" on. */
function noteRunActivity(db: MockDb, pid: ProjectId, step: Step, now: number) {
  const st = db.engine[pid];
  const run = currentRun(db, pid);
  if (!st || !run || run.step !== st.stage) return;
  run.lastActivityAt = new Date(now).toISOString();
  const next = st.queue[0]?.t === "review" || step.t === "review" ? 4 : step.t === "docs.finish" ? 3 : step.t === "docs" ? 2 : 1;
  const current = run.progress?.current ?? 1;
  if (next > current) {
    run.progress = { current: next, total: RUN_STAGES.length, label: RUN_STAGES[next - 1] };
    emitRun(pid, run);
  }
}

/**
 * Check now (TR-AR-06): a run that may have stopped is started again, or is
 * found still running. Returns what the check found, for the person who pressed it.
 */
export function checkRun(runId: string): string {
  const db = getDb();
  const run = db.runs[runId] as StoredRun;
  const st = db.engine[run.projectId];
  const now = Date.now();
  let message: string;
  if (run.status === "may_have_stopped") {
    message =
      run.paused === "quiet"
        ? L("เอเจนต์ยังทำงานอยู่ เพียงแต่เงียบไปสักพัก ไม่มีสิ่งใดสูญหาย", "The agent is still running. It was only quiet for a while; nothing was lost.")
        : L("เอเจนต์หยุดไปแล้ว ระบบเริ่มให้ใหม่และทำต่อจากจุดที่หยุด", "The agent had stopped. It was started again and continues where it stopped.");
    delete run.paused;
    run.status = "running";
    run.lastActivityAt = new Date(now).toISOString();
    if (st) st.nextAt = Math.max(st.nextAt, now + STEP_GAP_MS);
    emitRun(run.projectId, run);
    deriveRun(db, run.projectId, now);
    persist();
  } else if (run.status === "failed" || run.status === "stopped_before_start") {
    message = L("เอเจนต์หยุดแล้ว กด ลองอีกครั้ง เพื่อให้ทำต่อ", "The agent has stopped. Press Try again to continue.");
  } else if (run.status === "waiting_for_answer") {
    message = L("เอเจนต์กำลังรอคำตอบของคำถามด้านบน", "The agent is waiting for an answer to its question.");
  } else if (run.status === "finished") {
    message = L("เอเจนต์ทำงานขั้นนี้เสร็จแล้ว", "The agent has finished this step.");
  } else {
    message = L("เอเจนต์ยังทำงานอยู่", "The agent is still running.");
  }
  return message;
}

/**
 * Try again (TR-AR-08, TR-AR-13): the agent continues in a new run from where it
 * stopped. Logged in the conversation, as Slack logs "continue (Try again)".
 */
export function retryRun(runId: string, userName: string) {
  const db = getDb();
  const run = db.runs[runId];
  const st = db.engine[run.projectId];
  const now = Date.now();
  postMessage(db, run.projectId, st.stage, {
    kind: "status",
    content: L(`${userName} กด ลองอีกครั้ง เอเจนต์ทำงานต่อ`, `${userName} pressed Try again. The agent continues.`),
  });
  const next = startRun(db, run.projectId, st, now, RUN_RETRY_START_MS);
  next.progress = run.progress ?? next.progress;
  touchProject(db, run.projectId);
  persist();
}

// ---------------------------------------------------------------------------
// Replies to the agent (D4)
// ---------------------------------------------------------------------------

/** Is an approval card waiting on the project's current step? Then a reply is held (TR-X-18). */
export function cardWaiting(db: MockDb, pid: ProjectId): boolean {
  const st = db.engine[pid];
  if (!st) return false;
  return Object.values(db.reviews).some((r) => r.projectId === pid && r.stage === st.stage && r.status === "pending");
}

/** What the agent says to a reply: a simple canned answer that names the files it read. */
function replyAnswer(files: ReplyFileInput[], waiting: boolean) {
  const lines = (f: ReplyFileInput) => f.text.split(/\r?\n/).filter((l) => l.trim()).length;
  const list = (lang: Lang) =>
    files.map((f) => (lang === "th" ? `- \`${f.name}\` (${lines(f)} บรรทัด)` : `- \`${f.name}\` (${lines(f)} ${lines(f) === 1 ? "line" : "lines"})`)).join("\n");
  return LL((lang) => {
    const th = lang === "th";
    const head = files.length
      ? th
        ? `ขอบคุณครับ ผมอ่านข้อความและไฟล์ที่แนบมา ${files.length} ไฟล์แล้ว:\n\n${list(lang)}\n\nผมจะนำไปใช้ในงานขั้นนี้`
        : `Thanks. I read your reply and the ${files.length} attached ${files.length === 1 ? "file" : "files"}:\n\n${list(lang)}\n\nI'll use them in this step's work.`
      : th
        ? "ขอบคุณครับ ผมอ่านข้อความแล้ว และจะนำไปใช้ในงานขั้นนี้"
        : "Thanks. I read your reply and will take it into account in this step's work.";
    const tail = waiting
      ? th
        ? "\n\nผมยังต้องการคำตอบของคำถามด้านบนเพื่อทำงานต่อ"
        : "\n\nI still need your answer to the question above to continue."
      : "";
    return head + tail;
  });
}

/**
 * A member's reply (TR-TM-01, TR-AR-11): posted with its files, then passed to
 * the agent. A run that may have stopped, failed or stopped before starting is
 * continued (Slack's "continue"); after a reply without a card a new run starts.
 * While questions wait, the agent answers and keeps waiting for them.
 */
export function replyToAgent(pid: ProjectId, userId: string, userName: string, text: string, files: ReplyFileInput[]) {
  const db = getDb();
  const st = db.engine[pid];
  const now = Date.now();
  const stamp = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  postMessage(db, pid, st.stage, {
    kind: "text",
    author: { type: "user", userId },
    content: text,
    files: files.map((f) => ({ name: f.name, path: `intake/replies/${stamp}-${f.name}`, size: f.size })),
  });
  const undelivered = typeof st.vars.undeliveredRevision === "string" ? db.reviews[st.vars.undeliveredRevision] : undefined;
  if (undelivered) {
    // ST-REV-01 → the reply delivers the recorded revision; the agent revises as usual.
    delete st.vars.undeliveredRevision;
    delete undelivered.revisionNotDelivered;
    emitP({ type: "review.updated", projectId: pid, reviewId: undelivered.id });
    status(db, pid, st.stage, L(`${userName} ส่งคำขอให้แก้ไขถึงเอเจนต์อีกครั้ง`, `${userName} sent the revision request to the agent again.`));
    st.vars.clarification = text;
    st.queue.unshift({ t: "call", handler: "rejection.plan" });
    st.nextAt = Math.max(st.nextAt, now + STEP_GAP_MS);
    touchProject(db, pid);
    persist();
    return;
  }
  const waiting = st.wait?.type === "questions";
  const run = currentRun(db, pid);
  if (run && run.step === st.stage && HELD.has(run.status)) {
    postMessage(db, pid, st.stage, {
      kind: "status",
      content: L(`${userName} ตอบกลับ เอเจนต์ทำงานต่อ`, `${userName} replied. The agent continues.`),
    });
    if (run.status === "may_have_stopped") {
      delete run.paused;
      run.status = "running";
      run.lastActivityAt = new Date(now).toISOString();
      emitRun(pid, run);
    } else {
      const next = startRun(db, pid, st, now);
      next.progress = run.progress ?? next.progress;
    }
  }
  if (waiting) {
    // The agent is waiting for its questions: it answers now and goes on waiting.
    endStream(db, pid, st);
    say(db, pid, st, replyAnswer(files, true));
  } else {
    st.queue.unshift({ t: "say", text: replyAnswer(files, false) });
    st.nextAt = Math.max(st.nextAt, now + STEP_GAP_MS);
  }
  touchProject(db, pid);
  persist();
}

/** Development helper: force the project's current run into a state (D3). */
export function forceRunState(pid: ProjectId, kind: ForcedRunState = "may_have_stopped", error?: string) {
  const st = getDb().engine[pid];
  if (!st) return;
  st.vars.forceRun = kind;
  if (error) st.vars.forceRunError = error;
  persist();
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
    st.simulatedAnswers = [];
    st.simulatedDecisions = [];
  }
  Object.values(db.messages)
    .filter((m) => m.projectId === pid && m.streaming)
    .forEach((m) => {
      m.streaming = false;
      delete m.streamStartAt;
      delete m.streamEndAt;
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

/** Development helper: make the first check of the next review card fail (it then goes back to the AI, at most twice). */
export function failNextChecks(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.failNextChecks = true;
  persist();
}

/** Development helper (D12): the next Testing report has an open major defect, so approving it starts a defect-fix build. */
export function openDefectsOnNextTesting(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.openDefects = true;
  persist();
}

/** Development helper (ST-REV-01): the next Request revision is recorded but does not reach the agent. */
export function failNextRevisionDelivery(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.failNextRevisionDelivery = true;
  persist();
}

/** Development helper (ST-BLD-08): the next Build card is posted without the independent review. */
export function skipNextIndependentReview(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.skipIndependentReview = true;
  persist();
}

/** Development helper (D11): the next approval's recording is blocked, with Org Brain's reason. */
export function blockNextRecording(pid: ProjectId, reason?: string) {
  const st = getDb().engine[pid];
  if (st) st.vars.blockNextRecording = reason ?? DEFAULT_RECORDING_BLOCK;
  persist();
}

/** Development helper: make closing the project (after Closure is approved) fail. */
export function failNextFinalization(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.forceFinalizationFailure = true;
  persist();
}

/**
 * As in Slack when people add commits after a card was posted (GT-09): the open
 * card is superseded and a new card for the same step replaces it, with its
 * checks running again. Returns the new card.
 */
export function replaceCard(pid: ProjectId) {
  const db = getDb();
  const st = db.engine[pid];
  const old = st?.wait?.type === "review" ? db.reviews[st.wait.reviewId] : undefined;
  if (!st || !old || old.status !== "pending") return undefined;
  const final = old.finalVerification ?? old.verification;
  const review: MockReview = {
    ...structuredClone(old),
    id: nextId("rev"),
    round: old.round + 1,
    verification: final.map((v) => ({ id: v.id, label: v.label, outcome: "running" })),
    finalVerification: final,
    checksStartAt: Date.now(),
    failCheck: undefined,
    changesSinceLastRound: [
      L("การ์ดนี้แทนที่การ์ดก่อนหน้า: มีการเพิ่มคอมมิตหลังจากโพสต์การ์ดนั้น", "This card replaces an earlier one: people added commits after it."),
    ],
    decisions: [],
    createdAt: nowIso(),
  };
  old.status = "superseded";
  old.replacedById = review.id;
  settleChecks(old);
  db.reviews[review.id] = review;
  postMessage(db, pid, review.stage, { kind: "review", reviewId: review.id, content: review.summary });
  st.wait = { type: "review", reviewId: review.id };
  st.simulatedDecisions = [];
  delete st.vars.autoFixAt;
  emitP({ type: "review.updated", projectId: pid, reviewId: old.id });
  emitP({ type: "review.updated", projectId: pid, reviewId: review.id });
  emit({ type: "projects.changed" });
  persist();
  return review;
}

/**
 * Another member decides the open card first (simulated, as if in Slack): with
 * policy "any" they approve it; otherwise they request a revision. Either way the
 * card closes.
 */
export function decideElsewhere(reviewId: string) {
  const db = getDb();
  const r = db.reviews[reviewId];
  if (!r || r.status !== "pending") return;
  const other = r.eligibleReviewerIds.find((u) => u !== db.currentUserId && !r.decisions.some((d) => d.userId === u));
  if (!other) return;
  if (r.policy === "any") applyDecision(reviewId, other, "approved", undefined, true);
  // A reason is typed by a person, so it stays plain text (the engine quotes it in both languages).
  else applyDecision(reviewId, other, "revision_requested", "Decided in Slack (simulated).", true);
}

/**
 * Development helper (D8): the next decision pressed on this project's open card
 * arrives just after someone else changed it, so it is refused. "replaced": a
 * newer card replaced it (card_replaced); "decided": another member decided it
 * first (card_closed).
 */
export function raceNextDecision(pid: ProjectId, kind: "replaced" | "decided" = "replaced") {
  const st = getDb().engine[pid];
  if (st) st.vars.raceNextDecision = kind;
  persist();
}
