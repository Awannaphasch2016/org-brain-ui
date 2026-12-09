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
  type ConversationEvent,
  type Message,
  type ProjectId,
  type Question,
  type Reference,
  type Review,
  type StageKey,
  type UatScenario,
  type VerificationResult,
} from "@/domain/types";
import { emit, getDb, nextId, nowIso, persist, type MockDb, type MockDocument, type MockMessage } from "./db";
import { createDesignModel, type DesignComponent, type DesignModel } from "./design-model";
import type { EngineState, HandlerName, Step } from "./engine-types";
import { DOCUMENTS, STAGE_DOCUMENTS } from "./scenario/documents";
import { QUESTIONS, REVIEWS } from "./scenario/script";
import { applicationFiles, cicdFiles } from "./scenario/code";
import { SAMPLE_PROJECT_ID, newEngineState } from "./seed";
import { L, LL, isL, mapL, sameText, tx, type Lang } from "./l10n";

const TICK_MS = 60;
/** Streaming speed of AI messages (characters per millisecond). */
const STREAM_CHARS_PER_MS = 0.27;
const STEP_GAP_MS = 380;
const ANSWER_GRACE_MS = 3500;
/** Simulated co-members respond 1–3 s after they become the blocker. */
const coMemberDelay = () => 1000 + Math.floor(Math.random() * 2000);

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

/** Required credential names not yet added in Project Settings → Credentials. */
function missingCredentials(db: MockDb, pid: ProjectId) {
  const present = new Set(Object.values(db.credentials).filter((c) => c.projectId === pid && c.hasValue).map((c) => c.name));
  return (db.credentialRequirements[pid] ?? []).filter((r) => !present.has(r.name));
}

/**
 * Credential placeholders, resolved from the actual credential state when a
 * document is drafted (names only, never values):
 * - {credentialList}: every required entry with its status;
 * - {credentialReadiness}: a Release Preparation table row;
 * - {credentialPrereqs}: a handoff-prerequisites section, empty when nothing is missing.
 */
function credentialText(db: MockDb, pid: ProjectId, lang: Lang) {
  const th = lang === "th";
  const required = db.credentialRequirements[pid] ?? [];
  const missing = new Set(missingCredentials(db, pid).map((r) => r.name));
  const list = required.length
    ? required
        .map((r) =>
          `- \`${r.name}\` — ${tx(r.purpose, lang)} — ${
            missing.has(r.name)
              ? th ? "**ยังไม่ได้เพิ่ม — เป็นเงื่อนไขก่อนนำขึ้นใช้งาน**" : "**not yet added — prerequisite before deployment**"
              : th ? "เพิ่มแล้ว" : "added"
          }`,
        )
        .join("\n")
    : th ? "- ไม่มีข้อมูลรับรองที่จำเป็น" : "- No credentials are required.";
  const names = [...missing].map((n) => `\`${n}\``).join(", ");
  const readiness = missing.size
    ? th
      ? `| ข้อมูลรับรองสำหรับการนำขึ้นใช้งาน | ยังไม่พร้อม — ต้องเพิ่ม ${names} ก่อนนำขึ้นใช้งาน (เลื่อนไปเป็นเงื่อนไขก่อนส่งมอบ) |`
      : `| Deployment credentials | Not ready — ${names} must be added before deployment (deferred as handoff prerequisites) |`
    : required.length
      ? th ? "| ข้อมูลรับรองสำหรับการนำขึ้นใช้งาน | พร้อม — เพิ่มครบทุกรายการแล้ว |" : "| Deployment credentials | Ready — all required entries added |"
      : "";
  const prereqs = missing.size
    ? th
      ? `## เงื่อนไขก่อนนำขึ้นใช้งาน: ข้อมูลรับรองที่ยังไม่ได้เพิ่ม\nเลื่อนไว้ในขั้นที่ 8 ต้องเพิ่มรายการต่อไปนี้ในระบบที่ผู้ว่าจ้างเป็นเจ้าของ (GitHub Actions secrets / AWS Secrets Manager) ก่อนสั่งเวิร์กโฟลว์ Release:\n${[...missing].map((n) => `- \`${n}\` — ${tx(required.find((r) => r.name === n)?.purpose, lang)}`).join("\n")}\n\n`
      : `## Prerequisite before deployment: credentials not yet added\nDeferred at Stage 8. Add these entries in client-owned systems (GitHub Actions secrets / AWS Secrets Manager) before triggering the Release workflow:\n${[...missing].map((n) => `- \`${n}\` — ${tx(required.find((r) => r.name === n)?.purpose, lang)}`).join("\n")}\n\n`
    : "";
  return { list, readiness, prereqs };
}

/**
 * The mock replays the Riverside Museum script for every project. Only the
 * sample project's inputs match it; any other project is told plainly that
 * the conversation is a scripted sample, not an analysis of its inputs.
 */
function inputsSummary(pid: ProjectId, lang: Lang) {
  if (pid === SAMPLE_PROJECT_ID) {
    return lang === "th"
      ? "เอกสารอธิบายเว็บไซต์พิพิธภัณฑ์สองภาษาพร้อม CMS สำหรับนิทรรศการและข้อมูลการเยี่ยมชม"
      : "They describe a bilingual museum website with a CMS for exhibitions and visiting information.";
  }
  return lang === "th"
    ? "\n\n**โหมดจำลอง: นี่คือบทสนทนาตัวอย่างตามสคริปต์** ระบบจำลองไม่ได้อ่านเนื้อหาข้อมูลนำเข้าของคุณ คำถาม เอกสาร และต้นแบบต่อจากนี้มาจากโครงการตัวอย่าง พิพิธภัณฑ์ริมน้ำ (เว็บไซต์พิพิธภัณฑ์พร้อม CMS) ไม่ได้อิงจากข้อมูลของคุณ ระบบจริงจะสรุปข้อมูลนำเข้าของคุณที่นี่"
    : "\n\n**Mock mode: this is a scripted sample conversation.** The mock does not read the content of your inputs. The questions, documents and prototype that follow come from the Riverside Museum sample project (a museum website with a CMS), not from your inputs. A real backend would summarize your inputs here.";
}

function fill(db: MockDb, pid: ProjectId, text: string) {
  const p = db.projects[pid];
  return mapL(text, (s, lang) => {
    let out = s
      .replaceAll("{project}", p.name)
      .replaceAll("{appRepo}", p.repositories.application.fullName)
      .replaceAll("{isoRepo}", p.repositories.isoDeliverables.fullName)
      .replaceAll("{inputsSummary}", inputsSummary(pid, lang));
    if (out.includes("{credential")) {
      const c = credentialText(db, pid, lang);
      out = out
        .replaceAll("{credentialList}", c.list)
        .replaceAll("{credentialReadiness}\n", c.readiness ? `${c.readiness}\n` : "")
        .replaceAll("{credentialPrereqs}", c.prereqs);
    }
    return out;
  });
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
  if (keys.includes("cicd.credentials")) syncCredentialQuestion(db, pid);
  return ids;
}

/**
 * The Stage 8 "Deployment credentials" question suggests "Credentials have
 * been added" only once every required entry exists. Until then it makes no
 * suggestion and names the missing entries. Re-run whenever credentials change.
 */
export function syncCredentialQuestion(db: MockDb, pid: ProjectId) {
  const spec = QUESTIONS["cicd.credentials"];
  const missing = missingCredentials(db, pid).map((r) => r.name);
  for (const q of Object.values(db.questions)) {
    if (q.projectId !== pid || q.status !== "open" || !sameText(q.title, spec.title)) continue;
    q.recommended = missing.length ? undefined : spec.recommended;
    q.explanation = missing.length
      ? L(
          `ยังไม่ได้เพิ่ม: ${missing.join(", ")} กรุณาเพิ่มในตั้งค่าโครงการ → ข้อมูลรับรอง หรือเลือกดำเนินการต่อโดยยังไม่มี`,
          `Not added yet: ${missing.join(", ")}. Add them in Project Settings → Credentials, or choose to proceed without them.`,
        )
      : L("มีรายการที่จำเป็นครบทุกรายการแล้ว", "Every required entry now exists.");
    q.updatedAt = nowIso();
    emitP({ type: "question.updated", projectId: pid, questionId: q.id });
  }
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

function postQuestions(db: MockDb, pid: ProjectId, st: EngineState, ids: string[], then?: HandlerName, groupTitle?: string) {
  if (groupTitle) ids.forEach((id) => (db.questions[id].groupTitle = groupTitle));
  postMessage(db, pid, st.stage, { kind: "question", questionIds: ids, content: groupTitle ?? "" });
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
  const issues = [...(spec.issues ?? [])];

  if (stage === "testing" && st.vars.perfDeviation) {
    const v = verification.find((x) => x.id === "v3");
    if (v) {
      v.outcome = "warning";
      v.detail = L("2.9 วินาทีบนหน้านิทรรศการ — ยอมรับเป็นความคลาดเคลื่อนที่ทราบแล้ว", "2.9 s on Exhibitions — accepted as a known deviation");
    }
    issues.push(L("หน้านิทรรศการยังไม่ผ่านเป้าหมายประสิทธิภาพ NFR-02 (ยอมรับความคลาดเคลื่อน)", "NFR-02 performance target not met on the Exhibitions page (accepted deviation)."));
  }
  let uatScenarios: UatScenario[] | undefined;
  if (stage === "uat") {
    uatScenarios = uatScenarioList(pid, String(st.vars.uat07 ?? "not_tested"));
    const evidence = uatScenarios.flatMap((s) => s.evidenceDocumentIds.map(docKeyOf));
    docs.push(...evidence);
    if (st.vars.uat07 !== "excluded") issues.push(L("UAT-07 ยังไม่ได้ทดสอบ (เว็บไซต์จำหน่ายตั๋วของบุคคลภายนอก)", "UAT-07 remains Not Tested (third-party ticketing site)."));
  }
  if (stage === "cicd") {
    verification.push(
      st.vars.credsDeferred
        ? { id: "v6", label: L("ข้อมูลรับรองที่จำเป็น", "Required credentials"), outcome: "warning", detail: L("เลื่อนออกไป — ระบุเป็นเงื่อนไขก่อนส่งมอบ", "Deferred — listed as handoff prerequisites") }
        : { id: "v6", label: L("ข้อมูลรับรองที่จำเป็น", "Required credentials"), outcome: "pass", detail: L("มีรายการครบตามชื่อ ไม่มีการอ่านค่าข้อมูลลับ", "All named entries exist; values not read") },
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
  // Co-reviewers act only after the signed-in reviewer approves (see applyDecision).
  st.simulatedDecisions = [];
  emitP({ type: "review.updated", projectId: pid, reviewId: review.id });
  emit({ type: "projects.changed" });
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
  // When the signed-in reviewer approves, the remaining (simulated) reviewers respond shortly after.
  const st = db.engine[review.projectId];
  if (st && review.status === "pending" && decision === "approved" && userId === db.currentUserId) {
    const waiting = review.eligibleReviewerIds.filter((u) => u !== userId && !review.decisions.some((d) => d.userId === u));
    st.simulatedDecisions = waiting.map((u, i) => ({ reviewId, userId: u, at: Date.now() + coMemberDelay() + i * 800 }));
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

/** Colour words (English and Thai) understood by the mock design agent. */
const COLORS: { en: string; th: string[]; hex: string; name: string }[] = [
  { en: "green", th: ["เขียว"], hex: "#15803d", name: L("สีเขียว", "green") },
  { en: "blue", th: ["น้ำเงิน"], hex: "#1d4ed8", name: L("สีน้ำเงิน", "blue") },
  { en: "navy", th: ["กรมท่า"], hex: "#1e3a8a", name: L("สีกรมท่า", "navy") },
  { en: "teal", th: ["เขียวหัวเป็ด", "ฟ้าอมเขียว"], hex: "#0f766e", name: L("สีเขียวหัวเป็ด", "teal") },
  { en: "red", th: ["แดง"], hex: "#b91c1c", name: L("สีแดง", "red") },
  { en: "orange", th: ["ส้ม"], hex: "#c2410c", name: L("สีส้ม", "orange") },
  { en: "purple", th: ["ม่วง"], hex: "#6d28d9", name: L("สีม่วง", "purple") },
  { en: "black", th: ["ดำ"], hex: "#111827", name: L("สีดำ", "black") },
  { en: "gold", th: ["ทอง"], hex: "#a16207", name: L("สีทอง", "gold") },
  { en: "pink", th: ["ชมพู"], hex: "#be185d", name: L("สีชมพู", "pink") },
  { en: "gray", th: ["เทา"], hex: "#4b5563", name: L("สีเทา", "gray") },
];

const has = (text: string, en: string[], th: string[]) =>
  en.some((w) => new RegExp(`\\b${w}\\b`).test(text)) || th.some((w) => text.includes(w));

/** Mock design agent: naive keyword interpretation (Thai or English) of a plain-language instruction. */
function applyInstruction(db: MockDb, pid: ProjectId, msg: Message): { text: string; summary: string } {
  const model = db.design[pid];
  const text = msg.content.toLowerCase();
  const targets = (msg.componentRefs ?? []).map((r) => findComponent(model, r.componentId)).filter(Boolean) as DesignComponent[];
  const quoted = msg.content.match(/["“”'‘’]([^"“”'‘’]{1,80})["“”'‘’]/)?.[1];
  const color = COLORS.find((c) => has(text, [c.en, ...(c.en === "gray" ? ["grey"] : [])], c.th));
  const changes: string[] = [];
  const pairs: { label: string; note: string }[] = [];

  const mark = (c: DesignComponent, note: string) => {
    c.revisedByHuman = true;
    c.revisedNote = note;
    pairs.push({ label: c.label, note });
    changes.push(LL((lang) => `${tx(c.label, lang)}: ${tx(note, lang)}`));
  };

  if (has(text, ["date"], ["วันที่"]) && (targets.some((t) => t.type === "filters") || targets.length === 0)) {
    const f = findComponent(model, "exhibitions-filters");
    if (f) {
      f.props.date = true;
      mark(f, L("เพิ่มตัวกรองช่วงวันที่", "added a date-range filter"));
    }
  } else if (targets.length && has(text, ["hide", "remove", "delete"], ["ซ่อน", "ลบ", "เอาออก"])) {
    targets.forEach((c) => {
      c.hidden = true;
      mark(c, L("ซ่อนแล้ว", "hidden"));
    });
  } else if (targets.length && quoted) {
    const c = targets[0];
    const wantsButton = has(text, ["button", "cta", "label", "call"], ["ปุ่ม"]) || c.type === "cta";
    const textual = (k: string) => typeof c.props[k] === "string" || isL(c.props[k]);
    const key = (wantsButton && textual("cta") ? "cta" : undefined) ??
      ["title", "text", "primary", "cta"].find(textual);
    if (key) {
      c.props[key] = quoted;
      mark(
        c,
        key === "cta"
          ? L(`เปลี่ยนข้อความปุ่มเป็น "${quoted}"`, `call-to-action label set to "${quoted}"`)
          : L(`เปลี่ยนข้อความเป็น "${quoted}"`, `${key} set to "${quoted}"`),
      );
    }
  } else if (color) {
    if (targets.length) {
      targets.forEach((c) => {
        c.props.accent = color.hex;
        mark(c, LL((lang) => (lang === "th" ? `เปลี่ยนสีหลักเป็น${tx(color.name, "th")}` : `accent colour changed to ${tx(color.name, "en")}`)));
      });
    } else {
      model.accent = color.hex;
      pairs.push({ label: L("ทั้งเว็บไซต์", "Whole site"), note: LL((lang) => (lang === "th" ? `เปลี่ยนสีหลักเป็น${tx(color.name, "th")}` : `accent colour changed to ${tx(color.name, "en")}`)) });
      changes.push(LL((lang) => (lang === "th" ? `เปลี่ยนสีหลักของเว็บไซต์เป็น${tx(color.name, "th")}` : `Site accent colour changed to ${tx(color.name, "en")}`)));
    }
  } else if (targets.length && has(text, ["bigger", "larger", "increase", "prominent"], ["ใหญ่", "ขยาย", "เด่น"])) {
    targets.forEach((c) => {
      c.props.size = "lg";
      mark(c, L("ทำให้เด่นขึ้น", "made more prominent"));
    });
  } else if (targets.length && has(text, ["smaller", "reduce", "compact", "decrease"], ["เล็ก", "ลดขนาด", "กระชับ"])) {
    targets.forEach((c) => {
      c.props.size = "sm";
      mark(c, L("ทำให้กระชับขึ้น", "made more compact"));
    });
  } else if (targets.length) {
    targets.forEach((c) => {
      c.props.emphasis = !c.props.emphasis;
      mark(c, L("ปรับการเน้นภาพ", "visual emphasis adjusted"));
    });
  } else if (quoted) {
    // Nothing attached: the home hero. Wording about a button/label changes its call to action, never the headline.
    const hero = findComponent(model, "home-hero");
    if (hero && has(text, ["button", "cta", "label", "call"], ["ปุ่ม"])) {
      hero.props.cta = quoted;
      mark(hero, L(`เปลี่ยนข้อความปุ่มเป็น "${quoted}"`, `call-to-action label set to "${quoted}"`));
    } else if (hero) {
      hero.props.title = quoted;
      mark(hero, L(`เปลี่ยนหัวข้อเป็น "${quoted}"`, `title set to "${quoted}"`));
    }
  }

  if (!changes.length) {
    return {
      summary: L("ยังไม่ได้เปลี่ยนแปลง — คำสั่งยังไม่ชัดเจน", "No change — the instruction was unclear"),
      text: L(
      'ยังไม่สามารถแปลงคำสั่งนี้เป็นการเปลี่ยนแปลงที่ชัดเจนได้ กรุณาเลือกคอมโพเนนต์ที่ต้องการ หรือใช้ถ้อยคำ เช่น เปลี่ยนเป็นสีเขียว ทำให้ใหญ่ขึ้น ซ่อน หรือเปลี่ยนข้อความปุ่มเป็น "จองตั๋ว"',
      'I could not map this instruction to a concrete change. Select the component you mean, or use wording such as: make it blue, make it larger, hide it, or set the label to "Book tickets".',
      ),
    };
  }
  // One-line summary for the collapsed conversation, e.g. "Prototype updated: accent colour changed to green (Hero banner, Featured exhibitions)".
  const summary = LL((lang) => {
    const byNote = new Map<string, string[]>();
    pairs.forEach((p) => byNote.set(tx(p.note, lang), [...(byNote.get(tx(p.note, lang)) ?? []), tx(p.label, lang)]));
    const parts = [...byNote].map(([note, labels]) => `${note} (${labels.join(", ")})`);
    return `${lang === "th" ? "ปรับต้นแบบแล้ว" : "Prototype updated"}: ${parts.join("; ")}`;
  });
  publishDesignBuild(db, pid);
  const reply = LL((lang) =>
    lang === "th"
      ? `ปรับต้นแบบแล้ว:\n${changes.map((c) => `- ${tx(c, "th")}`).join("\n")}\n\nตัวอย่างแสดงบิลด์การออกแบบ ${model.version} แล้ว`
      : `Updated the prototype:\n${changes.map((c) => `- ${tx(c, "en")}`).join("\n")}\n\nThe preview now shows design build ${model.version}.`,
  );
  return { text: reply, summary };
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
      const result = applyInstruction(db, pid, msg);
      say(db, pid, st, result.text, [{ kind: "preview", targetId: "home", label: L("ตัวอย่างการออกแบบ", "Design preview") }], result.summary);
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

/** FR-05 call-to-action label in both languages. */
const BOOK_TICKETS = L("จองตั๋ว", "Book tickets");

function computeDiscrepancies(db: MockDb, pid: ProjectId): (Discrepancy & { question: Partial<Question> })[] {
  const model = db.design[pid];
  const out: (Discrepancy & { question: Partial<Question> })[] = [];
  const reqDoc = docId(pid, "requirements-spec");
  const designDoc = docId(pid, "software-design");
  const OPTION_PROTO = { id: "prototype", label: L("ปรับต้นแบบให้ตรงกับข้อกำหนด", "Update the prototype to match the specification") };
  const OPTION_SPEC = { id: "spec", label: L("ปรับข้อกำหนดให้ตรงกับต้นแบบ", "Update the specification to match the prototype") };
  const OPTION_EDIT = { id: "edit", label: L("กลับไปแก้ไขการออกแบบ", "Return to design editing") };

  const filters = findComponent(model, "exhibitions-filters");
  if (filters && !filters.props.date) {
    out.push({
      kind: "filters", componentId: filters.id, screenId: "exhibitions",
      question: {
        title: L("ตัวกรองนิทรรศการ", "Exhibition filters"),
        prompt: L(
          "ต้นแบบกรองนิทรรศการได้ตามสถานะเท่านั้น แต่ FR-02 กำหนดให้กรองได้ทั้งตามสถานะและช่วงวันที่",
          "The prototype filters exhibitions by status only. FR-02 requires filtering by status and date range.",
        ),
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: filters.revisedByHuman ? "spec" : "prototype" },
        comparison: {
          prototype: {
            screenId: "exhibitions", componentId: filters.id, label: filters.label,
            excerpt: LL((lang) => `${lang === "th" ? "ตัวกรอง" : "Filters"}: ${(filters.props.options as unknown as string[]).map((o) => tx(o, lang)).join(", ")}`),
          },
          specification: {
            documentId: reqDoc,
            section: L("FR-02 รายการนิทรรศการ", "FR-02 Exhibition listing"),
            excerpt: L(
              "ผู้เยี่ยมชมสามารถเรียกดูนิทรรศการและกรองตามสถานะ (กำลังจัดแสดง กำลังจะมาถึง ที่ผ่านมา) และตามช่วงวันที่",
              "Visitors can browse exhibitions and filter them by status (current, upcoming, past) and by date range.",
            ),
          },
        },
      },
    });
  }
  const hero = findComponent(model, "home-hero");
  if (hero && !sameText(hero.props.cta, BOOK_TICKETS) && !hero.hidden) {
    const cta = hero.props.cta as unknown as string;
    out.push({
      kind: hero.revisedByHuman ? "human" : "cta", componentId: hero.id, screenId: "home",
      question: {
        title: L("ข้อความปุ่มบนแบนเนอร์หลัก", "Hero call-to-action label"),
        prompt: LL((lang) =>
          lang === "th"
            ? `ปุ่มบนแบนเนอร์หลักแสดงข้อความ "${tx(cta, "th")}" แต่ FR-05 กำหนดให้ใช้ข้อความ "จองตั๋ว" ที่ลิงก์ไปยังผู้ให้บริการเดิม${hero.revisedByHuman ? " ข้อความนี้มาจากคำสั่งออกแบบของคุณ" : ""}`
            : `The hero button reads "${tx(cta, "en")}". FR-05 specifies the label "Book tickets" linking to the existing provider.${hero.revisedByHuman ? " This label came from your design instruction." : ""}`,
        ),
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: hero.revisedByHuman ? "spec" : "prototype" },
        comparison: {
          prototype: { screenId: "home", componentId: hero.id, label: hero.label, excerpt: LL((lang) => `${lang === "th" ? "ปุ่ม" : "Button"}: "${tx(cta, lang)}"`) },
          specification: {
            documentId: reqDoc,
            section: L("FR-05 ลิงก์จองตั๋ว", "FR-05 Ticket booking link"),
            excerpt: L('ปุ่มเรียกให้ดำเนินการใช้ข้อความ "จองตั๋ว" และเปิดเว็บไซต์ของผู้ให้บริการ', 'Calls to action use the label "Book tickets" and open the provider\'s site.'),
          },
        },
      },
    });
  }
  const footer = findComponent(model, "home-footer");
  if (footer && !footer.props.accessibilityLink) {
    out.push({
      kind: "footer", componentId: footer.id, screenId: "home",
      question: {
        title: L("ลิงก์คำแถลงการเข้าถึง", "Accessibility statement link"),
        prompt: L(
          "ส่วนท้ายของหน้าไม่มีลิงก์ไปยังคำแถลงการเข้าถึง NFR-01 กำหนดให้มีในทุกหน้า",
          "The footer has no link to an accessibility statement. NFR-01 requires one on every page.",
        ),
        options: [OPTION_PROTO, OPTION_SPEC, OPTION_EDIT],
        recommended: { type: "single_choice", optionId: "prototype" },
        comparison: {
          prototype: { screenId: "home", componentId: footer.id, label: footer.label, excerpt: footer.props.text as unknown as string },
          specification: {
            documentId: reqDoc,
            section: L("NFR-01 การเข้าถึง", "NFR-01 Accessibility"),
            excerpt: L("ทุกหน้ามีลิงก์ไปยังคำแถลงการเข้าถึงที่ส่วนท้าย", "Every page links to an accessibility statement from the footer."),
          },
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
          title: LL((lang) => `${tx(c.label, lang)} (${tx(screen.name, lang)})`),
          prompt: LL((lang) =>
            lang === "th"
              ? `คำสั่งของคุณเปลี่ยนคอมโพเนนต์นี้ (${tx(c.revisedNote, "th")}) แต่เอกสารการออกแบบซอฟต์แวร์ยังอธิบาย${tx(c.label, "th")}แบบเดิม`
              : `Your instruction changed this component (${tx(c.revisedNote, "en")}). The Software Design still describes the original ${tx(c.label, "en").toLowerCase()}.`,
          ),
          options: [
            OPTION_SPEC,
            { id: "prototype", label: L("ย้อนต้นแบบกลับตามข้อกำหนด", "Revert the prototype to the specification") },
            OPTION_EDIT,
          ],
          recommended: { type: "single_choice", optionId: "spec" },
          comparison: {
            prototype: { screenId: screen.id, componentId: c.id, label: c.label, excerpt: c.revisedNote ?? L("มีการเปลี่ยนแปลง", "Changed") },
            specification: {
              documentId: designDoc,
              section: L("2. หน้าจอ", "2. Screens"),
              excerpt: LL((lang) => (lang === "th" ? `${tx(screen.name, "th")}: ${tx(c.label, "th")}ตามที่สร้างไว้เดิม` : `${tx(screen.name, "en")}: ${tx(c.label, "en")} as originally generated.`)),
            },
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
  "intake.afterQuestions": (db, _pid, _st, { questionIds }) => {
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

  "design.generate": (db, pid) => {
    db.design[pid] = createDesignModel();
    db.design[pid].version = 0;
    publishDesignBuild(db, pid);
    return [{ t: "say", kind: "status", text: L("สร้างต้นแบบการออกแบบแล้ว — 4 หน้าจอ", "Design prototype generated — 4 screens") }];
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
        { t: "say", text: L("กำลังตรวจสอบต้นแบบเทียบกับข้อกำหนดความต้องการและการออกแบบซอฟต์แวร์…", "Checking the prototype against the Requirements Specification and the Software Design…") },
        { t: "pause", ms: 1400 },
        { t: "call", handler: "design.consistencyCheck" },
      ];
    }
    return [
      { t: "say", text: L("รับทราบ แก้ไขการออกแบบต่อได้เลย ผมจะถามอีกครั้ง", "Understood. Continue editing; I will ask again.") },
      { t: "call", handler: "design.enterEditing" },
    ];
  },

  "design.consistencyCheck": (db, pid, st) => {
    const found = computeDiscrepancies(db, pid);
    if (!found.length) {
      return [
        { t: "say", text: L("ไม่พบความไม่สอดคล้องระหว่างต้นแบบกับข้อกำหนด", "No discrepancies found between the prototype and the specifications.") },
        { t: "review", key: "design" },
      ];
    }
    st.vars.discrepancies = JSON.stringify(found.map(({ question: _q, ...d }) => d));
    const ids = found.map((f) => {
      const id = nextId("q");
      const specDoc = f.question.comparison!.specification.documentId;
      db.questions[id] = {
        id,
        projectId: pid,
        stage: st.stage,
        groupId: "",
        type: "single_choice",
        title: "",
        prompt: "",
        references: [{ kind: "document", targetId: specDoc, label: docTitle(docKeyOf(specDoc)) }],
        allowAttachments: false,
        assigneeIds: answerers(db, pid),
        status: "open",
        createdAt: nowIso(),
        updatedAt: nowIso(),
        ...f.question,
      } as Question;
      return id;
    });
    const groupId = nextId("grp");
    ids.forEach((id) => (db.questions[id].groupId = groupId));
    const n = ids.length;
    return [
      {
        t: "say",
        text: L(
          `พบความไม่สอดคล้อง ${n} รายการระหว่างต้นแบบกับข้อกำหนด แต่ละรายการแสดงส่วนของต้นแบบเทียบกับข้อกำหนดที่เกี่ยวข้อง ผมจะไม่เปลี่ยนการตัดสินใจด้านการออกแบบของคุณโดยไม่ถามก่อน`,
          `I found ${n} discrepanc${n === 1 ? "y" : "ies"} between the prototype and the specifications. Each comparison shows the affected prototype area next to the relevant specification. I will not override your design decisions without asking.`,
        ),
      },
      { t: "call", handler: "design.applyResolutions", arg: JSON.stringify(ids) },
    ];
  },

  "design.applyResolutions": (db, pid, st, { questionIds }) => {
    // First invocation (arg carries ids): post the grouped questions and wait.
    if (!questionIds.length) {
      const ids = JSON.parse(String(st.vars.currentArg ?? "[]")) as string[];
      const n = ids.length;
      postQuestions(db, pid, st, ids, "design.applyResolutions", L(`ตรวจสอบความสอดคล้องของการออกแบบ — ${n} รายการ`, `Design consistency check — ${n} item${n === 1 ? "" : "s"}`));
      return;
    }
    const list = JSON.parse(String(st.vars.discrepancies ?? "[]")) as Discrepancy[];
    const model = db.design[pid];
    const original = createDesignModel();
    let returnToEditing = false;
    let prototypeChanged = false;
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
        else if (d.kind === "cta") c.props.cta = BOOK_TICKETS;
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
        prototypeChanged = true;
        applied.push(LL((lang) => `${lang === "th" ? "ปรับต้นแบบแล้ว" : "Prototype updated"}: ${tx(c.label, lang)}`));
      } else if (a.optionId === "spec") {
        const title = db.questions[qid].title;
        specNotes.push(
          LL((lang) =>
            `- ${tx(c.label, lang)}: ${c.revisedNote ? tx(c.revisedNote, lang) : lang === "th" ? `คงพฤติกรรมของต้นแบบไว้ (${tx(title, "th")})` : `prototype behaviour retained (${tx(title, "en")})`}`,
          ),
        );
        applied.push(LL((lang) => `${lang === "th" ? "ปรับข้อกำหนดแล้ว" : "Specification updated"}: ${tx(c.label, lang)}`));
      }
    });
    if (prototypeChanged) publishDesignBuild(db, pid);
    if (specNotes.length) {
      reviseDocument(
        db, pid, "software-design",
        LL((lang) => `## ${lang === "th" ? "การตัดสินใจด้านการออกแบบที่ผู้มีส่วนได้ส่วนเสียยืนยันแล้ว" : "Design decisions confirmed by stakeholders"}\n${specNotes.map((n) => tx(n, lang)).join("\n")}`),
      );
    }
    const steps: Step[] = [];
    if (applied.length) steps.push({ t: "say", text: LL((lang) => applied.map((x) => `- ${tx(x, lang)}`).join("\n")) });
    if (returnToEditing) {
      steps.push(
        { t: "say", text: L("กลับไปแก้ไขการออกแบบตามที่ขอ แจ้งผมเมื่อต้องการตรวจสอบความสอดคล้องอีกครั้ง", "Returning to design editing as requested. Tell me when you want another consistency check.") },
        { t: "call", handler: "design.enterEditing" },
      );
    } else {
      steps.push({ t: "say", kind: "status", text: L("ผ่านการตรวจสอบความสอดคล้องของการออกแบบ", "Design consistency check passed") }, { t: "review", key: "design" });
    }
    return steps;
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

  "impl.firstBuild": (db, pid) => {
    db.previews[pid].application = { buildId: "build-1", verifiedAt: nowIso(), model: structuredClone(db.design[pid] ?? createDesignModel()) };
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

  "impl.secondBuild": (db, pid) => {
    db.previews[pid].application = { buildId: "build-2", verifiedAt: nowIso(), model: structuredClone(db.design[pid] ?? createDesignModel()) };
    db.previews[pid].applicationBuilding = false;
    emitP({ type: "preview.updated", projectId: pid });
    return [{ t: "say", kind: "status", text: L("บิลด์ 2 ผ่านการตรวจสอบ — อัปเดตตัวอย่างแล้ว", "Build 2 verified — preview updated") }];
  },

  "code.cicd": (db, pid) => {
    const files = cicdFiles(db.projects[pid].repositories.application.name);
    files.forEach((f) => (db.code[pid][f.path] = f));
    db.credentialRequirements[pid] = [
      { name: "AWS_DEPLOY_ROLE_ARN", purpose: L("บทบาท OIDC ของ GitHub Actions สำหรับเวิร์กโฟลว์ Release", "GitHub Actions OIDC role used by the Release workflow") },
      { name: "CMS_DATABASE_URL", purpose: L("การเชื่อมต่อฐานข้อมูลจริงของ CMS", "Production database connection for the CMS") },
      { name: "CMS_SESSION_SECRET", purpose: L("ข้อมูลลับสำหรับลงนามเซสชันของ CMS", "Session signing secret for the CMS") },
    ];
    emitP({ type: "code.updated", projectId: pid });
    emitP({ type: "credentials.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L(`สร้างการกำหนดค่า CI/CD และ Terraform แล้ว — ${files.length} ไฟล์`, `CI/CD and Terraform configuration generated — ${files.length} files`),
        refs: [{ kind: "code", targetId: ".github/workflows/ci.yml", label: "ci.yml" }],
      },
    ];
  },

  "testing.afterPerformance": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "single_choice" && a.optionId === "accept") {
      st.vars.perfDeviation = true;
      return [
        {
          t: "say",
          text: L(
            "บันทึกเป็นความคลาดเคลื่อนที่ทราบแล้วในรายงานผลการทดสอบ และจะแสดงเป็นประเด็นที่ยังไม่ได้แก้ไขในการตรวจทาน",
            "Recorded as a known deviation in the Test Report. It will appear as an unresolved issue in the review.",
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

  "cicd.afterCredentials": (db, pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    const missing = missingCredentials(db, pid).map((r) => r.name);
    const finish: Step[] = [
      { t: "docs", keys: ["software-configuration", "infra-guide", "dev-setup", "release-prep"] },
      {
        t: "say",
        text: L(
          "การตรวจสอบ CI ในสภาพแวดล้อมของโรงงานผ่านแล้ว Terraform ผ่านการตรวจสอบแต่ยังไม่ได้ apply — การจัดเตรียมโครงสร้างพื้นฐานและการนำขึ้นใช้งานจริงจะทำหลังการส่งมอบโดยทีมของคุณ",
          "CI verification in the factory environment passed. Terraform was validated but not applied — provisioning and production deployment happen after handoff under your team's ownership.",
        ),
      },
      { t: "review", key: "cicd" },
    ];
    if (a?.type === "single_choice" && a.optionId === "later") {
      st.vars.credsDeferred = true;
      const list = missing.join(", ");
      return [
        {
          t: "say",
          text: L(
            `ดำเนินการต่อ ${list || "ไม่มีข้อมูลรับรองที่ขาด"} จะถูกระบุเป็นเงื่อนไขก่อนส่งมอบ`,
            `Proceeding. ${list || "No credentials"} will be listed as handoff prerequisites.`,
          ),
        },
        ...finish,
      ];
    }
    if (missing.length) {
      const list = missing.join(", ");
      return [
        {
          t: "say",
          text: L(
            `ยังไม่พบรายการตามชื่อต่อไปนี้: **${list}** กรุณาเพิ่มในตั้งค่าโครงการ → ข้อมูลรับรอง แล้วยืนยันอีกครั้ง`,
            `I still cannot find these named entries: **${list}**. Add them in Project Settings → Credentials and confirm again.`,
          ),
          refs: [{ kind: "external", targetId: "settings:credentials", label: L("ตั้งค่าโครงการ → ข้อมูลรับรอง", "Project Settings → Credentials") }],
        },
        { t: "ask", questions: ["cicd.credentials"], then: "cicd.afterCredentials" },
      ];
    }
    Object.values(db.credentials).filter((c) => c.projectId === pid).forEach((c) => {
      c.targets = c.targets.map((t) => ({ ...t, status: "configured" }));
    });
    emitP({ type: "credentials.updated", projectId: pid });
    return [
      {
        t: "say",
        kind: "status",
        text: L("มีข้อมูลรับรองที่จำเป็นครบแล้ว — อัปเดตปลายทางการกำหนดค่าแล้ว (จำลอง)", "All required credential entries exist — configuration targets updated (simulated)"),
      },
      ...finish,
    ];
  },

  "rejection.afterClarification": (db, _pid, st, { questionIds }) => {
    const a = answerOf(db, questionIds[0]);
    if (a?.type === "free_text") st.vars.clarification = [String(st.vars.clarification ?? ""), tx(a.text, "en")].filter(Boolean).join(" ");
    return [{ t: "call", handler: "rejection.plan" }];
  },

  "rejection.plan": (db, pid, st) => {
    const docs = STAGE_DOCUMENTS[st.stage].filter((k) => db.documents[docId(pid, k)]).map(docTitle);
    const intent = [st.vars.rejectReason, st.vars.clarification].filter(Boolean).join(" — ");
    const design = st.stage === "design";
    return [
      {
        t: "say",
        text: LL((lang) =>
          lang === "th"
            ? `**การแก้ไขที่ต้องการ:** ${intent}\n\n**แผนการแก้ไข**\n1. ปรับปรุง${docs.map((d) => tx(d, "th")).join(", ") || "ผลงานที่เกี่ยวข้อง"}${design ? " และต้นแบบ" : ""}\n2. ตรวจสอบขั้นนี้ซ้ำ\n3. ส่งตรวจทานอีกครั้งพร้อมไฮไลต์การเปลี่ยนแปลง`
            : `**Intended correction:** ${intent}\n\n**Correction plan**\n1. Revise ${docs.map((d) => tx(d, "en")).join(", ") || "the affected deliverables"}${design ? " and the prototype" : ""}.\n2. Re-run this stage's verification.\n3. Resubmit for review with the changes highlighted.`,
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
    const intent = [st.vars.rejectReason, st.vars.clarification].filter(Boolean).join(" — ");
    keys.forEach((k) => {
      reviseDocument(
        db, pid, k,
        L(
          `## การแก้ไขสำหรับการตรวจทานรอบที่ ${round}\n- บันทึกความเห็นของผู้ตรวจทาน: ${intent}\n- โหมดจำลอง: เนื้อหาด้านบนไม่ได้ถูกเขียนใหม่ตามความเห็นนี้ กรุณาตรวจสอบก่อนอนุมัติ`,
          `## Revision for review round ${round}\n- Reviewer feedback recorded: ${intent}\n- Mock mode: the content above was not rewritten to apply this feedback. Check it before approving.`,
        ),
        round,
      );
      db.documents[docId(pid, k)].lockedByAi = true;
      db.documents[docId(pid, k)].processing = "not_ready";
    });
    if (st.stage === "design" && db.design[pid]) publishDesignBuild(db, pid);
    st.vars.pendingChanges = [
      // Mock mode cannot rewrite content, so the round must not claim the correction was made.
      L(
        `เพิ่มบันทึกการแก้ไขแล้ว (โหมดจำลองไม่ได้แก้เนื้อหาเอกสาร — กรุณาตรวจสอบก่อนอนุมัติ): ${intent}`,
        `Revision note added (mock mode does not rewrite the document content — check it before approving): ${intent}`,
      ),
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

  /** Names the credentials deferred at Stage 8, which the Handoff Record lists as prerequisites. */
  "handoff.prerequisites": (db, pid) => {
    const missing = missingCredentials(db, pid).map((r) => r.name);
    if (!missing.length) return [];
    const list = missing.join(", ");
    return [
      {
        t: "say",
        text: L(
          `ข้อมูลรับรองที่เลื่อนไว้ในขั้นที่ 8 (**${list}**) ระบุไว้ในบันทึกการส่งมอบหัวข้อ "เงื่อนไขก่อนนำขึ้นใช้งาน" และในการกำหนดค่าซอฟต์แวร์ → ข้อมูลรับรอง ทีมของคุณต้องเพิ่มรายการเหล่านี้ก่อนสั่งเวิร์กโฟลว์ Release`,
          `The credentials deferred at Stage 8 (**${list}**) are listed in the Handoff Record under "Prerequisite before deployment" and in Software Configuration → Credentials. Your team must add them before triggering the Release workflow.`,
        ),
        refs: [docRef(pid, "handoff-record"), docRef(pid, "software-configuration")].filter((r) => db.documents[r.targetId]),
      },
    ];
  },

  "handoff.finalize": (db, pid, st) => {
    const project = db.projects[pid];
    project.status = "finalizing";
    db.handoff[pid].state = "finalizing";
    const msg = postMessage(db, pid, st.stage, { kind: "finalization", finalization: "finalizing", content: L("กำลังส่งมอบขั้นสุดท้าย", "Finalizing Handoff") });
    st.vars.finalizationMessageId = msg.id;
    emitP({ type: "handoff.updated", projectId: pid });
    touchProject(db, pid);
    return [{ t: "pause", ms: 2500 }, { t: "call", handler: "handoff.publish" }, { t: "pause", ms: 2500 }, { t: "call", handler: "handoff.verify" }];
  },

  "handoff.publish": (db, pid) => {
    const h = db.handoff[pid];
    h.commitSha = Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    h.publishedAt = nowIso();
    h.publishedDocumentIds = Object.values(db.documents).filter((d) => d.projectId === pid).map((d) => d.id);
    h.approvalCount = Object.values(db.reviews).filter((r) => r.projectId === pid && r.status === "approved").length;
    h.guides = [
      { kind: "setup", documentId: docId(pid, "dev-setup") },
      { kind: "infrastructure", documentId: docId(pid, "infra-guide") },
      { kind: "release", documentId: docId(pid, "release-prep") },
    ];
    emitP({ type: "handoff.updated", projectId: pid });
  },

  "handoff.verify": (db, pid, st) => {
    const h = db.handoff[pid];
    const project = db.projects[pid];
    const msg = db.messages[String(st.vars.finalizationMessageId)];
    const ciLabel = L("เวิร์กโฟลว์ CI บนรีโพสิทอรีแอปพลิเคชันที่เผยแพร่", "CI workflow on published application repository");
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
    const stage = project.stages[8];
    stage.status = "completed";
    stage.completedAt = nowIso();
    project.status = "completed";
    st.halted = true;
    if (msg) {
      msg.finalization = "completed";
      emitP({ type: "message.updated", projectId: pid, messageId: msg.id });
    }
    status(
      db, pid, st.stage,
      L(
        "โหมดจำลอง: การเผยแพร่และการตรวจสอบ CI เป็นการจำลอง ไม่มีการเปลี่ยนแปลงรีโพสิทอรี GitHub ใด ๆ",
        "Mock mode: publication and CI verification were simulated. No GitHub repositories were modified.",
      ),
    );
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
      const who = db.users.find((u) => u.id === d?.userId)?.name;
      const reason = d?.reason ?? "";
      st.vars.rejectReason = reason;
      st.vars.clarification = "";
      // The reviewer's reason is used directly; the AI restates it and proposes a correction plan.
      st.queue.unshift(
        {
          t: "say",
          text: L(`${who ?? "ผู้ตรวจทาน"} ขอให้แก้ไข: “${reason}”`, `${who ?? "A reviewer"} requested changes: “${reason}”.`),
        },
        { t: "call", handler: "rejection.plan" },
      );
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
  const instructionsBusy = w.type === "design_editing" && hasPendingInstructions(db, pid);
  if (!allAnswered || !attachmentsReady || instructionsBusy) {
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
  const next = st.wait?.type === "review" ? "in_review" : st.wait ? "waiting_for_human" : "running";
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
  execute(db, pid, st, step, now);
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

/** Development helper: make the next handoff CI verification fail. */
export function failNextFinalization(pid: ProjectId) {
  const st = getDb().engine[pid];
  if (st) st.vars.forceFinalizationFailure = true;
  persist();
}
