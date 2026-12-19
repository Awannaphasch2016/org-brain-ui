/**
 * Org Brain's `/web` answers (docs/frontend/web-api.md §1–§5) → the web's domain types.
 *
 * Org Brain's web API is Slack's conversation in JSON: a project is its steps, its messages
 * and its gate cards. The web's richer services (stages, questions, reviews, attention) are
 * built here from those answers, so the pages need no change. Pure functions only.
 */
import {
  STAGE_KEYS,
  type AnswerValue,
  type ApprovalPolicy,
  type AttentionItem,
  type CurrentSession,
  type JobRole,
  type Message,
  type MessageKind,
  type PreviewInfo,
  type Project,
  type ProjectMember,
  type ProjectStatus,
  type ProjectSummary,
  type Question,
  type QuestionType,
  type Review,
  type ReviewStatus,
  type StageKey,
  type StageState,
  type StageView,
  type User,
  type VerificationOutcome,
  type WorkspaceTab,
} from "@/domain/types";

// ---------------------------------------------------------------------------
// Wire shapes
// ---------------------------------------------------------------------------

export type WireMe = {
  user: { id: string; name: string; email: string; initials?: string };
  organizations: {
    id: string;
    name: string;
    jobRole?: JobRole | string;
    hasSlack?: boolean;
  }[];
  activeOrganizationId: string;
  capabilities: string[];
};

export type WireProjectListItem = {
  id: string;
  name: string;
  description?: string;
  status: string;
  currentStep: StageKey;
  pendingForMe?: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export type WireWaiting = {
  id: string;
  kind: "approval" | "question";
  projectId: string;
  projectName: string;
  step: StageKey;
  summary: string;
  activityAt: string;
};

export type WireProjectList = {
  projects: WireProjectListItem[];
  waitingOnYou?: WireWaiting[];
};

export type WireStep = {
  key: StageKey;
  stage?: string;
  title?: string;
  state: "waiting" | "active" | "in_review" | "recording" | "recording_blocked" | "approved" | "needs_review" | "rejected";
  round?: number;
  /** Review rounds within the step: 2 after one Request revision (org-brain #514). */
  reviewRound?: number;
  blockedReason?: string;
  document?: { path: string; name: string };
  approvedAt?: string | null;
  card?: { id: string; pullRequest: number; headSha: string; postedAt: string };
  approvers?: { userId: string; name: string }[];
  canDecide?: boolean;
  preview?: {
    url: string;
    buildId: string;
    builds: { buildId: string; url: string; verifiedAt: string }[];
  };
};

export type WireProjectView = {
  id: string;
  name: string;
  description?: string;
  workflow?: string;
  repository?: string;
  status: string;
  currentStep: StageKey;
  steps: WireStep[];
  capabilities?: string[];
  createdAt?: string;
  updatedAt?: string;
  /** The default rule, for steps without their own (web-api.md §3, D6). */
  approvalPolicy?: ApprovalPolicy;
  /** Only the steps whose rule differs from the default. */
  stagePolicies?: Partial<Record<StageKey, ApprovalPolicy>>;
};

/** A step's rule: `stagePolicies[step]`, else `approvalPolicy`, else "any". */
export function policyOf(view: WireProjectView, key: StageKey): ApprovalPolicy {
  return view.stagePolicies?.[key] ?? view.approvalPolicy ?? "any";
}

export type WireQuestion = {
  id: string;
  prompt: string;
  type: "free_text" | "single_choice" | "multi_choice" | "yes_no";
  options?: { id: string; label: string; description?: string; verdict?: "recommended" | "good_if" | "not_recommended"; warning?: string }[];
  recommendedOptionId?: string;
  assigneeIds?: string[];
  status: "open" | "answered" | "closed" | string;
  answer?: {
    text?: string;
    optionIds?: string[];
    answeredBy: string;
    answeredByName?: string;
    answeredAt: string;
  };
};

export type WireMessage = {
  id: string;
  /** `run_messages.seq`: only increases; the `after` cursor of GET /messages (#118). */
  seq?: number;
  /** null on some replies (#104): the adapter files them under the step they were sent in. */
  step: StageKey | null;
  channel?: "web" | "slack";
  author: { kind: "agent" | "user" | "system"; userId?: string; name: string };
  kind: "text" | "status" | "question" | "card" | "reply" | "event";
  body: string;
  createdAt: string;
  questionId?: string;
  cardId?: string;
  /** The question itself, on `kind: "question"` (web-api.md §2). */
  question?: WireQuestion;
  /** On replies with files (org-brain #513): name and path; url and size when Org Brain sends them. */
  files?: { name: string; path: string; url?: string; size?: number }[];
};

/**
 * A step's open card (`steps[k].card`, #107) shows in its conversation even when no card message
 * names it: the step's latest card message without an id takes it, or the card gets a message of
 * its own at the time it was posted.
 */
export function withOpenCards(messages: WireMessage[], steps: Pick<WireStep, "key" | "card">[]): WireMessage[] {
  const out = [...messages];
  for (const step of steps) {
    const card = step.card;
    if (!card?.id || out.some((m) => m.cardId === card.id)) continue;
    const unnamed = out.filter((m) => m.kind === "card" && !m.cardId && m.step === step.key).at(-1);
    if (unnamed) {
      out[out.indexOf(unnamed)] = { ...unnamed, cardId: card.id };
      continue;
    }
    const at = card.postedAt ?? out.filter((m) => m.step === step.key).at(-1)?.createdAt ?? NO_DATE;
    const i = out.findIndex((m) => (m.createdAt ?? "") > at);
    const msg: WireMessage = { id: `card-${card.id}`, step: step.key, author: { kind: "agent", name: "" }, kind: "card", body: "", createdAt: at, cardId: card.id };
    out.splice(i < 0 ? out.length : i, 0, msg);
  }
  return out;
}

/**
 * Agent questions (web-api.md §2; the step runner's too, org-brain #506/#508): the option labelled
 * "(Recommended)" is the suggestion when Org Brain names none, and an open question counts as
 * answered once someone replies after it in the same step, since the reply is what answers it.
 */
export function withAgentQuestions(messages: WireMessage[]): WireMessage[] {
  // Each reply answers the oldest question of its step still waiting (#111): the step runner asks
  // one question at a time, and a batch is answered in order. Any status but answered or closed waits.
  // #159: a question is armed once the run's `waiting` status event follows it; a later status event
  // that is not `waiting` (running, done, decision…) means the run moved past it, answered or not, so
  // it stops waiting and no later reply is taken as its answer (a restart message, for one).
  const waiting = new Map<string, number[]>();
  const pending = new Map<string, number[]>();
  const answers = new Map<number, WireMessage>();
  const movedOn = new Set<number>();
  messages.forEach((m, i) => {
    const step = m.step ?? "";
    if (m.kind === "question" && m.question && m.question.status !== "answered" && m.question.status !== "closed") {
      waiting.set(step, [...(waiting.get(step) ?? []), i]);
      pending.set(step, [...(pending.get(step) ?? []), i]);
    } else if (m.kind === "event") {
      const state = m.body.trim().toLowerCase();
      if (state === "waiting") pending.set(step, []);
      else if (state) {
        const armed = (waiting.get(step) ?? []).filter((q) => !(pending.get(step) ?? []).includes(q));
        for (const q of armed) movedOn.add(q);
        waiting.set(step, (waiting.get(step) ?? []).filter((q) => !armed.includes(q)));
      }
    } else if (isReply(m)) {
      const queue = waiting.get(step);
      const q = queue?.shift();
      if (q !== undefined) {
        answers.set(q, m);
        pending.set(step, (pending.get(step) ?? []).filter((x) => x !== q));
      }
    }
  });
  return messages.map((m, i) => {
    if (m.kind !== "question" || !m.question) return m;
    const q = m.question;
    const options = q.options ?? [];
    const recommended = q.recommendedOptionId ? undefined : options.find((o) => /\(recommended\)/i.test(o.label));
    const reply = answers.get(i);
    if (movedOn.has(i)) return { ...m, questionId: m.questionId ?? q.id, question: { ...q, ...(recommended && { recommendedOptionId: recommended.id }), status: "closed" as const } };
    if (!recommended && !reply) return m;
    const chosen = reply && options.find((o) => o.label === reply.body.trim());
    const question: WireQuestion = {
      ...q,
      ...(recommended && { recommendedOptionId: recommended.id }),
      ...(reply && {
        status: "answered" as const,
        answer: {
          ...(chosen ? { optionIds: [chosen.id] } : { text: reply.body }),
          answeredBy: reply.author.userId ?? "",
          ...(reply.author.name && { answeredByName: reply.author.name }),
          answeredAt: reply.createdAt,
        },
      }),
    };
    return { ...m, questionId: m.questionId ?? q.id, question };
  });
}

/**
 * #159: a question answered before Org Brain stored Slack answers as replies (org-brain #617) has no
 * reply row, so it would stay open, with its answer controls live. withAgentQuestions closes one the
 * run moved past (its status events); this closes one whose step is over, a later step running.
 */
export function withMovedOnQuestions(messages: WireMessage[], run: { step: string; state?: string; status?: string; since?: string; startedAt?: string } | null | undefined): WireMessage[] {
  if (!run) return messages;
  const runIdx = STAGE_KEYS.indexOf(run.step as StageKey);
  if (runIdx < 0) return messages;
  return messages.map((m) => {
    const q = m.question;
    if (m.kind !== "question" || !q || q.status === "answered" || q.status === "closed" || !m.step) return m;
    const idx = STAGE_KEYS.indexOf(m.step);
    return idx < runIdx ? { ...m, question: { ...q, status: "closed" as const } } : m;
  });
}

/** A person's message: a reply, or text a person wrote. */
export const isReply = (m: WireMessage) => m.kind === "reply" || (m.kind === "text" && m.author.kind === "user");

/**
 * Author names (#111): a reply recorded with a raw id (`slack:T…:U…`) as its name shows the name of
 * the member with that id, from the steps' approvers, or no name at all.
 */
export function withAuthorNames(messages: WireMessage[], steps: Pick<WireStep, "approvers">[]): WireMessage[] {
  const names = new Map<string, string>();
  for (const s of steps) for (const a of s.approvers ?? []) if (a.name) names.set(a.userId, a.name);
  const raw = (n: string) => /^slack:|^user_|^U[A-Z0-9]{6,}$/.test(n);
  return messages.map((m) => {
    if (m.author.kind !== "user" && m.kind !== "reply") return m;
    const known = names.get(m.author.userId ?? "") ?? names.get(m.author.name);
    if (known) return { ...m, author: { ...m.author, name: known } };
    return raw(m.author.name) ? { ...m, author: { ...m.author, name: "" } } : m;
  });
}

export type WireCard = {
  id: string;
  stage?: string;
  step: StageKey;
  state: "open" | "decided" | "replaced";
  decision: string | null;
  pullRequest: number;
  headSha: string;
  postedAt: string;
  summary: string;
  /** `text` on an open card (org-brain #514): the document at the card's commit, up to 500 KB. */
  document?: { path: string; title: string; url: string; text?: string };
  links?: { label: string; url: string }[];
  readiness: {
    state: "running" | "passed" | "failed";
    passed: number;
    total: number;
    checks: {
      name: string;
      label: string;
      status: "passed" | "running" | "failed";
      url?: string;
    }[];
  } | null;
  openItems?: { id: string; text: string; dueBy: StageKey }[];
  canApprove: boolean;
  approveBlockedBy: "checks" | "open_items" | null;
  newestCardId?: string;
  defects?: {
    id: string;
    severity: "critical" | "major" | "minor";
    title: string;
  }[];
  independentReview?: boolean;
  revisionNotDelivered?: boolean;
  /** org-brain #504: approvals so far on an open card. */
  approvals?: { userId: string; at: string }[];
};

// ---------------------------------------------------------------------------
// Session and projects
// ---------------------------------------------------------------------------

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const isStageKey = (k: string): k is StageKey => (STAGE_KEYS as readonly string[]).includes(k);

/** The organization the web works in: the one chosen in this browser while the person belongs to it, else Org Brain's active one. */
export const workingOrganization = (me: WireMe, chosen: string | null) => (chosen && me.organizations.some((o) => o.id === chosen) ? chosen : me.activeOrganizationId);

export function toSession(me: WireMe, chosen: string | null = null): CurrentSession {
  const orgId = workingOrganization(me, chosen);
  const org = me.organizations.find((o) => o.id === orgId) ?? me.organizations[0];
  // Org Brain sends the key (pm, sa, ae, dev); older answers sent the label. Read either (#211).
  const jobRole = org?.jobRole ? (["PM", "SA", "AE", "Dev"] as JobRole[]).find((r) => r.toLowerCase() === String(org.jobRole).toLowerCase()) : undefined;
  return {
    organization: {
      id: orgId,
      name: org?.name ?? "",
      hasSlack: org?.hasSlack ?? true,
    },
    user: {
      id: me.user.id,
      name: me.user.name,
      email: me.user.email,
      initials: me.user.initials ?? initialsOf(me.user.name),
      jobRole,
    },
    ...(me.organizations.length > 1 && { organizations: me.organizations.map((o) => ({ id: o.id, name: o.name, hasSlack: o.hasSlack ?? true })) }),
    capabilities: me.capabilities.filter((c): c is CurrentSession["capabilities"][number] => c === "project.create" || c === "org.manage" || c === "spend.view" || c === "report.read"),
  };
}

const PROJECT_STATUS: Record<string, ProjectStatus> = {
  setting_up: "running",
  running: "running",
  waiting_for_human: "waiting_for_human",
  in_review: "in_review",
  recording: "recording",
  completed: "completed",
  rejected: "rejected",
  failed: "failed",
  cancelled: "cancelled",
};

/** An unrecognised status is `unknown`, not `running`: the app never guesses a state it was not told. */
export const toProjectStatus = (s: string): ProjectStatus => PROJECT_STATUS[s] ?? "unknown";

/**
 * Org Brain sends `null` for some dates and names on older projects (#102); the web sorts and
 * formats them as strings, so a missing one falls back instead of crashing the page.
 */
const NO_DATE = "1970-01-01T00:00:00.000Z";
const dateOr = (...candidates: (string | null | undefined)[]) => candidates.find((c): c is string => typeof c === "string" && c.length > 0) ?? NO_DATE;

export function toSummary(p: WireProjectListItem): ProjectSummary {
  const createdAt = dateOr(p.createdAt, p.updatedAt);
  return {
    id: p.id,
    name: p.name ?? p.id,
    description: p.description ?? undefined,
    status: toProjectStatus(p.status),
    currentStage: isStageKey(p.currentStep) ? p.currentStep : "tor",
    createdAt,
    updatedAt: dateOr(p.updatedAt, createdAt),
    pendingForMe: p.pendingForMe ?? 0,
  };
}

export function toAttention(w: WireWaiting): AttentionItem {
  return {
    id: `${w.kind}:${w.id}`,
    kind: w.kind,
    targetId: w.id,
    projectId: w.projectId,
    projectName: w.projectName ?? w.projectId,
    stage: w.step,
    summary: w.summary ?? "",
    state: "unanswered",
    activityAt: dateOr(w.activityAt),
  };
}

/** One step of the project view → the web's StageState (D11 recording, D12 round and needs-review). */
export function toStageState(step: WireStep, index: number, at: string, currentStep?: StageKey): StageState {
  // The current step is open even while it waits to start (#113): its page has the reply box, so "continue" starts it.
  const status: StageState["status"] =
    step.state === "approved" ? "completed" : step.state === "waiting" && step.key !== currentStep ? "locked" : "active";
  return {
    key: step.key,
    number: index + 1,
    status,
    ...(step.approvedAt && { completedAt: step.approvedAt }),
    ...(step.state === "recording" && {
      recording: { state: "recording" as const, since: step.approvedAt ?? at },
    }),
    ...(step.state === "recording_blocked" && {
      recording: {
        state: "blocked" as const,
        since: step.approvedAt ?? at,
        reason: step.blockedReason,
      },
    }),
    ...(step.round && step.round > 1 && { round: step.round }),
    ...(step.state === "needs_review" && { needsReview: true }),
  };
}

/** The ten steps in order; a step Org Brain doesn't send stays locked. */
function orderedSteps(view: WireProjectView): WireStep[] {
  const byKey = new Map(view.steps.map((s) => [s.key, s]));
  return STAGE_KEYS.map((key) => byKey.get(key) ?? { key, state: "waiting" as const });
}

/**
 * Org Brain has no document, input or code routes yet (#95): each card links to its document
 * on GitHub. Build, Testing and UAT show the Preview tab once Org Brain sends `steps[].preview`.
 */
const PREVIEW_STEPS: StageKey[] = ["bld", "tst", "uat"];

function tabsOf(s: WireStep): WorkspaceTab[] {
  return PREVIEW_STEPS.includes(s.key) && s.preview?.url ? ["preview"] : [];
}

export function toStages(view: WireProjectView): StageView[] {
  const at = view.updatedAt ?? new Date().toISOString();
  return orderedSteps(view).map((s, i) => ({
    ...toStageState(s, i, at, view.currentStep),
    tabs: tabsOf(s),
  }));
}

/**
 * The preview from `steps[].preview` (org-brain #501): `builds` lists every verified build,
 * oldest first. Without `buildId` the newest verified build is shown; Build's own open card
 * preview counts as a newer build in progress.
 */
export function toPreview(view: WireProjectView, buildId?: string): PreviewInfo {
  const steps = view.steps.filter((s) => PREVIEW_STEPS.includes(s.key) && s.preview?.url);
  const builds = steps.reduce<NonNullable<WireStep["preview"]>["builds"]>((all, s) => (s.preview!.builds?.length ?? 0) > all.length ? s.preview!.builds! : all, []);
  const latest = builds[builds.length - 1];
  const bld = steps.find((s) => s.key === "bld");
  const building = bld?.state === "active" || bld?.state === "in_review" || bld?.state === "recording" ? bld.preview : undefined;
  const chosen = (buildId && builds.find((b) => b.buildId === buildId)) || latest;
  // A finished project shows its live site: each build's own Vercel address sits behind Vercel's
  // sign-in, which will not load inside this page (owner, 17 Dec). Older builds keep their own address.
  const finished = view.steps.length > 0 && view.steps.every((s) => s.state === "approved");
  const liveUrl = finished && chosen === latest && chosen?.url ? liveSiteOf(chosen.url) : undefined;
  const url = liveUrl ?? chosen?.url ?? building?.url;
  const origin = url ? safeOrigin(url) : undefined;
  return {
    target: "application",
    status: url ? "ready" : "preparing",
    buildId: chosen?.buildId ?? building?.buildId,
    url,
    origin,
    verifiedAt: chosen?.verifiedAt,
    // Org Brain names no screens; the app's start page is the one screen.
    screens: [{ id: "home", name: "Home", path: "/" }],
    newerBuildInProgress: !!chosen && !!building && !builds.some((b) => b.buildId === building.buildId),
    builds: builds.map((b) => ({ buildId: b.buildId, verifiedAt: b.verifiedAt })),
    latestBuildId: latest?.buildId,
    live: !!liveUrl,
  };
}

/**
 * Vercel names a deployment `<project>-<9-character id>-<team>.vercel.app` and serves the project's
 * production site at `<project>.vercel.app`. Any other address is left alone.
 */
export function liveSiteOf(url: string): string | undefined {
  try {
    const u = new URL(url);
    const m = /^(.+)-[a-z0-9]{9}-[a-z0-9-]+\.vercel\.app$/.exec(u.hostname);
    return m ? `${u.protocol}//${m[1]}.vercel.app${u.pathname}` : undefined;
  } catch {
    return undefined;
  }
}

function safeOrigin(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

export function toMembers(view: WireProjectView): ProjectMember[] {
  const members = new Map<string, StageKey[]>();
  for (const s of view.steps) for (const a of s.approvers ?? []) members.set(a.userId, [...(members.get(a.userId) ?? []), s.key]);
  return [...members].map(([userId, approverFor]) => ({
    userId,
    roleId: "",
    approverFor,
  }));
}

/** People named on the project's steps, for showing names (the web has no organization user list on Org Brain). */
export function toUsers(view: WireProjectView): User[] {
  const users = new Map<string, User>();
  for (const s of view.steps)
    for (const a of s.approvers ?? [])
      users.set(a.userId, {
        id: a.userId,
        name: a.name,
        email: "",
        initials: initialsOf(a.name),
      });
  return [...users.values()];
}

export function toProject(view: WireProjectView, summary?: ProjectSummary): Project {
  const at = view.updatedAt ?? summary?.updatedAt ?? new Date().toISOString();
  const [owner = "", name = ""] = (view.repository ?? "").split("/");
  const repo = {
    id: view.repository ?? "",
    owner,
    name,
    fullName: view.repository ?? "",
    url: view.repository ? `https://github.com/${view.repository}` : "",
    private: true,
  };
  const stageApprovers: Partial<Record<StageKey, string[]>> = {};
  const stagePolicies: Partial<Record<StageKey, ApprovalPolicy>> = {};
  for (const s of view.steps) {
    stageApprovers[s.key] = (s.approvers ?? []).map((a) => a.userId);
    const own = view.stagePolicies?.[s.key];
    if (own) stagePolicies[s.key] = own;
  }
  return {
    id: view.id,
    name: view.name ?? summary?.name ?? view.id,
    description: view.description ?? summary?.description,
    // A current step that hasn't started waits for someone to say "continue" (#113), not for the AI.
    status:
      toProjectStatus(view.status) === "running" && view.steps.find((s) => s.key === view.currentStep)?.state === "waiting"
        ? "waiting_for_human"
        : toProjectStatus(view.status),
    currentStage: isStageKey(view.currentStep) ? view.currentStep : "tor",
    createdAt: view.createdAt ?? summary?.createdAt ?? at,
    updatedAt: at,
    pendingForMe: summary?.pendingForMe ?? 0,
    members: toMembers(view),
    repositories: { application: repo, isoDeliverables: repo },
    approvalPolicy: view.approvalPolicy ?? "any",
    stagePolicies,
    stageApprovers,
    stages: orderedSteps(view).map((s, i) => toStageState(s, i, at, view.currentStep)),
  };
}

// ---------------------------------------------------------------------------
// Conversation and questions
// ---------------------------------------------------------------------------

const MESSAGE_KIND: Record<string, MessageKind> = {
  text: "text",
  reply: "text",
  status: "status",
  question: "question",
  card: "review",
};

/** A message the conversation shows, or null for `kind: "event"` (web-api.md §5). */
export function toMessage(projectId: string, m: WireMessage): Message | null {
  const kind = MESSAGE_KIND[m.kind];
  if (!kind) return null;
  const questionId = m.questionId ?? m.question?.id;
  return {
    id: m.id,
    projectId,
    stage: m.step ?? "tor",
    kind,
    // The web keeps "system" status lines for warnings; Org Brain's system lines are ordinary progress.
    author:
      // A reply is always a person's (#107), even when Org Brain sends no user id for it.
      m.author.kind === "user" || m.kind === "reply"
        ? { type: "user", userId: m.author.userId ?? "", ...(m.author.name && { name: m.author.name }) }
        : m.author.kind === "agent" || (m.author.kind === "system" && kind === "status")
          ? { type: "ai" }
          : { type: "system" },
    content: m.body,
    createdAt: dateOr(m.createdAt),
    streaming: false,
    references: [],
    ...(kind === "question" && questionId && { questionIds: [questionId] }),
    ...(kind === "review" && m.cardId && { reviewId: m.cardId }),
    ...(m.files?.length && {
      files: m.files.map((f) => ({
        name: f.name,
        path: f.path,
        url: f.url,
        size: f.size,
      })),
    }),
  };
}

const QUESTION_TYPE: Record<string, QuestionType> = {
  free_text: "free_text",
  single_choice: "single_choice",
  multi_choice: "multi_choice",
  yes_no: "yes_no",
};

export function toQuestion(projectId: string, m: WireMessage): Question | null {
  const q = m.question;
  const id = q?.id ?? m.questionId;
  if (!id) return null;
  // A question that comes with options is answered by picking one (#107), whatever its type says.
  const named = QUESTION_TYPE[q?.type ?? "free_text"] ?? "free_text";
  // …and one without options is answered in words (#113), whatever its type says.
  const type: QuestionType = q?.options?.length
    ? named === "free_text"
      ? "single_choice"
      : named
    : named === "single_choice" || named === "multi_choice"
      ? "free_text"
      : named;
  const recommended: AnswerValue | undefined = q?.recommendedOptionId
    ? type === "multi_choice"
      ? { type: "multi_choice", optionIds: [q.recommendedOptionId] }
      : { type: "single_choice", optionId: q.recommendedOptionId }
    : undefined;
  const answer = q?.answer
    ? {
        value: (q.answer.optionIds?.length
          ? type === "multi_choice"
            ? {
                type: "multi_choice",
                optionIds: q.answer.optionIds,
                note: q.answer.text,
              }
            : {
                type: "single_choice",
                optionId: q.answer.optionIds[0]!,
                note: q.answer.text,
              }
          : { type: "free_text", text: q.answer.text ?? "" }) as AnswerValue,
        attachmentIds: [],
        answeredBy: q.answer.answeredBy,
        ...(q.answer.answeredByName && { answeredByName: q.answer.answeredByName }),
        answeredAt: q.answer.answeredAt,
      }
    : undefined;
  const prompt = q?.prompt ?? m.body;
  return {
    id,
    projectId,
    stage: m.step ?? "tor",
    type,
    title: prompt.split("\n")[0]!.slice(0, 120),
    prompt,
    references: [],
    options: q?.options,
    recommended,
    allowAttachments: false,
    assigneeIds: q?.assigneeIds ?? [],
    status: q?.status === "answered" || q?.status === "closed" ? q.status : "open",
    answer,
    createdAt: dateOr(m.createdAt),
    updatedAt: dateOr(q?.answer?.answeredAt, m.createdAt),
  };
}

/** An answer, as the reply Org Brain passes to the agent (Slack's thread reply; #95 question 1). */
export function answerText(q: Question, value: AnswerValue): string {
  const label = (id: string) => q.options?.find((o) => o.id === id)?.label ?? id;
  const note = "note" in value && value.note ? `\n\n${value.note}` : "";
  switch (value.type) {
    case "free_text":
      return value.text;
    case "yes_no":
      return `${value.value ? "Yes" : "No"}${note}`;
    case "single_choice":
      return `${label(value.optionId)}${note}`;
    case "multi_choice":
      return `${value.optionIds.map(label).join(", ")}${note}`;
  }
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

const DECISION_STATUS: Record<string, ReviewStatus> = {
  approve: "approved",
  approved: "approved",
  revise: "revision_requested",
  revision_requested: "revision_requested",
  reject: "rejected",
  rejected: "rejected",
  "reject-draft": "draft_rejected",
  draft_rejected: "draft_rejected",
};

const CHECK_OUTCOME: Record<string, VerificationOutcome> = {
  passed: "pass",
  running: "running",
  failed: "fail",
};

export function toReview(projectId: string, card: WireCard, step: WireStep | undefined, policy: ApprovalPolicy = "any"): Review {
  const status: ReviewStatus = card.state === "replaced" ? "superseded" : card.state === "decided" ? (DECISION_STATUS[card.decision ?? ""] ?? "unknown") : "pending";
  const readiness = card.readiness;
  const firstFailed = readiness?.checks.find((c) => c.status === "failed");
  const approveBlockedBy =
    card.approveBlockedBy === "checks" && readiness
      ? readiness.state === "failed"
        ? { reason: "checks_failed" as const, detail: firstFailed?.label ?? "" }
        : {
            reason: "checks_running" as const,
            detail: `${readiness.passed} of ${readiness.total}`,
          }
      : card.approveBlockedBy === "open_items"
        ? {
            reason: "open_items" as const,
            detail: String(card.openItems?.length ?? 0),
          }
        : undefined;
  const facts = [
    ...(card.document
      ? [
          {
            label: "Document",
            value: card.document.title,
            url: card.document.url,
          },
        ]
      : []),
    ...(card.links ?? []).map((l) => ({
      label: l.label,
      value: l.label,
      url: l.url,
    })),
  ];
  return {
    id: card.id,
    projectId,
    stage: card.step,
    kind: card.step === "cls" ? "closure" : "stage",
    round: step?.reviewRound ?? 1,
    status,
    summary: card.summary,
    requiredDocumentIds: [],
    verification: (readiness?.checks ?? []).map((c) => ({
      id: c.name,
      label: c.label,
      outcome: CHECK_OUTCOME[c.status] ?? "info",
      url: c.url,
    })),
    openItems: card.openItems ?? [],
    // A blocked card can't be approved, whatever canApprove says (#122).
    canApprove: card.canApprove && !approveBlockedBy,
    ...(approveBlockedBy && { approveBlockedBy }),
    ...(card.step === "plan" && { allowsRejectDraft: true }),
    ...(card.revisionNotDelivered && { revisionNotDelivered: true }),
    ...(card.independentReview === false && { independentReview: false }),
    changesSinceLastRound: [],
    changedDocumentIds: [],
    ...(facts.length && { facts }),
    ...(card.document?.text && { document: { title: card.document.title, text: card.document.text } }),
    ...(card.defects && { defects: card.defects }),
    policy,
    eligibleReviewerIds: (step?.approvers ?? []).map((a) => a.userId),
    // org-brain #504: the approvals recorded so far on an open card.
    decisions: (card.approvals ?? []).map((a) => ({ userId: a.userId, decision: "approved" as const, decidedAt: a.at })),
    ...(card.newestCardId && { replacedById: card.newestCardId }),
    createdAt: dateOr(card.postedAt),
  };
}
