/**
 * MOCK ONLY — stateful browser-side implementations of every service
 * contract. Each operation performs the state transition a real backend would
 * perform, then emits events on the same subscription channels the UI uses.
 * Operations that would affect external systems (GitHub, secret stores,
 * notifications) are SIMULATED and say so in user-facing text.
 */
import { mockCostReport } from "./costs";
import { mockReport } from "./report";
import { mockPlatformAgents } from "./platform-agents";
import { judgeMockGoal, mockGoals } from "./goals";
import { mockDecisions } from "./decisions";
import { mockPlaygroundCatalog, mockPlaygroundRuns, mockPlaygroundStart } from "./playground";
import { mockSpend } from "./spend";
import { mockCreateKey, mockListKeys, mockRevokeKey, mockRollKey } from "./account-keys";
import {
  STAGE_KEYS,
  type AgentRun,
  type AttentionItem,
  type AnswerValue,
  type WaitingItem,
  type Capability,
  type CodeTreeNode,
  type ConnectionState,
  type ConversationEvent,
  DELEGATE_ACTIONS,
  GATE_DECISION_ACTIONS,
  NEW_PROJECT_ACTIONS,
  type DelegableOption,
  type DelegateAgent,
  type DelegateGrant,
  type DelegationPause,
  type PersonOnlySteps,
  type DeliverableFolder,
  type DocumentContent,
  type DocumentSummary,
  type InputNode,
  type Message,
  type OrganizationCapability,
  type OrganizationMember,
  type User,
  type PreviewInfo,
  type Project,
  type ProjectId,
  type ProjectSummary,
  type Question,
  type SetupConnections,
  type Review,
  type StageKey,
  type StageView,
  type UploadInputFile,
  type WorkspaceTab,
} from "@/domain/types";
import type { DecisionOptions, Locale, WeWebPlusServices } from "../contracts";
import { ServiceError } from "../errors";
import { clone, emit, flush, getDb, nextId, nowIso, persist, subscribeDb, type MockDb, type MockInputNode, type MockMessage, type MockQuestion, type MockReview, type MockRun } from "./db";
import { MAX_AUTO_FIXES, applyDecision, approvalSetComplete, refreshWaitingCards, stageApprovers, cardWaiting, checkRun, currentRun, decideElsewhere, haltProject, rejectProject, replaceCard, replyToAgent, retryRun } from "./engine";
import { L, currentLang, localizeDeep, tx } from "./l10n";
import { instantiateProject } from "./seed";
import { TOR_MAX_BYTES, canApproveStep, freeName } from "@/domain/setup";
import { replyFileProblem } from "@/lib/reply-files";

/** Simulated network latency. Bilingual mock text is resolved to the selected UI language here. */
const latency = <T>(value: T, ms = 60): Promise<T> =>
  new Promise((r) => setTimeout(() => r(localizeDeep(clone(value), currentLang())), ms));

let connectionState: ConnectionState = "online";
const connectionListeners = new Set<(s: ConnectionState) => void>();

/** Dev helper: simulate a persistent backend outage for `ms` milliseconds. */
export function simulateOutage(ms: number) {
  connectionState = "unavailable";
  connectionListeners.forEach((l) => l(connectionState));
  setTimeout(() => {
    connectionState = "online";
    connectionListeners.forEach((l) => l(connectionState));
  }, ms);
}

function guardOnline() {
  if (connectionState === "unavailable") throw new ServiceError("unavailable", "Backend unavailable");
}

function me(db: MockDb) {
  return db.currentUserId;
}

function project(db: MockDb, pid: ProjectId): Project {
  guardOnline();
  const p = db.projects[pid];
  if (!p) throw new ServiceError("not_found", "Project not found");
  if (!p.members.some((m) => m.userId === me(db))) throw new ServiceError("permission", "You are not a member of this project");
  return p;
}

function orgAdminDb(orgId: string): MockDb {
  guardOnline();
  const db = getDb();
  if (orgId !== db.organization.id) throw new ServiceError("not_found", "Organization not found");
  if (!orgCapabilities(db).includes("org.manage")) throw new ServiceError("permission", "Only an organization admin can manage members");
  return db;
}

/** MOCK: everyone but Mali has signed in to the web. */
function orgMember(db: MockDb, u: User): OrganizationMember {
  return { userId: u.id, name: u.name, email: u.email, jobRole: u.jobRole, admin: (db.orgAdmins ?? ["u_nida"]).includes(u.id), webConnected: u.id !== "u_mali" };
}

function orgCapabilities(db: MockDb): OrganizationCapability[] {
  const caps: OrganizationCapability[] = [];
  if (!db.projectCreators || db.projectCreators.includes(me(db))) caps.push("project.create");
  if ((db.orgAdmins ?? ["u_nida"]).includes(me(db))) caps.push("org.manage");
  // The mock's admin stands in for the platform owner (#142).
  if ((db.orgAdmins ?? ["u_nida"]).includes(me(db))) caps.push("spend.view");
  if ((db.orgAdmins ?? ["u_nida"]).includes(me(db))) caps.push("report.read");
  return caps;
}

type ConnectionKind = "slack" | "github" | "knowledge";

/** Setup's connection check, as Org Brain's setup reports it (SU-01/02): Slack, GitHub and Knowledge are required. */
function setupConnections(db: MockDb): SetupConnections {
  const state = db.setupConnections ?? {};
  const line = (kind: ConnectionKind, label: string, ok: [string, string], bad: [string, string], advice: [string, string]) => {
    const good = state[kind] !== false;
    return { label, ok: good, detail: good ? L(...ok) : L(...bad), ...(good ? {} : { advice: L(...advice) }) };
  };
  const connections = [
    line("slack", "Slack", ["เชื่อมต่อกับเวิร์กสเปซแล้ว", "Connected to the workspace."], ["Org Brain เข้าถึงเวิร์กสเปซไม่ได้", "Org Brain can't reach the workspace."], ["ติดตั้ง Org Brain ใน Slack แล้วตรวจสอบอีกครั้ง", "Install Org Brain in Slack, then check again."]),
    line("github", "GitHub", ["GitHub App ของ Org Brain สร้างรีโพสิทอรีได้", "Org Brain's GitHub App can make repositories."], ["GitHub App ของ Org Brain ยังไม่ได้ติดตั้ง", "Org Brain's GitHub App isn't installed."], ["ติดตั้ง GitHub App ของ Org Brain ในบัญชี GitHub ขององค์กร", "Install Org Brain's GitHub App on the organization's GitHub account."]),
    line("knowledge", "Knowledge", ["อ่านความรู้ขององค์กรได้", "The company knowledge can be read."], ["อ่านความรู้ขององค์กรไม่ได้", "The company knowledge can't be read."], ["ขอให้ผู้ดูแลเชื่อมต่อรีโพสิทอรีความรู้ขององค์กร", "Ask an admin to connect the company knowledge repository."]),
  ];
  return { connections, blocked: connections.filter((c) => !c.ok).map((c) => c.label) };
}

/** Setup's connection check (SU-01/02, mock test helper): marks Slack, GitHub or Knowledge as connected or failed. */
export function setSetupConnection(kind: ConnectionKind, connected: boolean) {
  const db = getDb();
  db.setupConnections = { ...db.setupConnections, [kind]: connected };
  flush();
}

/** The next setup Create fails once, with nothing made (SU-12; mock test helper). */
export function failNextCreate() {
  const db = getDb();
  db.failNextCreate = true;
  flush();
}

/** Turns the current user's `project.create` on or off (mock test helper, D7). Reload the page to see it. */
export function setProjectCreate(allowed: boolean) {
  const db = getDb();
  const list = db.projectCreators ?? db.users.map((u) => u.id);
  db.projectCreators = allowed ? Array.from(new Set([...list, me(db)])) : list.filter((id) => id !== me(db));
  flush();
}

function requireOrgAdmin(db: MockDb, orgId: string) {
  guardOnline();
  if (orgId !== db.organization.id) throw new ServiceError("not_found", "Organization not found");
  if (!orgCapabilities(db).includes("org.manage")) throw new ServiceError("permission", "Only organization admins can do this");
}

// ---------------------------------------------------------------------------
// Delegate agents (#129): the same rules as Org Brain. Every member manages their
// own; an admin also sees every member's and may disable them or take grants back.
// ---------------------------------------------------------------------------

const newDelegateKey = () =>
  `obd_${Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

/** The stored delegate agents; the first read seeds one belonging to another member, for the admin view. */
function delegates(db: MockDb): DelegateAgent[] {
  if (!db.delegates) {
    const other = db.users.find((u) => u.id !== me(db));
    const firstProject = Object.values(db.projects)[0];
    const day = 86_400_000;
    db.delegates = other
      ? [
          {
            id: "dag_seed",
            name: "Review helper",
            owner: { id: other.id, name: other.name },
            disabled: false,
            createdAt: new Date(Date.now() - 3 * day).toISOString(),
            grants: firstProject
              ? [
                  {
                    id: "dgr_seed",
                    project: { id: firstProject.id, name: firstProject.name },
                    newProjects: false,
                    steps: ["srs", "arc"],
                    actions: ["approve", "revise"],
                    expiresAt: new Date(Date.now() + 14 * day).toISOString(),
                    createdAt: new Date(Date.now() - 3 * day).toISOString(),
                    revokedAt: null,
                    excludedPersonOnly: [],
                  },
                ]
              : [],
            decisions: [],
          },
        ]
      : [];
  }
  return db.delegates;
}

function delegate(db: MockDb, agentId: string): DelegateAgent {
  const agent = delegates(db).find((a) => a.id === agentId);
  const admin = orgCapabilities(db).includes("org.manage");
  if (!agent || (!admin && agent.owner?.id !== me(db))) throw new ServiceError("not_found", "Delegate agent not found");
  return agent;
}

/** Owner, 19 Dec 2026: the stop switch as Org Brain answers it. */
function pauseView(db: MockDb): DelegationPause {
  const state = db.delegationPause ?? { paused: false, by: null, at: null };
  return {
    organization: { id: db.organization.id, name: db.organization.name },
    state: state.paused ? "paused" : "active",
    by: state.by,
    at: state.at,
    mayChange: orgCapabilities(db).includes("org.manage"),
  };
}

const personOnlyOf = (db: MockDb, pid: ProjectId): StageKey[] => db.personOnly?.[pid] ?? [];

/** The person-only steps a grant leaves out: its gate decisions on marked steps. */
function excludedPersonOnly(db: MockDb, g: Pick<DelegateGrant, "project" | "steps" | "actions">): StageKey[] {
  if (!g.project || !g.actions.some((a) => (GATE_DECISION_ACTIONS as readonly string[]).includes(a))) return [];
  const marked = personOnlyOf(db, g.project.id);
  return g.steps.length ? marked.filter((s) => g.steps.includes(s)) : marked;
}

/** Mock test helper: the agent records a decision on the first project (or a refusal with Org Brain's reason). */
export function delegateDecision(agentId: string, refusal?: string) {
  const db = getDb();
  const agent = delegates(db).find((a) => a.id === agentId);
  if (!agent) return;
  const p = Object.values(db.projects)[0];
  agent.decisions.unshift({
    id: nextId("ddc"),
    at: nowIso(),
    project: p ? { id: p.id, name: p.name } : null,
    step: p?.currentStage ?? "arc",
    action: "approve",
    refused: !!refusal,
    ...(refusal && { reason: refusal }),
  });
  agent.decisions = agent.decisions.slice(0, 20);
  flush();
}

const TERMINAL = new Set(["completed", "cancelled", "rejected"]);

function capabilities(db: MockDb, pid: ProjectId): Capability[] {
  const p = project(db, pid);
  const m = p.members.find((x) => x.userId === me(db))!;
  const caps = db.roleCapabilities[m.roleId] ?? [];
  if (TERMINAL.has(p.status)) return caps.filter((c) => c === "project.view" || c === "settings.view");
  if (p.status === "failed") return caps.filter((c) => ["project.view", "settings.view", "project.cancel"].includes(c));
  return caps;
}

function require(db: MockDb, pid: ProjectId, cap: Capability) {
  if (!capabilities(db, pid).includes(cap)) throw new ServiceError("permission", "You do not have permission for this action");
}

const STAGE_TABS: Record<StageKey, WorkspaceTab[]> = {
  tor: ["deliverables"],
  plan: ["deliverables"],
  srs: ["deliverables"],
  arc: ["deliverables"],
  iss: ["deliverables"],
  bld: ["preview", "code", "deliverables"],
  tst: ["deliverables", "preview", "code"],
  uat: ["preview", "deliverables"],
  rel: ["deliverables", "code"],
  cls: ["deliverables", "code"],
};

function attentionItems(db: MockDb): AttentionItem[] {
  const uid = me(db);
  const items: AttentionItem[] = [];
  for (const q of Object.values(db.questions)) {
    const p = db.projects[q.projectId];
    if (!p || !p.members.some((m) => m.userId === uid)) continue;
    const mine = q.assigneeIds.includes(uid);
    if (q.status === "open" && mine) {
      items.push({ id: `q:${q.id}`, kind: "question", targetId: q.id, projectId: p.id, projectName: p.name, stage: q.stage, summary: q.title, state: "unanswered", activityAt: q.createdAt });
    } else if (q.answer?.answeredBy === uid) {
      items.push({ id: `q:${q.id}`, kind: "question", targetId: q.id, projectId: p.id, projectName: p.name, stage: q.stage, summary: q.title, state: "answered", activityAt: q.answer.answeredAt });
    }
  }
  for (const r of Object.values(db.reviews)) {
    const p = db.projects[r.projectId];
    if (!p || !p.members.some((m) => m.userId === uid)) continue;
    const mine = r.decisions.find((d) => d.userId === uid);
    const n = STAGE_KEYS.indexOf(r.stage) + 1;
    const summary =
      r.kind === "closure"
        ? L("อนุมัติการปิดโครงการ", "Approve the project closure")
        : L(`ตรวจทานผลงานขั้นที่ ${n} (รอบที่ ${r.round})`, `Review stage ${n} deliverables (round ${r.round})`);
    if (mine) items.push({ id: `r:${r.id}`, kind: "approval", targetId: r.id, projectId: p.id, projectName: p.name, stage: r.stage, summary, state: "answered", activityAt: mine.decidedAt });
    else if (r.status === "pending" && r.eligibleReviewerIds.includes(uid)) {
      items.push({ id: `r:${r.id}`, kind: "approval", targetId: r.id, projectId: p.id, projectName: p.name, stage: r.stage, summary, state: "unanswered", activityAt: r.createdAt });
    }
  }
  return items.sort((a, b) => b.activityAt.localeCompare(a.activityAt));
}

/** Waiting on you, as Org Brain's GET /web/waiting gives it: open questions and cards for me, longest-waiting first. */
function waitingItems(db: MockDb): WaitingItem[] {
  const uid = me(db);
  const org = { id: db.organization.id, name: db.organization.name };
  const items: WaitingItem[] = [];
  for (const q of Object.values(db.questions)) {
    const p = db.projects[q.projectId];
    if (!p || q.status !== "open" || !q.assigneeIds.includes(uid)) continue;
    const options =
      q.type === "single_choice" || q.type === "multi_choice"
        ? (q.options ?? []).map((o) => ({ id: o.id, label: o.label }))
        : q.type === "yes_no"
          ? [{ id: "yes", label: L("ใช่", "Yes") }, { id: "no", label: L("ไม่ใช่", "No") }]
          : [];
    items.push({ id: `question:${p.id}:${q.id}`, kind: "question", organization: org, project: { id: p.id, name: p.name }, step: q.stage, summary: q.title, waitingSince: q.createdAt, question: { id: q.id, prompt: q.prompt, options, askedBy: q.stage } });
  }
  for (const r of attentionItems(db)) {
    if (r.kind !== "approval" || r.state !== "unanswered") continue;
    items.push({ id: `card:${r.targetId}`, kind: "approval", organization: org, project: { id: r.projectId, name: r.projectName }, step: r.stage, summary: r.summary, waitingSince: r.activityAt, cardId: r.targetId });
  }
  return items.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
}

/** A free-text or option answer from Waiting on you, as the question's own answer type. */
function answerValue(q: MockQuestion, text: string): AnswerValue {
  const option = q.options?.find((o) => o.label === text);
  if (q.type === "single_choice") return option ? { type: "single_choice", optionId: option.id } : { type: "single_choice", optionId: q.options?.[0]?.id ?? "", note: text };
  if (q.type === "multi_choice") return { type: "multi_choice", optionIds: option ? [option.id] : [q.options?.[0]?.id ?? ""], ...(option ? {} : { note: text }) };
  if (q.type === "yes_no") return { type: "yes_no", value: text === L("ใช่", "Yes") };
  return { type: "free_text", text };
}

function summary(db: MockDb, p: Project): ProjectSummary {
  const pending = attentionItems(db).filter((i) => i.projectId === p.id && i.state === "unanswered").length;
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    status: p.status,
    currentStage: p.currentStage,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    lastAccessedAt: p.lastAccessedAt,
    pendingForMe: pending,
  };
}

/**
 * What gates Approve, computed as the server would (D2): checks still running,
 * a failed check, or open items due by this step. Approve is never gated on
 * opening the deliverables.
 */
function approveGate(r: MockReview): Pick<Review, "canApprove" | "approveBlockedBy"> {
  if (r.status !== "pending") return { canApprove: false };
  const total = r.verification.length;
  const running = r.verification.filter((v) => v.outcome === "running").length;
  if (running) {
    const done = total - running;
    return { canApprove: false, approveBlockedBy: { reason: "checks_running", detail: L(`${done} จาก ${total}`, `${done} of ${total}`) } };
  }
  const failed = r.verification.find((v) => v.outcome === "fail");
  if (failed) return { canApprove: false, approveBlockedBy: { reason: "checks_failed", detail: failed.label } };
  const due = r.openItems.filter((i) => STAGE_KEYS.indexOf(i.dueBy) <= STAGE_KEYS.indexOf(r.stage));
  if (due.length) return { canApprove: false, approveBlockedBy: { reason: "open_items", detail: String(due.length) } };
  return { canApprove: true };
}

function toReview(r: MockReview): Review {
  const { checksStartAt: _c, finalVerification: _f, failCheck: _x, autoFixesUsed, ...rest } = r;
  return {
    ...rest,
    ...approveGate(r),
    autoFixesLeft: Math.max(0, MAX_AUTO_FIXES - (autoFixesUsed ?? 0)),
    allowsRejectDraft: r.kind === "stage" && r.stage === "plan" ? true : undefined,
  };
}

function stripMessage(m: MockMessage): Message {
  const { streamStartAt: _s, streamEndAt: _e, ...rest } = m;
  return rest;
}

/** While streaming, reveal the localized text in proportion to elapsed time. */
function revealStreaming(m: MockMessage, localized: Message, now: number): Message {
  if (!m.streaming || !m.streamStartAt || !m.streamEndAt) return localized;
  const ratio = Math.min(1, Math.max(0, (now - m.streamStartAt) / (m.streamEndAt - m.streamStartAt)));
  return { ...localized, content: localized.content.slice(0, Math.ceil(localized.content.length * ratio)) };
}

function stageOf(db: MockDb, pid: ProjectId, stage: StageKey) {
  return db.projects[pid].stages[STAGE_KEYS.indexOf(stage)];
}

function docEditable(db: MockDb, d: DocumentContent) {
  const caps = capabilities(db, d.projectId);
  return caps.includes("document.edit") && stageOf(db, d.projectId, d.stage).status === "active" && !d.lockedByAi;
}

function toDocSummary(db: MockDb, d: DocumentContent): DocumentSummary {
  const { content: _c, ...rest } = d as DocumentContent & { folderId?: string };
  const { folderId: _f, ...clean } = rest as typeof rest & { folderId?: string };
  return { ...clean, editable: docEditable(db, d) };
}

function toInputNode(db: MockDb, n: MockInputNode): InputNode {
  const { text: _t, dataUrl: _d, binary: _b, deleted: _x, readyAt: _r, escalated: _e, ...rest } = n;
  const canManage = capabilities(db, n.projectId).includes("inputs.manage");
  // The TOR (ISO-4) is kept unchanged: stored nodes marked editable: false stay read-only.
  return { ...rest, editable: Boolean(n.kind === "file" && !n.binary && n.editable !== false && canManage) };
}

function liveInputs(db: MockDb, pid: ProjectId) {
  return Object.values(db.inputs).filter((n) => n.projectId === pid && !n.deleted);
}

function uniqueName(siblings: MockInputNode[], name: string) {
  if (!siblings.some((s) => s.name === name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 1; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!siblings.some((s) => s.name === candidate)) return candidate;
  }
}

function siblingsOf(db: MockDb, pid: ProjectId, parentId: string | null, exclude?: string) {
  return liveInputs(db, pid).filter((n) => n.parentId === parentId && n.id !== exclude);
}

const PROCESSING_MS = 1600;

function newFileNode(pid: ProjectId, parentId: string | null, f: UploadInputFile): MockInputNode {
  const isText = f.text !== null;
  return {
    id: nextId("in"),
    projectId: pid,
    parentId,
    kind: "file",
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    processing: "not_ready",
    readyAt: Date.now() + PROCESSING_MS,
    editable: isText,
    text: f.text,
    binary: !isText,
    updatedAt: nowIso(),
  };
}

/** Service response for a question: the scenario key stays backend-side. */
function toQuestion(q: MockQuestion): Question {
  const { specKey: _k, ...rest } = q;
  return rest;
}

function commit(event?: ConversationEvent) {
  if (event) emit(event);
  persist();
}

const repoNamePattern = /^[A-Za-z0-9._-]{1,100}$/;
export const ISO_SUFFIX = "-iso-29110-deliverables";

/** The open card that replaced this one, following the chain of replacements. */
function newestReplacement(db: MockDb, r: MockReview): MockReview | undefined {
  let next = r.replacedById ? db.reviews[r.replacedById] : undefined;
  while (next?.replacedById && db.reviews[next.replacedById]) next = db.reviews[next.replacedById];
  return next;
}

/**
 * Refusal for a decision on a card that is no longer open (D8): card_replaced when
 * a newer card replaced it, card_closed when it was decided or closed. newestCardId
 * names the card to use instead, when there is one.
 */
function closedCardError(db: MockDb, r: MockReview) {
  const replacement = newestReplacement(db, r);
  if (replacement)
    return new ServiceError("conflict", "This card is no longer open", { reason: "card_replaced", newestCardId: replacement.id });
  const open = Object.values(db.reviews)
    .filter((x) => x.projectId === r.projectId && x.status === "pending" && x.id !== r.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return new ServiceError("conflict", "This card is no longer open", { reason: "card_closed", newestCardId: open?.id });
}

/** A pending review the signed-in user may decide on. */
function decidable(rid: string): MockReview {
  const db = getDb();
  const r = db.reviews[rid];
  if (!r) throw new ServiceError("not_found", "Review not found");
  require(db, r.projectId, "stage.review");
  if (!r.eligibleReviewerIds.includes(me(db))) throw new ServiceError("permission", "You cannot decide on this review");
  // Development helper (raceNextDecision): someone else changes the card just before this press arrives.
  const st = db.engine[r.projectId];
  const race = st?.vars.raceNextDecision;
  if (race && r.status === "pending") {
    delete st.vars.raceNextDecision;
    if (race === "decided") decideElsewhere(r.id);
    else replaceCard(r.projectId);
  }
  if (r.status !== "pending") throw closedCardError(db, r);
  return r;
}

/**
 * Idempotent decisions (D8): a repeated key returns the result recorded for it
 * instead of deciding twice; a new key runs the decision and records its result.
 */
async function once(rid: string, options: DecisionOptions | undefined, decide: () => Review): Promise<Review> {
  const db = getDb();
  const key = options?.idempotencyKey;
  const earlier = key ? db.decisionKeys[key] : undefined;
  if (earlier) {
    if (earlier.reviewId !== rid) throw new ServiceError("validation", "This idempotency key was used for another card");
    return latency(earlier.result);
  }
  const result = decide();
  if (key) {
    db.decisionKeys[key] = { reviewId: rid, result: clone(result) };
    persist();
  }
  return latency(result);
}

/** The step's current run, which the signed-in user may continue (`run.continue`). */
function continuable(runId: string): MockRun {
  const db = getDb();
  const run = db.runs?.[runId];
  if (!run) throw new ServiceError("not_found", "Run not found");
  require(db, run.projectId, "run.continue");
  if (currentRun(db, run.projectId)?.id !== runId)
    throw new ServiceError("conflict", "This run is no longer the step's current run", { reason: "run_changed" });
  return run;
}

function toRun(run: MockRun): AgentRun {
  const { paused: _p, startsAt: _s, ...rest } = run as MockRun & { startsAt?: number };
  return rest;
}

function requireReason(reason: string) {
  if (!reason.trim()) throw new ServiceError("validation", "A reason is required", { fieldErrors: { reason: "required" } });
}

export function createMockServices(): WeWebPlusServices {
  return {
    adapter: "mock",

    projects: {
      async list() {
        guardOnline();
        const db = getDb();
        const list = Object.values(db.projects)
          .filter((p) => p.members.some((m) => m.userId === me(db)))
          .map((p) => summary(db, p));
        return latency(list);
      },
      async get(pid) {
        const db = getDb();
        const p = project(db, pid);
        return latency({ ...p, stageApprovers: stageApprovers(db, pid), pendingForMe: summary(db, p).pendingForMe });
      },
      async updateApprovals(pid, input) {
        guardOnline();
        const db = getDb();
        require(db, pid, "project.manage");
        const p = db.projects[pid];
        // Every member gets an entry; each tick must be a step their job role may approve (TR-X-05).
        const byUser = new Map(input.approvers.map((a) => [a.userId, a.approverFor]));
        if (input.approvers.some((a) => !p.members.some((m) => m.userId === a.userId)))
          throw new ServiceError("validation", "Unknown member", { fieldErrors: { approvers: "unknown_member" } });
        for (const m of p.members) {
          const steps = byUser.get(m.userId) ?? [];
          const user = db.users.find((u) => u.id === m.userId);
          if (steps.some((k) => !STAGE_KEYS.includes(k) || !canApproveStep(user?.jobRole, k)))
            throw new ServiceError("validation", "Step not allowed for this job role", { fieldErrors: { approvers: "approver_not_allowed" }, userId: m.userId });
        }
        if (Object.entries(input.policies).some(([k, v]) => !STAGE_KEYS.includes(k as StageKey) || (v !== "all" && v !== "any")))
          throw new ServiceError("validation", "Unknown policy", { fieldErrors: { policies: "invalid" } });
        // TR-X-04: every step keeps at least one approver, approved ones too (an approved step can open again; org-brain #495).
        const uncovered = STAGE_KEYS.filter((k) => !p.members.some((m) => (byUser.get(m.userId) ?? []).includes(k)));
        if (uncovered.length) throw new ServiceError("validation", "A step has no approver", { reason: "no_approver", stages: uncovered });
        // CD-050 (owner, 19 Dec 2026), as Org Brain: a step whose card waits changes only for an organization
        // admin who gives a reason (at most 500 characters); anyone else gets card_waiting.
        const reason = input.reason?.trim() ?? "";
        if (reason.length > 500) throw new ServiceError("validation", "Keep the reason to 500 characters.", { fieldErrors: { reason: "too_long" } });
        const changing = STAGE_KEYS.filter((k) => {
          const before = p.members.filter((m) => m.approverFor?.includes(k)).map((m) => m.userId).sort();
          const after = p.members.filter((m) => (byUser.get(m.userId) ?? []).includes(k)).map((m) => m.userId).sort();
          return JSON.stringify(before) !== JSON.stringify(after);
        });
        const waiting = changing.find((k) => Object.values(db.reviews).some((r) => r.projectId === pid && r.stage === k && r.status === "pending"));
        if (waiting) {
          const title = `${STAGE_KEYS.indexOf(waiting) + 1}. ${waiting}`;
          if (!orgCapabilities(db).includes("org.manage"))
            throw new ServiceError("conflict", `${title} of ${pid} has a card waiting for a decision, so its approvers can't change now.`, { reason: "card_waiting", step: waiting });
          if (!reason)
            throw new ServiceError("validation", `${title} of ${pid} has a card waiting for a decision. To replace its approvers now, say why. Nothing was changed.`, {
              reason: "reason_required",
              step: waiting,
              fieldErrors: { reason: "required" },
            });
        }
        for (const m of p.members) m.approverFor = STAGE_KEYS.filter((k) => (byUser.get(m.userId) ?? []).includes(k));
        p.stagePolicies = { ...p.stagePolicies, ...input.policies };
        // As in Slack (org-brain #492): "all" is kept only for a step with two or more approvers.
        for (const k of STAGE_KEYS) {
          const count = p.members.filter((m) => m.approverFor?.includes(k)).length;
          if (count < 2 && (p.stagePolicies[k] ?? p.approvalPolicy) === "all") p.stagePolicies[k] = "any";
        }
        p.updatedAt = nowIso();
        // A card already waiting follows the change, but the change never decides it (Org Brain, #24).
        refreshWaitingCards(db, pid);
        emit({ type: "project.updated", projectId: pid });
        persist();
        return latency({ ...clone(p), stageApprovers: stageApprovers(db, pid), pendingForMe: summary(db, p).pendingForMe }, 250);
      },
      async create(input) {
        guardOnline();
        const db = getDb();
        // TR-X-01: the server refuses whoever lacks project.create, whatever the UI shows.
        if (!orgCapabilities(db).includes("project.create")) throw new ServiceError("permission", "Your role can't start projects");
        // TR-SU-24: Try again repeats the same key and gets the same project, never a second one.
        const madeBefore = db.createKeys?.[input.idempotencyKey];
        if (madeBefore && db.projects[madeBefore]) return latency({ ...db.projects[madeBefore], pendingForMe: 0 }, 300);
        if (setupConnections(db).blocked.length)
          throw new ServiceError("validation", "Setup's connections are not ready", { reason: "connections_missing" });
        const name = input.name.trim();
        const fieldErrors: Record<string, string> = {};
        if (!name) fieldErrors.name = "required";
        else if (name.length > 80) fieldErrors.name = "too_long";
        const torText = input.tor?.text ?? "";
        if (!torText.trim()) fieldErrors.tor = "required";
        else if (new Blob([torText]).size > TOR_MAX_BYTES) fieldErrors.tor = "file_size";
        if (input.workflow !== "iso") fieldErrors.workflow = "unknown";
        if (!input.team.some((m) => m.userId === me(db))) fieldErrors.team = "starter_missing";
        for (const m of input.team) {
          const user = db.users.find((u) => u.id === m.userId);
          if (!user || !db.roles.some((r) => r.id === m.roleId)) fieldErrors.team = "unknown_member";
          else if (m.approverFor.some((step) => !canApproveStep(user.jobRole, step))) fieldErrors.team = "approver_not_allowed";
        }
        if (Object.keys(fieldErrors).length) throw new ServiceError("validation", "Invalid project", { fieldErrors });
        // TR-SU-17: someone must be able to approve the first step (TOR).
        if (!input.team.some((m) => m.approverFor.includes("tor")))
          throw new ServiceError("validation", "Nobody approves the first step", { reason: "no_first_step_approver" });
        // TR-SU-26: the name was taken meanwhile: nothing is made; the server suggests a free name.
        const taken = Object.values(db.projects).map((p) => p.name);
        if (taken.some((n) => n.trim().toLowerCase() === name.toLowerCase()))
          throw new ServiceError("conflict", "That name is taken", { reason: "name_taken", suggestedName: freeName(name, taken), fieldErrors: { name: "taken" } });
        // SU-12: the mock's failNextCreate helper makes this one attempt fail, with nothing made.
        if (db.failNextCreate) {
          db.failNextCreate = false;
          persist();
          throw new ServiceError("unavailable", "Creating the project failed", { reason: "create_failed" });
        }
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "project";
        const id = `prj_${slug}_${Math.random().toString(36).slice(2, 6)}`;
        // TR-SU-22: the server makes the project's one repository (project.yaml, intake/tor-source.md, the register).
        const owner = db.github.login ?? db.organization.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const repoName = freeName(slug, db.github.repositories.map((r) => r.name)).replace(/ /g, "-");
        const repo = { id: `gh_${repoName}`, owner, name: repoName, fullName: `${owner}/${repoName}`, url: `https://github.com/${owner}/${repoName}`, private: true, empty: false, accessible: true };
        db.github.repositories.push(repo);
        const ref = { id: repo.id, owner, name: repoName, fullName: repo.fullName, url: repo.url, private: true };
        const folderId = nextId("in");
        const torName = input.tor.fileName?.trim() || "tor-source.md";
        const nodes: Omit<MockInputNode, "projectId">[] = [
          { id: folderId, parentId: null, kind: "folder", name: "intake", editable: false, text: null, binary: false, updatedAt: nowIso() },
          {
            id: nextId("in"),
            parentId: folderId,
            kind: "file",
            name: torName,
            mimeType: torName.endsWith(".txt") ? "text/plain" : "text/markdown",
            size: new Blob([torText]).size,
            processing: "not_ready",
            readyAt: Date.now() + PROCESSING_MS,
            // Org Brain keeps the TOR unchanged (intake/tor-source.md); it is read-only here.
            editable: false,
            text: torText,
            binary: false,
            updatedAt: nowIso(),
          },
        ];
        const members = input.team.map((m) => ({ userId: m.userId, roleId: m.roleId, approverFor: [...m.approverFor] }));
        const created = instantiateProject(db, id, { name, members, repositories: { application: ref, isoDeliverables: ref } }, nodes);
        created.lastAccessedAt = nowIso();
        db.createKeys = { ...db.createKeys, [input.idempotencyKey]: id };
        emit({ type: "projects.changed" });
        persist();
        return latency({ ...created, pendingForMe: 0 }, 300);
      },
      async cancel(pid) {
        const db = getDb();
        require(db, pid, "project.cancel");
        const p = db.projects[pid];
        if (TERMINAL.has(p.status)) throw new ServiceError("validation", "Project is already finished");
        haltProject(pid);
        p.status = "cancelled";
        p.updatedAt = nowIso();
        const user = db.users.find((u) => u.id === me(db))!;
        const id = nextId("msg");
        db.messages[id] = {
          id,
          projectId: pid,
          stage: p.currentStage,
          kind: "status",
          author: { type: "system" },
          content: L(
            `${user.name} ยกเลิกโครงการแล้ว การทำงานหยุดลง จะไม่มีการเผยแพร่รีโพสิทอรีใด ๆ ประวัติและไฟล์ยังคงอยู่แบบอ่านอย่างเดียว`,
            `Project cancelled by ${user.name}. Execution stopped. No repositories will be published. History and files are preserved read-only.`,
          ),
          createdAt: nowIso(),
          streaming: false,
          references: [],
        };
        emit({ type: "message.created", projectId: pid, messageId: id });
        emit({ type: "project.updated", projectId: pid });
        emit({ type: "projects.changed" });
        persist();
        return latency({ ...p, pendingForMe: 0 });
      },
      async recordAccess(pid) {
        const db = getDb();
        const p = db.projects[pid];
        if (!p) return;
        p.lastAccessedAt = nowIso();
        emit({ type: "projects.changed" });
        persist();
      },
      subscribeList(listener) {
        return subscribeDb((e) => {
          if (e.type === "projects.changed" || e.type === "project.updated" || e.type === "db.reloaded" || e.type === "question.updated" || e.type === "review.updated") listener();
        });
      },
    },

    setup: {
      async checkConnections() {
        guardOnline();
        return latency({ ...setupConnections(getDb()) }, 700);
      },
    },
    membership: {
      async getSession() {
        guardOnline();
        const db = getDb();
        return latency(
          {
            organization: { ...db.organization, hasSlack: db.organization.hasSlack ?? true },
            user: db.users.find((u) => u.id === me(db))!,
            capabilities: orgCapabilities(db),
          },
          0,
        );
      },
      async listOrganizationUsers() {
        return latency(getDb().users);
      },
      async listRoles() {
        return latency(getDb().roles);
      },
      async listMembers(pid) {
        const db = getDb();
        return latency(project(db, pid).members);
      },
      async getAccess(pid) {
        const db = getDb();
        const p = project(db, pid);
        const m = p.members.find((x) => x.userId === me(db))!;
        return latency({ projectId: pid, userId: me(db), roleId: m.roleId, capabilities: capabilities(db, pid) }, 0);
      },
    },

    accountKeys: {
      list: async () => latency(mockListKeys()),
      create: async (input) => latency(mockCreateKey(input)),
      revoke: async (keyId) => latency(mockRevokeKey(keyId)),
      roll: async (keyId) => latency(mockRollKey(keyId)),
    },

    playground: {
      async catalog() {
        if (!orgCapabilities(getDb()).includes("report.read")) throw new ServiceError("permission", "Platform owners only");
        return latency(mockPlaygroundCatalog());
      },
      async runs(ids) {
        if (!orgCapabilities(getDb()).includes("report.read")) throw new ServiceError("permission", "Platform owners only");
        return latency(mockPlaygroundRuns(ids));
      },
      async start(body) {
        if (!orgCapabilities(getDb()).includes("report.read")) throw new ServiceError("permission", "Platform owners only");
        return latency(mockPlaygroundStart(body));
      },
    },
    orgMembers: {
      // Mirrors org-brain GET/PATCH/DELETE /web/orgs/:orgId/members (Zoe's W1, 18 Dec): admins only; the last admin stays.
      async list(orgId) {
        const db = orgAdminDb(orgId);
        return latency(db.users.map((u) => orgMember(db, u)));
      },
      async update(orgId, userId, change) {
        const db = orgAdminDb(orgId);
        const u = db.users.find((x) => x.id === userId);
        if (!u) throw new ServiceError("not_found", "Member not found");
        const admins = db.orgAdmins ?? ["u_nida"];
        if (change.admin === false && admins.includes(userId) && admins.length === 1)
          throw new ServiceError("conflict", "The last organization admin can't be removed", { reason: "last_admin" });
        if (change.admin !== undefined) db.orgAdmins = change.admin ? [...new Set([...admins, userId])] : admins.filter((a) => a !== userId);
        if (change.jobRole !== undefined) u.jobRole = change.jobRole ?? undefined;
        persist();
        return latency(orgMember(db, u));
      },
      async remove(orgId, userId) {
        const db = orgAdminDb(orgId);
        const admins = db.orgAdmins ?? ["u_nida"];
        if (admins.includes(userId) && admins.length === 1) throw new ServiceError("conflict", "The last organization admin can't be removed", { reason: "last_admin" });
        if (!db.users.some((x) => x.id === userId)) throw new ServiceError("not_found", "Member not found");
        db.users = db.users.filter((x) => x.id !== userId);
        db.orgAdmins = admins.filter((a) => a !== userId);
        persist();
        return latency(undefined);
      },
    },
    invitations: {
      async accept(token) {
        guardOnline();
        const db = getDb();
        // #50: a link made by createLink works once, until it expires; any other token is refused.
        // MOCK: `demo-*` tokens always work, for demos without an admin.
        const invite = db.invites?.[token];
        const open = token.startsWith("demo-") || (invite && !invite.usedAt && Date.parse(invite.expiresAt) > Date.now());
        if (!open) {
          throw new ServiceError("conflict", "This invitation has been used, has expired, or is for someone else", { reason: "invitation_closed" });
        }
        if (invite) {
          invite.usedAt = nowIso();
          persist();
        }
        return latency({ organizationId: db.organization.id, userId: me(db) }, 300);
      },
      async createLink(orgId) {
        const db = getDb();
        requireOrgAdmin(db, orgId);
        const token = `mock-${Math.random().toString(36).slice(2, 12)}`;
        const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
        db.invites = { ...db.invites, [token]: { expiresAt } };
        persist();
        return latency({ url: `${window.location.origin}/invite/${token}`, expiresAt }, 300);
      },
      async sendSlackSignInLinks(orgId) {
        const db = getDb();
        requireOrgAdmin(db, orgId);
        if (db.organization.hasSlack === false) throw new ServiceError("validation", "This organization has no Slack workspace");
        // MOCK: nothing is sent; every member counts as reached.
        const sent = db.users.map((u) => `U0${u.id.replace(/^u_/, "").toUpperCase()}`);
        return latency({ sent, skipped: [] }, 500);
      },
    },

    stages: {
      async list(pid) {
        const db = getDb();
        const p = project(db, pid);
        return latency(p.stages.map<StageView>((s) => ({ ...s, tabs: STAGE_TABS[s.key] })), 0);
      },
      async get(pid, stage) {
        const db = getDb();
        const s = stageOf(db, project(db, pid).id, stage);
        return latency({ ...s, tabs: STAGE_TABS[stage] }, 0);
      },
    },

    conversation: {
      async listMessages(pid, stage) {
        const db = getDb();
        project(db, pid);
        const raw = Object.values(db.messages)
          .filter((m) => m.projectId === pid && m.stage === stage)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        const localized = await latency(raw.map(stripMessage), 0);
        const now = Date.now();
        return localized.map((m, i) => revealStreaming(raw[i], m, now));
      },
      subscribe(pid, listener) {
        return subscribeDb((e) => {
          if (e.type === "db.reloaded") listener({ type: "project.updated", projectId: pid });
          else if ("projectId" in e && e.projectId === pid) listener(e);
        });
      },
    },

    questions: {
      async get(qid) {
        const db = getDb();
        const q = db.questions[qid];
        if (!q) throw new ServiceError("not_found", "Question not found");
        project(db, q.projectId);
        return latency(toQuestion(q), 0);
      },
      async listForStage(pid, stage) {
        const db = getDb();
        project(db, pid);
        return latency(Object.values(db.questions).filter((q) => q.projectId === pid && q.stage === stage).map(toQuestion), 0);
      },
      async submitAnswer(qid, input) {
        const db = getDb();
        const q = db.questions[qid];
        if (!q) throw new ServiceError("not_found", "Question not found");
        require(db, q.projectId, "question.answer");
        if (!q.assigneeIds.includes(me(db))) throw new ServiceError("permission", "This question is not assigned to you");
        if (q.status === "locked" || q.status === "closed") throw new ServiceError("conflict", "The AI has already resumed with this answer");
        const v = input.value;
        if (v.type !== q.type) throw new ServiceError("validation", "Answer type mismatch");
        if (v.type === "free_text" && !v.text.trim()) throw new ServiceError("validation", "Answer is required", { fieldErrors: { answer: "required" } });
        if (v.type === "single_choice" && !q.options?.some((o) => o.id === v.optionId)) throw new ServiceError("validation", "Choose an option", { fieldErrors: { answer: "required" } });
        if (v.type === "multi_choice" && !v.optionIds.length) throw new ServiceError("validation", "Choose at least one option", { fieldErrors: { answer: "min_one" } });
        for (const a of input.attachmentIds) if (!db.inputs[a]) throw new ServiceError("validation", "Attachment not found");
        // As Org Brain (org-brain #578): while a card waits, only a bare option goes through.
        if (cardWaiting(db, q.projectId) && !(v.type === "single_choice" && !v.note && input.attachmentIds.length === 0))
          throw new ServiceError("conflict", "This step is waiting for a decision on its card", { reason: "reply_blocked_by_card" });
        q.answer = { value: v, attachmentIds: input.attachmentIds, answeredBy: me(db), answeredAt: nowIso() };
        q.status = "answered";
        q.updatedAt = nowIso();
        delete db.drafts[`${me(db)}:${qid}`];
        emit({ type: "question.updated", projectId: q.projectId, questionId: qid });
        emit({ type: "projects.changed" });
        persist();
        return latency(toQuestion(q));
      },
      async getDraft(qid) {
        const db = getDb();
        return latency(db.drafts[`${me(db)}:${qid}`] ?? null, 0);
      },
      async saveDraft(qid, draft) {
        const db = getDb();
        db.drafts[`${me(db)}:${qid}`] = { ...draft, savedAt: nowIso() };
        persist();
      },
      async clearDraft(qid) {
        const db = getDb();
        delete db.drafts[`${me(db)}:${qid}`];
        persist();
      },
    },

    approvals: {
      async get(rid) {
        const db = getDb();
        const r = db.reviews[rid];
        if (!r) throw new ServiceError("not_found", "Review not found");
        project(db, r.projectId);
        return latency(toReview(r), 0);
      },
      async listForStage(pid, stage) {
        const db = getDb();
        project(db, pid);
        return latency(
          Object.values(db.reviews)
            .filter((r) => r.projectId === pid && r.stage === stage)
            .sort((a, b) => a.round - b.round)
            .map(toReview),
          0,
        );
      },
      async getReviewerContext(rid) {
        const db = getDb();
        const r = db.reviews[rid];
        if (!r) throw new ServiceError("not_found", "Review not found");
        const caps = capabilities(db, r.projectId);
        const mine = r.decisions.find((d) => d.userId === me(db));
        return latency(
          {
            reviewId: rid,
            // After an approver change completes the set, a named approver who already approved may press again to finish it.
            canDecide:
              caps.includes("stage.review") &&
              r.status === "pending" &&
              r.eligibleReviewerIds.includes(me(db)) &&
              (!mine || (mine.decision === "approved" && approvalSetComplete(r))),
            myDecision: mine,
          },
          0,
        );
      },
      approve(rid, options) {
        return once(rid, options, () => {
          const r = decidable(rid);
          if (!approveGate(r).canApprove) throw new ServiceError("conflict", "Checks have not passed or open items are due", { reason: "not_ready" });
          return toReview(applyDecision(rid, me(getDb()), "approved"));
        });
      },
      requestRevision(rid, reason, options) {
        return once(rid, options, () => {
          decidable(rid);
          requireReason(reason);
          return toReview(applyDecision(rid, me(getDb()), "revision_requested", reason.trim()));
        });
      },
      reject(rid, reason, options) {
        return once(rid, options, () => {
          const pending = decidable(rid);
          if (pending.kind === "stage" && pending.stage === "plan") throw new ServiceError("validation", "The Project plan card has Reject draft, not Reject");
          requireReason(reason);
          const r = applyDecision(rid, me(getDb()), "rejected", reason.trim());
          rejectProject(rid);
          return toReview(r);
        });
      },
      rejectDraft(rid, reason, options) {
        return once(rid, options, () => {
          const r = decidable(rid);
          if (!(r.kind === "stage" && r.stage === "plan")) throw new ServiceError("validation", "Reject draft is only offered on the Project plan card");
          if (!reason?.trim()) throw new ServiceError("validation", "Say why: a reason is needed.");
          return toReview(applyDecision(rid, me(getDb()), "draft_rejected", reason.trim()));
        });
      },
    },

    runs: {
      async getCurrent(pid) {
        const db = getDb();
        project(db, pid);
        const run = currentRun(db, pid);
        return latency(run ? toRun(run) : null, 0);
      },
      async checkNow(runId) {
        continuable(runId);
        return latency({ message: checkRun(runId) });
      },
      async retry(runId) {
        const db = getDb();
        const run = continuable(runId);
        if (run.status !== "failed" && run.status !== "stopped_before_start")
          throw new ServiceError("conflict", "The run has not stopped", { reason: "run_changed" });
        retryRun(runId, db.users.find((u) => u.id === me(db))!.name);
        return latency(undefined);
      },
    },

    replies: {
      async send(pid, input) {
        const db = getDb();
        require(db, pid, "run.reply");
        if (!input.text.trim()) throw new ServiceError("validation", "Write a message to send", { fieldErrors: { text: "required" } });
        // The same file rule the composer applies before upload (web-api.md §4).
        const refused: { name: string; reason: string }[] = [];
        const accepted: { name: string }[] = [];
        for (const f of input.files) {
          const problem = replyFileProblem(f, accepted);
          if (problem) refused.push({ name: f.name, reason: problem === "file_duplicate" ? "file_count" : problem });
          else accepted.push(f);
        }
        if (refused.length) throw new ServiceError("validation", "Some files can't be sent", { reason: refused[0].reason, files: refused });
        if (cardWaiting(db, pid))
          throw new ServiceError("conflict", "This step is waiting for a decision on its card", { reason: "reply_blocked_by_card" });
        replyToAgent(pid, me(db), db.users.find((u) => u.id === me(db))!.name, input.text.trim(), input.files);
        return latency(undefined, 250);
      },
    },

    documents: {
      async getStructure(pid) {
        const db = getDb();
        project(db, pid);
        const folders = db.deliverableFolders[pid] ?? [];
        const docs = Object.values(db.documents).filter((d) => d.projectId === pid);
        const build = (parentId: string | null): DeliverableFolder[] =>
          folders
            .filter((f) => f.parentId === parentId)
            .sort((a, b) => a.order - b.order)
            .map((f) => ({
              id: f.id,
              name: f.name,
              description: f.description,
              children: build(f.id),
              documentIds: docs.filter((d) => d.folderId === f.id).map((d) => d.id),
            }));
        return latency({ representative: true, root: { id: "root", name: "ISO deliverables", children: build(null), documentIds: [] } }, 0);
      },
      async list(pid) {
        const db = getDb();
        project(db, pid);
        return latency(Object.values(db.documents).filter((d) => d.projectId === pid).map((d) => toDocSummary(db, d)), 0);
      },
      async get(pid, did) {
        const db = getDb();
        project(db, pid);
        const d = db.documents[did];
        if (!d || d.projectId !== pid) throw new ServiceError("not_found", "Document not found");
        const { folderId: _f, ...rest } = d;
        return latency({ ...rest, editable: docEditable(db, d) }, 0);
      },
      async save(pid, did, input) {
        const db = getDb();
        require(db, pid, "document.edit");
        const d = db.documents[did];
        if (!d || d.projectId !== pid) throw new ServiceError("not_found", "Document not found");
        if (stageOf(db, pid, d.stage).status !== "active") throw new ServiceError("permission", "Completed-stage documents are read-only");
        if (d.lockedByAi) throw new ServiceError("conflict", "The AI is editing this document");
        if (d.version !== input.baseVersion) throw new ServiceError("conflict", "The document changed since you opened it");
        d.content = input.content;
        d.version += 1;
        d.updatedAt = nowIso();
        d.processing = "not_ready";
        setTimeout(() => {
          d.processing = "ready";
          emit({ type: "documents.updated", projectId: pid });
          persist();
        }, 900);
        commit({ type: "documents.updated", projectId: pid });
        const { folderId: _f, ...rest } = d;
        return latency({ ...rest, editable: docEditable(db, d) });
      },
      async download(pid, did) {
        const db = getDb();
        project(db, pid);
        const d = db.documents[did];
        if (!d) throw new ServiceError("not_found", "Document not found");
        const lang = currentLang();
        return { filename: `${tx(d.title, lang)}.md`, blob: new Blob([tx(d.content, lang)], { type: "text/markdown" }) };
      },
    },

    inputs: {
      async list(pid) {
        const db = getDb();
        project(db, pid);
        return latency(liveInputs(db, pid).map((n) => toInputNode(db, n)), 0);
      },
      async get(pid, nid) {
        const db = getDb();
        project(db, pid);
        const n = db.inputs[nid];
        if (!n || n.projectId !== pid || n.deleted) throw new ServiceError("not_found", "File no longer available");
        return latency({ node: toInputNode(db, n), text: n.text ?? null }, 0);
      },
      async uploadAnswerAttachment(pid, file) {
        const db = getDb();
        require(db, pid, "question.answer");
        let folder = liveInputs(db, pid).find((n) => n.system === "human_answer_attachments");
        if (!folder) {
          folder = { id: nextId("in"), projectId: pid, parentId: null, kind: "folder", name: "Human Answer Attachments", system: "human_answer_attachments", editable: false, updatedAt: nowIso() };
          db.inputs[folder.id] = folder;
        }
        const node = newFileNode(pid, folder.id, { ...file, name: uniqueName(siblingsOf(db, pid, folder.id), file.name) });
        db.inputs[node.id] = node;
        commit({ type: "inputs.updated", projectId: pid });
        return latency(toInputNode(db, node), 200);
      },
      async replaceFile(pid, nid, file) {
        const db = getDb();
        require(db, pid, "inputs.manage");
        const node = db.inputs[nid];
        if (!node || node.deleted || node.kind !== "file") throw new ServiceError("not_found", "File no longer available");
        if (node.editable === false) throw new ServiceError("permission", "The TOR is kept unchanged");
        Object.assign(node, newFileNode(pid, node.parentId, { ...file, name: node.name }), { id: node.id });
        commit({ type: "inputs.updated", projectId: pid });
        return latency(toInputNode(db, node), 200);
      },
      async saveText(pid, nid, text) {
        const db = getDb();
        require(db, pid, "inputs.manage");
        const node = db.inputs[nid];
        if (!node || node.deleted || node.binary) throw new ServiceError("not_found", "File no longer available");
        if (node.editable === false) throw new ServiceError("permission", "The TOR is kept unchanged");
        node.text = text;
        node.size = text.length;
        node.processing = "not_ready";
        node.readyAt = Date.now() + PROCESSING_MS;
        node.updatedAt = nowIso();
        commit({ type: "inputs.updated", projectId: pid });
        return latency(toInputNode(db, node));
      },
      async download(pid, nid) {
        const db = getDb();
        project(db, pid);
        const n = db.inputs[nid];
        if (!n || n.deleted) throw new ServiceError("not_found", "File no longer available");
        if (n.dataUrl) {
          const blob = await (await fetch(n.dataUrl)).blob();
          return { filename: n.name, blob };
        }
        if (n.binary) {
          // Mock mode keeps only extracted text for binary seed/large files.
          return { filename: `${n.name}.extracted-text.txt`, blob: new Blob([tx(n.text, currentLang())], { type: "text/plain" }) };
        }
        return { filename: n.name, blob: new Blob([tx(n.text, currentLang())], { type: n.mimeType ?? "text/plain" }) };
      },
    },

    previews: {
      async get(pid, target, buildId) {
        const db = getDb();
        project(db, pid);
        const pv = db.previews[pid] ?? {};
        const builds = pv.builds ?? (pv.application ? [pv.application] : []);
        const latest = pv.application;
        const build = (buildId && builds.find((b) => b.buildId === buildId)) || latest;
        // The mock preview runtime reads build data from storage: persist first.
        flush();
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const info: PreviewInfo = build
          ? {
              target,
              status: "ready",
              buildId: build.buildId,
              url: `/preview/runtime.html?project=${encodeURIComponent(pid)}&build=${build.buildId}&lang=${currentLang()}&host=${encodeURIComponent(origin)}`,
              origin,
              verifiedAt: build.verifiedAt,
              screens: build.model.screens.map((s) => ({ id: s.id, name: s.name, path: s.path })),
              newerBuildInProgress: pv.applicationBuilding,
              builds: builds.map((b) => ({ buildId: b.buildId, verifiedAt: b.verifiedAt })),
              latestBuildId: latest?.buildId,
            }
          : { target, status: "preparing", screens: [] };
        return latency(info, 0);
      },
    },

    code: {
      async getTree(pid) {
        const db = getDb();
        project(db, pid);
        const root: CodeTreeNode[] = [];
        for (const path of Object.keys(db.code[pid] ?? {}).sort()) {
          const parts = path.split("/");
          let level = root;
          parts.forEach((part, i) => {
            const p = parts.slice(0, i + 1).join("/");
            let node = level.find((n) => n.name === part);
            if (!node) {
              node = i === parts.length - 1 ? { path: p, name: part, kind: "file" } : { path: p, name: part, kind: "dir", children: [] };
              level.push(node);
            }
            level = node.children ?? [];
          });
        }
        const sort = (nodes: CodeTreeNode[]) => {
          nodes.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
          nodes.forEach((n) => n.children && sort(n.children));
        };
        sort(root);
        return latency(root, 0);
      },
      async getFile(pid, path) {
        const db = getDb();
        project(db, pid);
        const f = db.code[pid]?.[path];
        if (!f) throw new ServiceError("not_found", "File not found");
        return latency(f, 0);
      },
    },

    github: {
      async getConnection() {
        const db = getDb();
        return latency({ connected: db.github.connected, accountLogin: db.github.login, installationId: db.github.installationId });
      },
      async connect() {
        // SIMULATED GitHub App authorization — no GitHub account is contacted.
        const db = getDb();
        db.github.connected = true;
        db.github.login = "siam-digital-studio";
        db.github.installationId = "mock-installation-1";
        persist();
        return latency({ connected: true, accountLogin: db.github.login, installationId: db.github.installationId }, 900);
      },
      async listRepositories() {
        const db = getDb();
        if (!db.github.connected) throw new ServiceError("permission", "Connect GitHub first");
        return latency(db.github.repositories);
      },
      async createRepository(name) {
        const db = getDb();
        if (!db.github.connected) throw new ServiceError("permission", "Connect GitHub first");
        if (!repoNamePattern.test(name)) throw new ServiceError("validation", "Invalid repository name", { fieldErrors: { name: "invalid" } });
        if (db.github.repositories.some((r) => r.name === name)) throw new ServiceError("conflict", "Repository already exists");
        const owner = db.github.login!;
        const repo = { id: `gh_${name}`, owner, name, fullName: `${owner}/${name}`, url: `https://github.com/${owner}/${name}`, private: true, empty: true, accessible: true };
        db.github.repositories.push(repo);
        persist();
        return latency(repo, 500);
      },
      async validateRepository(repositoryId, role, appName) {
        const db = getDb();
        const r = db.github.repositories.find((x) => x.id === repositoryId);
        const checks = [
          { id: "accessible" as const, passed: Boolean(r?.accessible) },
          { id: "private" as const, passed: Boolean(r?.private) },
          { id: "empty" as const, passed: Boolean(r?.empty) },
          ...(role === "iso_deliverables" ? [{ id: "naming" as const, passed: Boolean(r && appName && r.name === `${appName}${ISO_SUFFIX}`) }] : []),
        ];
        return latency({ ok: checks.every((c) => c.passed), checks }, 400);
      },
    },



    handoff: {
      async get(pid) {
        const db = getDb();
        project(db, pid);
        return latency(db.handoff[pid], 0);
      },
    },

    attention: {
      async list() {
        guardOnline();
        return latency(attentionItems(getDb()), 0);
      },
      subscribe(listener) {
        return subscribeDb((e) => {
          if (["projects.changed", "question.updated", "review.updated", "db.reloaded"].includes(e.type)) listener();
        });
      },
    },

    waiting: {
      async list() {
        guardOnline();
        return latency(waitingItems(getDb()), 0);
      },
      subscribe(listener) {
        return subscribeDb((e) => {
          if (["projects.changed", "question.updated", "review.updated", "db.reloaded"].includes(e.type)) listener();
        });
      },
      async answer(item, text) {
        const db = getDb();
        const q = item.question?.id ? db.questions[item.question.id] : undefined;
        if (!q || q.status !== "open") throw new ServiceError("conflict", "This question is no longer open");
        if (!text.trim()) throw new ServiceError("validation", "Answer is required", { fieldErrors: { answer: "required" } });
        q.answer = { value: answerValue(q, text), attachmentIds: [], answeredBy: me(db), answeredAt: nowIso() };
        q.status = "answered";
        q.updatedAt = nowIso();
        emit({ type: "question.updated", projectId: q.projectId, questionId: q.id });
        emit({ type: "projects.changed" });
        persist();
        await latency(null);
      },
    },

    platformAgents: {
      get: () => latency(mockPlatformAgents(), 150),
      async message(name, text) {
        const db = getDb();
        if (!orgCapabilities(db).includes("report.read")) throw new ServiceError("permission", "Only a platform owner can message a platform agent");
        const body = text.trim();
        if (!body || body.length > 4000) throw new ServiceError("validation", "A message is 1 to 4000 characters", { fieldErrors: { text: "1 to 4000 characters" } });
        if (!mockPlatformAgents().agents.some((a) => a.name === name && a.state !== "no_session")) throw new ServiceError("not_found", `No active platform agent named ${name}`);
        return latency({ id: `msg_${Date.now()}`, agent: name, text: body, sentAt: nowIso() }, 150);
      },
    },
    spend: {
      async get() {
        const db = getDb();
        if (!orgCapabilities(db).includes("spend.view")) throw new ServiceError("permission", "Only a platform owner can see spend");
        return latency(mockSpend(), 150);
      },
    },
    decisions: {
      async list(orgId) {
        const db = getDb();
        if (orgId !== db.organization.id) throw new ServiceError("not_found", "Organization not found");
        if (!orgCapabilities(db).includes("org.manage")) throw new ServiceError("permission", "Only an organization admin can see decisions");
        return latency(mockDecisions(db.organization), 150);
      },
    },
    goals: {
      async list() {
        const db = getDb();
        if (!orgCapabilities(db).includes("report.read")) throw new ServiceError("permission", "Only a platform owner can see the goals");
        return latency(mockGoals(), 150);
      },
      async judge(goalKey, position, verdict, note) {
        const db = getDb();
        if (!orgCapabilities(db).includes("report.read")) throw new ServiceError("permission", "Only a platform owner can judge evidence");
        if (verdict === "rejected" && !note?.trim()) throw new ServiceError("validation", "A rejection needs a note", { fieldErrors: { note: "Say why" } });
        return latency(judgeMockGoal(goalKey, position, verdict, note?.trim() || null), 150);
      },
    },
    report: {
      async get() {
        const db = getDb();
        if (!orgCapabilities(db).includes("report.read")) throw new ServiceError("permission", "Only a platform owner can open the report");
        return latency(mockReport(), 150);
      },
    },
    costs: {
      async get(orgId, range) {
        const db = getDb();
        // Same rule as Org Brain: only an admin of this organization, and only its own runs.
        requireOrgAdmin(db, orgId);
        return latency(mockCostReport(db, range?.since, new Date()), 200);
      },
    },
    delegates: {
      async list() {
        guardOnline();
        const db = getDb();
        const admin = orgCapabilities(db).includes("org.manage");
        const list = delegates(db)
          .filter((a) => admin || a.owner?.id === me(db))
          .map((a) => ({ ...a, grants: a.grants.map((g) => ({ ...g, excludedPersonOnly: excludedPersonOnly(db, g) })) }));
        return latency(clone(list), 150);
      },
      async register(name) {
        guardOnline();
        const db = getDb();
        if (!name.trim()) throw new ServiceError("validation", "Give the delegate agent a name", { fieldErrors: { name: "required" } });
        const user = db.users.find((u) => u.id === me(db))!;
        const agent: DelegateAgent = {
          id: nextId("dag"),
          name: name.trim(),
          owner: { id: user.id, name: user.name },
          disabled: false,
          createdAt: nowIso(),
          grants: [],
          decisions: [],
        };
        delegates(db).push(agent);
        flush();
        return latency({ agent: clone(agent), key: newDelegateKey() }, 200);
      },
      async newKey(agentId) {
        guardOnline();
        const db = getDb();
        const agent = delegate(db, agentId);
        if (agent.owner?.id !== me(db)) throw new ServiceError("permission", "Only the person who registered this delegate agent can issue its keys");
        if (agent.disabled) throw new ServiceError("conflict", "This delegate agent is disabled");
        return latency({ key: newDelegateKey() }, 200);
      },
      // As Org Brain (owner, 19 Dec 2026): every action, per named step; a person-only step's gate decisions
      // are not eligible, and finishing a setup only for new projects.
      async delegable(agentId, scope) {
        guardOnline();
        const db = getDb();
        const agent = delegate(db, agentId);
        if (agent.owner?.id !== me(db)) throw new ServiceError("not_found", "You can delegate only to an agent you registered");
        if (agent.disabled) throw new ServiceError("conflict", "This agent is disabled");
        const p = scope.project === "new" ? null : project(db, scope.project);
        const marked = p ? personOnlyOf(db, p.id) : [];
        const options: DelegableOption[] = DELEGATE_ACTIONS.flatMap((action): DelegableOption[] => {
          if ((NEW_PROJECT_ACTIONS as readonly string[]).includes(action))
            return [p ? { action, step: null, eligible: false, reason: `${action} only for new projects: a project being set up does not exist yet` } : { action, step: null, eligible: true, reason: null }];
          if (p && scope.steps.length)
            return scope.steps.map((step) =>
              (GATE_DECISION_ACTIONS as readonly string[]).includes(action) && marked.includes(step)
                ? { action, step, eligible: false, reason: "decided by a person only" }
                : { action, step, eligible: true, reason: null },
            );
          return [{ action, step: null, eligible: true, reason: null }];
        });
        return latency(options, 150);
      },
      async grant(agentId, input) {
        guardOnline();
        const db = getDb();
        const agent = delegate(db, agentId);
        if (agent.owner?.id !== me(db)) throw new ServiceError("permission", "You can only give grants to a delegate agent you registered");
        if (agent.disabled) throw new ServiceError("conflict", "This delegate agent is disabled");
        if (!input.actions.length) throw new ServiceError("validation", "Choose at least one decision", { fieldErrors: { actions: "required" } });
        if (!(new Date(input.expiresAt).getTime() > Date.now())) throw new ServiceError("validation", "The expiry must be in the future", { fieldErrors: { expiresAt: "past" } });
        if (input.project !== "new" && input.actions.includes("project.create"))
          throw new ServiceError("validation", "Finishing a project's setup can be given only for new projects", { fieldErrors: { actions: "new_projects_only" } });
        const p = input.project === "new" ? null : project(db, input.project);
        if (p && input.steps.length && input.actions.some((a) => (GATE_DECISION_ACTIONS as readonly string[]).includes(a))) {
          const marked = personOnlyOf(db, p.id).filter((s) => input.steps.includes(s));
          if (marked.length) throw new ServiceError("validation", `A person must decide ${marked.join(", ")} on ${p.id}: marked "decided by a person only".`);
        }
        const grant: DelegateGrant = {
          id: nextId("dgr"),
          project: p ? { id: p.id, name: p.name } : null,
          newProjects: input.project === "new",
          steps: [...input.steps],
          actions: [...input.actions],
          expiresAt: input.expiresAt,
          createdAt: nowIso(),
          revokedAt: null,
          excludedPersonOnly: [],
        };
        agent.grants.push(grant);
        flush();
        return latency(clone({ ...grant, excludedPersonOnly: excludedPersonOnly(db, grant) }), 200);
      },
      async revoke(grantId) {
        guardOnline();
        const db = getDb();
        const agent = delegates(db).find((a) => a.grants.some((g) => g.id === grantId));
        const grant = agent && delegate(db, agent.id).grants.find((g) => g.id === grantId);
        if (!grant) throw new ServiceError("not_found", "Grant not found");
        grant.revokedAt ??= nowIso();
        flush();
        await latency(undefined, 150);
      },
      async disable(agentId) {
        guardOnline();
        const db = getDb();
        const agent = delegate(db, agentId);
        agent.disabled = true;
        flush();
        await latency(undefined, 150);
      },
    },
    delegationControls: {
      async pause(orgId) {
        guardOnline();
        const db = getDb();
        if (orgId !== db.organization.id) throw new ServiceError("not_found", "There is no such organization.");
        return latency(pauseView(db), 120);
      },
      async setPaused(orgId, paused) {
        guardOnline();
        const db = getDb();
        if (orgId !== db.organization.id) throw new ServiceError("not_found", "There is no such organization.");
        if (!orgCapabilities(db).includes("org.manage")) throw new ServiceError("permission", "Only an organization admin or the platform owner can pause or resume delegate agents.");
        if ((db.delegationPause?.paused ?? false) !== paused) {
          const user = db.users.find((u) => u.id === me(db));
          db.delegationPause = { paused, by: user ? { id: user.id, name: user.name } : null, at: nowIso() };
          flush();
        }
        return latency(pauseView(db), 200);
      },
      async personOnly(pid) {
        const db = getDb();
        project(db, pid);
        return latency({ project: pid, steps: [...personOnlyOf(db, pid)], known: true, mayChange: capabilities(db, pid).includes("project.manage") } satisfies PersonOnlySteps, 120);
      },
      async setPersonOnly(pid, step, on) {
        const db = getDb();
        project(db, pid);
        if (!capabilities(db, pid).includes("project.manage")) throw new ServiceError("permission", "Only someone who may change this project's approvers can mark its steps.");
        const marked = personOnlyOf(db, pid).filter((s) => s !== step);
        db.personOnly = { ...db.personOnly, [pid]: STAGE_KEYS.filter((s) => (s === step ? on : marked.includes(s))) };
        flush();
        return latency({ project: pid, steps: [...db.personOnly[pid]], known: true, mayChange: true } satisfies PersonOnlySteps, 200);
      },
    },
    system: {
      getConnectionState: () => connectionState,
      subscribeConnection(listener) {
        connectionListeners.add(listener);
        return () => connectionListeners.delete(listener);
      },
    },

    localization: {
      getLocale() {
        try {
          const v = window.localStorage.getItem("wewebplus.locale");
          return v === "th" ? "th" : "en";
        } catch {
          return "en";
        }
      },
      setLocale(locale: Locale) {
        try {
          window.localStorage.setItem("wewebplus.locale", locale);
        } catch {
          /* ignore */
        }
      },
      supportedLocales: () => ["en", "th"],
    },
  };
}

export type { Question };
