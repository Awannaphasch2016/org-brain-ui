/**
 * Real backend adapters (integration boundary).
 *
 * These clients implement the same contracts as the mock adapters against a
 * REST + Server-Sent Events API rooted at NEXT_PUBLIC_WEWEBPLUS_API_URL. The
 * endpoint shapes are documented in docs/frontend/service-contracts.md. UI
 * components never import this file directly; select it with
 * NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http.
 */
import type { AccountKey } from "@/domain/account-keys";
import type {
  AgentRun,
  AgentRunStatus,
  GoalJudgment,
  PlatformAgentMessage,
  ConnectionState,
  WaitingItem,
  ConversationEvent,
  CreateProjectInput,
  JobRole,
  Project,
  ProjectAccess,
  ProjectId,
  Question,
  QuestionDraft,
  QuestionId,
  Review,
  ReviewId,
  ReviewStatus,
  ReviewDecisionKind,
  RunId,
  SetupConnections,
  StageKey,
  User,
  OrganizationMember,
} from "@/domain/types";
import type { DecisionOptions, Locale, WeWebPlusServices } from "../contracts";
import { ServiceError, type ServiceErrorCode } from "../errors";
import { newIdempotencyKey } from "../idempotency";
import {
  answerText,
  toAttention,
  toMembers,
  toMessage,
  toProject,
  toQuestion,
  toReview,
  toSession,
  workingOrganization,
  policyOf,
  toPreview,
  withAgentQuestions,
  withMovedOnQuestions,
  withOpenCards,
  withAuthorNames,
  toStages,
  toSummary,
  type WireCard,
  type WireMe,
  type WireMessage,
  type WireProjectList,
  type WireProjectView,
} from "./web-mapping";
import {
  ORG_BRAIN_STEP,
  delegableQuery,
  grantBody,
  keyOf,
  toDelegableOptions,
  toDelegateAgent,
  toDelegateAgents,
  toDelegateGrant,
  toDelegationPause,
  toPersonOnlySteps,
} from "./delegate-mapping";
import { everyWhileVisible } from "@/lib/visible-interval";

/** A person a setup may add to its team (web-api.md §6). */
type WireCandidate = { userId: string; name: string; role: string | null };
const JOB_ROLE: Record<string, JobRole> = {
  pm: "PM",
  sa: "SA",
  ae: "AE",
  dev: "Dev",
};
/** Org Brain stores job roles as keys (pm, sa, ae, dev; #211): send the key, read either form. */
const jobRoleKey = (r: JobRole) => r.toLowerCase();
const fromWireJobRole = (r: unknown): JobRole | undefined => (r == null ? undefined : JOB_ROLE[String(r).toLowerCase()]);
/** org-brain #652 (Hugo): { userId, displayName, jobRole, admin, webSignIn, slackUserId }; the older names are read too. */
type WireOrgMember = Partial<OrganizationMember> & { userId: string; displayName?: string; webSignIn?: boolean; slackUserId?: string | null; jobRole?: string | null };
const toMember = (m: WireOrgMember): OrganizationMember => ({
  userId: m.userId,
  name: m.displayName ?? m.name ?? m.userId,
  ...(m.email ? { email: m.email } : {}),
  jobRole: fromWireJobRole(m.jobRole),
  admin: !!m.admin,
  webConnected: !!(m.webSignIn ?? m.webConnected),
  ...((m.slackUserId ?? m.slackId) ? { slackId: (m.slackUserId ?? m.slackId)! } : {}),
});
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
/** Question drafts are kept in this browser (Org Brain keeps none). */
const DRAFT_KEY = "wewebplus.draft.";
/** The organization chosen in the account menu, for people in more than one (#95). */
const ORG_KEY = "wewebplus.org";

const STATUS_TO_CODE: Record<number, ServiceErrorCode> = {
  400: "validation",
  422: "validation",
  401: "unauthenticated",
  403: "permission",
  404: "not_found",
  409: "conflict",
  503: "unavailable",
};

type ClerkGlobal = {
  loaded?: boolean;
  session?: { getToken(options?: { skipCache?: boolean }): Promise<string | null> } | null;
};
const clerkOf = () => (window as unknown as { Clerk?: ClerkGlobal }).Clerk;

/**
 * Clerk loads after the page's first render, and a page that asks Org Brain at once
 * (Costs) would otherwise send no token and get 401. Waits up to 10 s for it.
 */
async function loadedClerk(): Promise<ClerkGlobal | undefined> {
  for (let waited = 0; waited < 10_000 && !clerkOf()?.loaded; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return clerkOf();
}

/**
 * Straight after sign-in, Clerk can report itself loaded before the new session is active,
 * so the first requests went without a token and got 401 (#147). App pages are signed-in
 * only, so wait up to 3 s for the session.
 */
async function activeSession(clerk: ClerkGlobal | undefined) {
  for (let waited = 0; waited < 3_000 && clerk && !clerk.session; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return clerk?.session ?? undefined;
}

/**
 * The signed-in user's Clerk session token, sent to Org Brain as `Authorization: Bearer`.
 * `fresh` skips Clerk's token cache, for the one retry after a 401.
 */
async function authorization(fresh = false): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  const session = await activeSession(await loadedClerk());
  const token = await session?.getToken(fresh ? { skipCache: true } : undefined).catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Web decision actions (docs/frontend/web-api.md §3). */
type DecisionAction = "approve" | "revise" | "reject" | "reject-draft";

const ACTION_STATUS: Record<DecisionAction, ReviewStatus> = {
  approve: "approved",
  revise: "revision_requested",
  reject: "rejected",
  "reject-draft": "draft_rejected",
};

/** Error body: `{ error: { code, message, reason?, fieldErrors?, newestCardId? } }` (older endpoints send the fields flat). */
type ErrorBody = {
  code?: string;
  message?: string;
  reason?: string;
  fieldErrors?: Record<string, string>;
  conflictId?: string;
  newestCardId?: string;
  /** Replies (web-api.md §4): `400` with the refused files. */
  files?: { name: string; reason: string }[];
  /** Setup's team step (web-api.md §6): the steps the person's job role doesn't allow. */
  steps?: { stage: string; state: string }[];
  /** Setup's Create: with name_taken, the plan with the free name Org Brain suggests. */
  plan?: { name?: string };
  /** Approvals (CD-050): the step a reason_required or card_waiting answer is about, as a web step key. */
  step?: string;
};

/** Org Brain's stage ids (web-api.md §6) for the web's step keys; Org Brain's `uiux` has no web step. */
const ORG_BRAIN_STAGE: Record<StageKey, string> = {
  tor: "tor",
  plan: "project-plan",
  srs: "srs",
  arc: "architecture",
  iss: "planning",
  bld: "implementation",
  tst: "testing",
  uat: "uat",
  rel: "release",
  cls: "closure",
};

const STEP_OF_STAGE: Record<string, string> = Object.fromEntries(Object.entries(ORG_BRAIN_STAGE).map(([k, v]) => [v, k]));

/** Org Brain's server-side setup (org-brain #448, #493; web-api.md §6). */
type WireSetup = {
  id: string;
  status: "open" | "creating" | "done" | "cancelled";
  step: "connections" | "input" | "team" | "create" | "creating" | "failed" | "done";
  projectId: string | null;
  team: { userId: string; starter: boolean }[];
  uncovered?: string[];
  connections?: SetupConnections["connections"];
  blockedConnections?: string[];
};

/** How often the web asks whether Create has made the project, and for how long (web-api.md §6). */
const SETUP_POLL_MS = 3000;
const SETUP_POLL_LIMIT_MS = 5 * 60_000;

/** The TOR refusals Org Brain words in its message → the web's TOR field errors (TR-SU-10). */
function torFieldError(message: string): string {
  if (/larger than 1 MB/i.test(message)) return "file_size";
  if (/wrong file type|binary file/i.test(message)) return "file_type";
  if (/Give the terms of reference|empty file/i.test(message)) return "required";
  return "invalid";
}

/** Org Brain's reply refusals (web-api.md §4) → the reasons the composer explains. */
const REPLY_REASONS: Record<string, string> = {
  card_waiting: "reply_blocked_by_card",
};

/**
 * The latest agent run as GET /web/projects/:id returns it (web-api.md §2): either the
 * AgentRun shape, or the project view's `run: { state, step, since, error?, progress?, … }`.
 */
type WireRun = {
  sessionId?: string;
  step: StageKey;
  status?: AgentRunStatus;
  state?: string;
  progress?: AgentRun["progress"];
  startedAt?: string;
  since?: string;
  lastActivityAt?: string;
  error?: string;
  /** Why a failed run failed; "workflow_unknown" means it stopped before doing any work (TR-AR-12). */
  reason?: string;
};

/** Message order: by `seq` when Org Brain sends it (it only increases), else by time. */
const bySeq = (a: WireMessage, b: WireMessage) =>
  a.seq !== undefined && b.seq !== undefined ? a.seq - b.seq : (a.createdAt ?? "").localeCompare(b.createdAt ?? "");

/** Org Brain's run states (org-brain #438) → the web's AgentRunStatus. */
const RUN_STATES: Record<string, AgentRunStatus> = {
  starting: "starting",
  running: "running",
  waiting: "waiting_for_answer",
  // step_runs.status "questions": the step runner asked and waits for answers (nrct-ecert, 17 Dec).
  questions: "waiting_for_answer",
  // A card or question is open (org-brain #509): nothing is running, and nothing to retry.
  decision: "finished",
  stalled: "may_have_stopped",
  failed: "failed",
  workflow_unknown: "stopped_before_start",
  stopped_before_start: "stopped_before_start",
};

function toAgentRun(projectId: ProjectId, run: WireRun): AgentRun {
  const startedAt = run.startedAt ?? run.since ?? new Date(0).toISOString();
  return {
    id: run.sessionId ?? `${projectId}:${run.step}:${startedAt}`,
    projectId,
    step: run.step,
    status:
      run.status ??
      (run.reason === "workflow_unknown" ? "stopped_before_start" : undefined) ??
      RUN_STATES[run.state ?? ""] ??
      "finished",
    progress: run.progress,
    startedAt,
    lastActivityAt: run.lastActivityAt ?? startedAt,
    error: run.error,
  };
}

export function createHttpServices(baseUrl: string): WeWebPlusServices {
  let connection: ConnectionState = "online";
  const connectionListeners = new Set<(s: ConnectionState) => void>();
  let consecutiveFailures = 0;

  const setConnection = (s: ConnectionState) => {
    if (s === connection) return;
    connection = s;
    connectionListeners.forEach((l) => l(s));
  };

  /** Probes /health until the backend is reachable again. */
  const probe = () => {
    const t = setInterval(async () => {
      try {
        const r = await fetch(`${baseUrl}/health`, { credentials: "include" });
        if (r.ok) {
          clearInterval(t);
          consecutiveFailures = 0;
          setConnection("online");
        }
      } catch {
        /* still offline */
      }
    }, 5000);
  };

  async function call<T>(method: string, path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
    const send = async (fresh: boolean) => {
      const auth = { ...(await authorization(fresh)), ...extraHeaders };
      return fetch(`${baseUrl}${path}`, {
        method,
        credentials: "include",
        // Every read is live: a card read straight after a decision must not come from the browser's cache (#111).
        cache: "no-store",
        headers: body instanceof FormData ? auth : { ...auth, "Content-Type": "application/json" },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      });
    };
    let res: Response;
    try {
      res = await send(false);
      // A 401 just after sign-in can carry a token from before the session was active (#147).
      // Org Brain refused it unread, so ask once more with a fresh token.
      if (res.status === 401) res = await send(true);
    } catch {
      consecutiveFailures += 1;
      if (consecutiveFailures >= 3 && connection === "online") {
        setConnection("unavailable");
        probe();
      }
      throw new ServiceError("unavailable", "Backend unavailable");
    }
    consecutiveFailures = 0;
    if (!res.ok) {
      const raw = (await res.json().catch(() => ({}))) as ErrorBody & {
        error?: ErrorBody | boolean;
      };
      // A route Org Brain does not serve answers { error: true, status, message } from its router.
      const payload: ErrorBody = typeof raw.error === "object" && raw.error ? raw.error : raw;
      throw new ServiceError(STATUS_TO_CODE[res.status] ?? "unavailable", payload.message ?? res.statusText, {
        fieldErrors: payload.fieldErrors,
        conflictId: payload.conflictId,
        ...(typeof payload.code === "string" && { backendCode: payload.code }),
        reason: payload.reason,
        newestCardId: payload.newestCardId,
        files: payload.files,
        ...(payload.steps && { stages: payload.steps.map((x) => x.stage) }),
        ...(payload.plan?.name && { suggestedName: payload.plan.name }),
        ...(typeof payload.step === "string" && { step: payload.step }),
      });
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async function blobCall(path: string) {
    const res = await fetch(`${baseUrl}${path}`, { credentials: "include" });
    if (!res.ok) throw new ServiceError(STATUS_TO_CODE[res.status] ?? "unavailable", res.statusText);
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const filename = /filename="?([^"]+)"?/.exec(disposition)?.[1] ?? "download";
    return { filename, blob: await res.blob() };
  }

  const enc = encodeURIComponent;

  /**
   * The signed-in person's active organization, from GET /web/me, read once. Org Brain's
   * project and setup routes need it as `?org=<id>` (web-api.md §2, §6).
   */
  let activeOrg: Promise<{ organizationId: string; organizationName: string; userId: string }> | null = null;
  /** The organization chosen in the account menu (#95), kept in this browser. */
  const chosenOrg = () => (typeof window !== "undefined" ? window.localStorage.getItem(ORG_KEY) : null);
  const session = () =>
    (activeOrg ??= call<WireMe>("GET", "/web/me").then(
      (me) => {
        const organizationId = workingOrganization(me, chosenOrg());
        return { organizationId, organizationName: me.organizations.find((o) => o.id === organizationId)?.name ?? "", userId: me.user?.id ?? "" };
      },
      (e) => {
        activeOrg = null;
        throw e;
      },
    ));
  const withOrg = async (path: string) => `${path}${path.includes("?") ? "&" : "?"}org=${enc((await session()).organizationId)}`;

  /** Review (card) id → project id, learned from reads; decisions are posted under the project. */
  const reviewProjects = new Map<ReviewId, ProjectId>();
  // A card is read under its project (GET /web/projects/:id/cards/:cardId); the project is learned from the messages.
  const getReview = async (rid: ReviewId): Promise<Review> => {
    const projectId = reviewProjects.get(rid);
    if (!projectId) throw new ServiceError("not_found", "Card not found");
    return getCard(projectId, rid);
  };

  /**
   * POST /web/projects/:id/cards/:cardId/decision. One idempotency key per press
   * (the card's, or a new one), sent as the Idempotency-Key header and in the body,
   * and reused when the request is retried after a network failure. 409 not_ready,
   * card_closed / card_replaced and slack_account_needed, and 403, arrive as
   * ServiceError with details.reason for the card to explain.
   */
  async function decide(rid: ReviewId, action: DecisionAction, reason?: string, options?: DecisionOptions): Promise<Review> {
    const projectId = (await getReview(rid)).projectId;
    const idempotencyKey = options?.idempotencyKey ?? newIdempotencyKey();
    const body = {
      action,
      ...(reason !== undefined && { reason }),
      idempotencyKey,
    };
    const path = `/web/projects/${enc(projectId)}/cards/${enc(rid)}/decision`;
    for (let attempt = 1; ; attempt++) {
      try {
        await call("POST", await withOrg(path), body, {
          "Idempotency-Key": idempotencyKey,
        });
        break;
      } catch (e) {
        // The card was decided or replaced since the page loaded: re-read the step so the newest card shows (#125).
        if (e instanceof ServiceError && ["card_closed", "card_replaced"].includes(String(e.details?.reason))) {
          forget(projectId);
          announce(projectId, [{ type: "review.updated", projectId, reviewId: rid }]);
        }
        if (attempt >= 2 || !(e instanceof ServiceError) || e.code !== "unavailable") throw e;
      }
    }
    const me = await session();
    localDecisions.set(rid, { status: ACTION_STATUS[action], userId: me.userId, at: new Date().toISOString() });
    forget(projectId);
    announce(projectId, [{ type: "review.updated", projectId, reviewId: rid }]);
    return getReview(rid);
  }

  /** Run id → project id, learned from reads; Check now and Try again are posted under the project. */
  const runProjects = new Map<RunId, ProjectId>();
  const runPath = (runId: RunId, action: "check" | "retry") => {
    const projectId = runProjects.get(runId);
    if (!projectId) throw new ServiceError("not_found", "Run not found");
    return withOrg(`/web/projects/${enc(projectId)}/runs/${action}`);
  };

  /**
   * Setup lives on the server, as in Slack (web-api.md §6). The page still collects everything
   * and presses Create once; this adapter then sends Org Brain's steps in order. The setup
   * opened by the connection check is reused, and each Create key keeps its setup, so Try
   * again continues the same setup and never makes a second project.
   */
  const SETUP_KEY = "wewebplus.setupId";
  const setupsByKey = new Map<string, string>();
  const setupPath = async (rest = "") => withOrg(`/web/setups${rest}`);
  const toConnections = (s: WireSetup): SetupConnections => ({
    connections: s.connections ?? [],
    blocked: s.blockedConnections ?? [],
  });

  async function openSetup(): Promise<WireSetup> {
    const known = typeof window !== "undefined" ? window.sessionStorage.getItem(SETUP_KEY) : null;
    if (known) {
      try {
        const s = await call<WireSetup>("POST", await setupPath(`/${enc(known)}/check`));
        if (s.status === "open") return s;
      } catch (e) {
        if (!(e instanceof ServiceError) || (e.code !== "not_found" && e.code !== "conflict")) throw e;
      }
    }
    const s = await call<WireSetup>("POST", await setupPath());
    window.sessionStorage.setItem(SETUP_KEY, s.id);
    return s;
  }

  async function sendSetup(setupId: string, input: CreateProjectInput): Promise<void> {
    const id = enc(setupId);
    const tor = input.tor.fileName ? { file: { name: input.tor.fileName, text: input.tor.text } } : { text: input.tor.text };
    let s: WireSetup;
    try {
      s = await call<WireSetup>("POST", await setupPath(`/${id}/input`), tor);
    } catch (e) {
      if (e instanceof ServiceError && e.code === "validation")
        throw new ServiceError("validation", e.message, {
          fieldErrors: { tor: torFieldError(e.message) },
        });
      throw e;
    }
    // One call per person; people left from an earlier try who aren't in the team now are removed.
    const wanted = new Map(input.team.map((m) => [m.userId, m.approverFor.map((k) => ORG_BRAIN_STAGE[k])]));
    for (const m of s.team)
      if (!m.starter && !wanted.has(m.userId))
        await call("POST", await setupPath(`/${id}/team`), {
          userId: m.userId,
          stages: null,
        });
    for (const [userId, stages] of wanted) {
      try {
        await call("POST", await setupPath(`/${id}/team`), { userId, stages });
      } catch (e) {
        if (e instanceof ServiceError && e.code === "validation" && e.details?.stages)
          throw new ServiceError("validation", e.message, {
            fieldErrors: { team: "approver_not_allowed" },
            userId,
          });
        if (e instanceof ServiceError && e.code === "not_found")
          throw new ServiceError("validation", e.message, {
            fieldErrors: { team: "unknown_member" },
            userId,
          });
        throw e;
      }
    }
  }

  /** `setup_blocked` covers a broken connection and a step nobody may approve: check the connections again to tell which
   *  (only start and …/check answer with `blockedConnections`). */
  async function blockedReason(id: string, message: string): Promise<ServiceError> {
    const s = await call<WireSetup>("POST", await setupPath(`/${id}/check`));
    if (s.blockedConnections?.length)
      return new ServiceError("validation", message, {
        reason: "connections_missing",
      });
    const steps = (s.uncovered ?? []).map((stage) => STEP_OF_STAGE[stage] ?? stage);
    if (steps.includes("tor"))
      return new ServiceError("validation", message, {
        reason: "no_first_step_approver",
        stages: steps,
      });
    return new ServiceError("validation", message, {
      reason: "steps_uncovered",
      stages: steps,
    });
  }

  async function createProject(input: CreateProjectInput): Promise<Project> {
    let setupId = setupsByKey.get(input.idempotencyKey);
    if (!setupId) {
      setupId = (await openSetup()).id;
      setupsByKey.set(input.idempotencyKey, setupId);
    }
    let s = await call<WireSetup>("GET", await setupPath(`/${enc(setupId)}`));
    if (s.status === "cancelled") {
      // Someone cancelled this setup (in Slack or another tab): start a fresh one.
      window.sessionStorage.removeItem(SETUP_KEY);
      s = await openSetup();
      setupId = s.id;
      setupsByKey.set(input.idempotencyKey, setupId);
    }
    const id = enc(setupId);
    // Try again after a failed Create presses Create again with the same name (the server retries once, in one step).
    if (s.status === "open" && s.step !== "failed") await sendSetup(setupId, input);
    // After a failure Org Brain leaves the setup at status "creating", step "failed": send Create again then too.
    if ((s.status !== "done" && s.status !== "creating") || s.step === "failed") {
      try {
        await call("POST", await setupPath(`/${id}/create`), {
          name: input.name,
        });
      } catch (e) {
        if (e instanceof ServiceError && e.details?.reason === "name_taken")
          throw new ServiceError("conflict", e.message, {
            ...e.details,
            fieldErrors: { name: "taken" },
          });
        if (e instanceof ServiceError && e.details?.reason === "setup_blocked") throw await blockedReason(id, e.message);
        throw e;
      }
    }
    // No event exists for a setup: ask every 3 s until it is done (with projectId) or failed.
    for (const started = Date.now(); ; ) {
      s = await call<WireSetup>("GET", await setupPath(`/${id}`));
      if (s.status === "done" && s.projectId) break;
      if (s.step === "failed")
        throw new ServiceError("unavailable", "Creating the project failed", {
          reason: "create_failed",
        });
      if (Date.now() - started > SETUP_POLL_LIMIT_MS) throw new ServiceError("unavailable", "Creating the project is taking too long", { reason: "create_failed" });
      await new Promise((resolve) => setTimeout(resolve, SETUP_POLL_MS));
    }
    window.sessionStorage.removeItem(SETUP_KEY);
    // The wizard needs only the id (to open the project) and the name (for its toast).
    return { id: s.projectId, name: input.name } as Project;
  }

  // -------------------------------------------------------------------------
  // Org Brain's /web reads (web-api.md §1, §2, §5), shared by the services below (#95).
  // A page reads the same project through several services at once; each answer is kept
  // for a moment, and dropped as soon as the project's event stream says it changed.
  // -------------------------------------------------------------------------

  const FRESH_MS = 1500;
  type Cached<T> = { at: number; pending: boolean; value: Promise<T> };
  /** A load still in flight is shared, however long it takes (#122); a finished one, for FRESH_MS. */
  const cached = <T>(store: Map<string, Cached<T>>, key: string, load: () => Promise<T>, current = false): Promise<T> => {
    const hit = store.get(key);
    if (hit && (hit.pending || current || Date.now() - hit.at < FRESH_MS)) return hit.value;
    const value = load();
    const entry: Cached<T> = { at: Date.now(), pending: true, value };
    store.set(key, entry);
    value.then(
      () => {
        entry.pending = false;
        entry.at = Date.now();
      },
      () => {
        if (store.get(key) === entry) store.delete(key);
      },
    );
    return value;
  };

  const listCache = new Map<string, Cached<WireProjectList>>();
  const viewCache = new Map<string, Cached<WireProjectView>>();
  const messageCache = new Map<string, Cached<WireMessage[]>>();
  const forget = (projectId: ProjectId) => {
    viewCache.delete(projectId);
    messageCache.delete(projectId);
    listCache.clear();
  };

  const projectList = () => cached(listCache, "", async () => call<WireProjectList>("GET", await withOrg("/web/projects")));
  const projectView = (id: ProjectId) => cached(viewCache, id, async () => call<WireProjectView>("GET", await withOrg(`/web/projects/${enc(id)}`)));

  /** Question id → project id, learned from the messages. */
  const questionProjects = new Map<QuestionId, ProjectId>();
  /** Answers sent from this tab, shown until Org Brain's message says the question is answered. */
  const sentAnswers = new Map<QuestionId, Question["answer"]>();

  /**
   * Every message of the project, oldest first. Org Brain pages oldest first from `after` (the last
   * `seq` read), up to 200 a page, with `hasMore` (#118): the newest messages are on the last page.
   */
  /** Messages as Org Brain sent them, kept between reads: a refresh re-reads only the newest (#122). */
  const rawMessages = new Map<ProjectId, WireMessage[]>();
  /** How many of the newest messages a refresh reads again, to catch late changes to them. */
  const REREAD = 200;
  /** The newest `seq` read for a project, or 0. */
  const lastSeq = (id: ProjectId) => (rawMessages.get(id) ?? []).reduce((max, m) => Math.max(max, m.seq ?? 0), 0);
  const projectMessages = (id: ProjectId) =>
    cached(messageCache, id, async () => {
      const known = rawMessages.get(id) ?? [];
      const all: WireMessage[] = [];
      const seen = new Set<string>();
      const from = known.length > REREAD ? known[known.length - REREAD - 1]! : undefined;
      let after: string | undefined = from && String(from.seq ?? from.id);
      for (let page = 0; page < 50; page++) {
        const q = `limit=200${after ? `&after=${enc(after)}` : ""}`;
        const res = await call<{ messages: WireMessage[]; hasMore: boolean }>("GET", await withOrg(`/web/projects/${enc(id)}/messages?${q}`));
        const fresh = res.messages.filter((m) => !seen.has(m.id));
        fresh.forEach((m) => seen.add(m.id));
        all.push(...fresh);
        // Stop at the end, or when a page brings nothing new (a cursor the server doesn't move on).
        if (!res.hasMore || fresh.length === 0) break;
        const last = fresh.reduce((a, b) => (bySeq(b, a) > 0 ? b : a));
        after = String(last.seq ?? last.id);
      }
      const merged = new Map((from ? known : []).map((m) => [m.id, m]));
      for (const m of all) merged.set(m.id, m);
      const raw = [...merged.values()].sort(bySeq);
      rawMessages.set(id, raw);
      const sorted = raw.map((m) => ({ ...m }));
      // A reply Org Brain sent without a step (#104) belongs to the step it was sent in: the one
      // before it in time, or the project's current step.
      let current: StageKey | null = null;
      for (const m of sorted) {
        if (m.step) current = m.step;
        else m.step = current ?? (await projectView(id)).currentStep;
      }
      const view = await projectView(id);
      const steps = view.steps;
      const unique = withAuthorNames(withOpenCards(withMovedOnQuestions(withAgentQuestions(sorted), (view as { run?: WireRun | null }).run), steps), steps);
      for (const m of unique) {
        const qid = m.questionId ?? m.question?.id;
        if (qid) questionProjects.set(qid, id);
        if (m.cardId) reviewProjects.set(m.cardId, id);
      }
      return unique;
    },
    // While the project's stream is open, it sends every message after this read and each one
    // drops the kept messages, so what is kept stays current: no re-read every FRESH_MS.
    streams.get(id)?.live === true);

  const questionsOf = async (id: ProjectId): Promise<Question[]> => {
    const out = new Map<QuestionId, Question>();
    for (const m of await projectMessages(id)) {
      if (m.kind !== "question") continue;
      const q = toQuestion(id, m);
      if (!q) continue;
      const sent = sentAnswers.get(q.id);
      if (sent && q.status === "open") Object.assign(q, { status: "answered", answer: sent });
      if (q.status !== "open") sentAnswers.delete(q.id);
      out.set(q.id, q);
    }
    return [...out.values()];
  };

  const findQuestion = async (qid: QuestionId): Promise<Question> => {
    const projectId = questionProjects.get(qid);
    const q = projectId && (await questionsOf(projectId)).find((x) => x.id === qid);
    if (!q) throw new ServiceError("not_found", "Question not found");
    return q;
  };

  const getCard = async (projectId: ProjectId, cardId: ReviewId): Promise<Review> => {
    const [card, view] = await Promise.all([call<WireCard>("GET", await withOrg(`/web/projects/${enc(projectId)}/cards/${enc(cardId)}`)), projectView(projectId)]);
    reviewProjects.set(card.id, projectId);
    const step = view.steps.find((s) => s.key === card.step);
    const review = toReview(projectId, card, step, policyOf(view, card.step));
    // Each card a step posts is a round (#111): Org Brain's step round doesn't move on a revision.
    const ids = [...new Set((await projectMessages(projectId)).filter((m) => m.step === card.step && m.cardId).map((m) => m.cardId!))];
    const round = Math.max(review.round, ids.indexOf(card.id) + 1);
    return withLocalDecision({ ...review, round });
  };

  /**
   * A decision Org Brain accepted shows on the card at once (#111), until the card itself says so:
   * Org Brain records it a little later, and the card read meanwhile is still open.
   */
  const localDecisions = new Map<ReviewId, { status: ReviewStatus; userId: string; at: string }>();
  const withLocalDecision = (r: Review): Review => {
    const d = localDecisions.get(r.id);
    if (!d || r.status !== "pending") {
      localDecisions.delete(r.id);
      return r;
    }
    if (Date.now() - Date.parse(d.at) > 5 * 60_000) return r;
    const decisions = r.decisions.some((x) => x.userId === d.userId) ? r.decisions : [...r.decisions, { userId: d.userId, decision: d.status as ReviewDecisionKind, decidedAt: d.at }];
    // Only an "all" card that names this approver among others still waits (#111): Org Brain's
    // approver ids can differ from the signed-in id, and then the decision decides the card.
    const othersStillToApprove =
      d.status === "approved" && r.policy === "all" && r.eligibleReviewerIds.includes(d.userId) && !r.eligibleReviewerIds.every((u) => decisions.some((x) => x.userId === u));
    const approvedByAll = !othersStillToApprove;
    return { ...r, decisions, status: approvedByAll ? d.status : "pending" };
  };

  /** The step's cards, oldest first: every card the conversation posted, and the step's current card. */
  const cardsOf = async (projectId: ProjectId, stage: StageKey): Promise<Review[]> => {
    const [messages, view] = await Promise.all([projectMessages(projectId), projectView(projectId)]);
    const ids = messages.filter((m) => m.step === stage && m.cardId).map((m) => m.cardId!);
    const current = view.steps.find((s) => s.key === stage)?.card?.id;
    if (current) ids.push(current);
    return Promise.all([...new Set(ids)].map((cid) => getCard(projectId, cid)));
  };

  /**
   * One event stream per project, shared by every subscriber. The browser's EventSource
   * can't send the Clerk token, so it goes through this app's /stream route, which adds
   * it (web-api.md §5). Each event first drops what is kept of the project.
   */
  const streams = new Map<ProjectId, { listeners: Set<(e: ConversationEvent) => void>; close: () => void; live: boolean }>();
  /** Tells this browser's open pages of a change it made itself, without waiting for the event stream. */
  const announce = (projectId: ProjectId, events: ConversationEvent[]) => {
    const entry = streams.get(projectId);
    if (entry) for (const e of events) entry.listeners.forEach((l) => l(e));
  };
  function projectStream(projectId: ProjectId, listener: (e: ConversationEvent) => void) {
    let entry = streams.get(projectId);
    if (!entry) {
      const listeners = new Set<(e: ConversationEvent) => void>();
      // Events come in bursts (a reconnect, a run's replies): drop what is kept and tell the
      // listeners once per burst, each distinct event once, not once per message (#148).
      const pending = new Map<string, ConversationEvent>();
      let flush: ReturnType<typeof setTimeout> | null = null;
      const emit = (events: ConversationEvent[]) => {
        for (const e of events) pending.set(JSON.stringify(e), e);
        flush ??= setTimeout(() => {
          flush = null;
          const burst = [...pending.values()];
          pending.clear();
          forget(projectId);
          for (const e of burst) listeners.forEach((l) => l(e));
        }, 250);
      };
      // The organization is known once /web/me has answered; until then, events wait.
      let source: EventSource | null = null;
      let closed = false;
      const listen = (source: EventSource) => {
        source.addEventListener("message", (e) => {
          const m = JSON.parse((e as MessageEvent<string>).data) as WireMessage;
          if (m.kind === "event") return;
          // Already read with the messages: nothing new to show.
          if (m.seq !== undefined && m.seq <= lastSeq(projectId)) return;
          const events: ConversationEvent[] = [{ type: "message.created", projectId, messageId: m.id }];
          const qid = m.questionId ?? m.question?.id;
          if (qid)
            events.push({
              type: "question.updated",
              projectId,
              questionId: qid,
            });
          if (m.cardId)
            events.push({
              type: "review.updated",
              projectId,
              reviewId: m.cardId,
            });
          emit(events);
        });
        source.addEventListener("step", (e) => {
          const { step } = JSON.parse((e as MessageEvent<string>).data) as {
            step: StageKey;
          };
          emit([
            { type: "stage.updated", projectId, stage: step },
            { type: "project.updated", projectId },
            { type: "preview.updated", projectId },
          ]);
        });
        source.addEventListener("run", () => emit([{ type: "run.updated", projectId, runId: "" }]));
        // The server ends the stream every few minutes; on reconnect, re-read the project once (web-api.md §5).
        // The first open comes straight after the page's own read, from its last message: nothing to re-read.
        let opened = false;
        source.addEventListener("open", () => {
          if (opened) emit([{ type: "project.updated", projectId }]);
          opened = true;
          if (entry) entry.live = true;
        });
        source.addEventListener("error", () => {
          if (entry) entry.live = false;
        });
      };
      // Open the stream after the messages the page reads anyway, from the last one read, so
      // Org Brain doesn't replay the whole history (web-api.md §5, #148).
      void Promise.all([session(), projectMessages(projectId).catch(() => null)]).then(([{ organizationId }]) => {
        if (closed) return;
        const after = lastSeq(projectId);
        source = new EventSource(`/stream/projects/${enc(projectId)}?org=${enc(organizationId)}${after > 0 ? `&after=${after}` : ""}`);
        listen(source);
        if (entry) entry.live = true;
      });
      entry = {
        listeners,
        close: () => {
          closed = true;
          source?.close();
          if (flush) clearTimeout(flush);
        },
        live: false,
      };
      streams.set(projectId, entry);
    }
    entry.listeners.add(listener);
    return () => {
      const e = streams.get(projectId);
      if (!e) return;
      e.listeners.delete(listener);
      if (e.listeners.size === 0) {
        e.close();
        streams.delete(projectId);
      }
    };
  }

  /**
   * Org Brain has no list-wide event: Home and Waiting on You ask again every 60 seconds,
   * only while the tab is visible, and once at once when it becomes visible again (#134).
   * Every listener shares one timer, so one tick drops the list once and re-reads it once.
   */
  const pollListeners = new Set<() => void>();
  let stopPolling: (() => void) | null = null;
  const poll = (listener: () => void) => {
    pollListeners.add(listener);
    stopPolling ??= everyWhileVisible(() => {
      listCache.clear();
      pollListeners.forEach((l) => l());
    }, 60_000);
    return () => {
      pollListeners.delete(listener);
      if (pollListeners.size === 0) {
        stopPolling?.();
        stopPolling = null;
      }
    };
  };

  const notOnOrgBrain = (what: string) => () =>
    Promise.reject(new ServiceError("unavailable", `${what} isn't available on real data yet`, { reason: "not_on_org_brain" }));

  return {
    adapter: "http",
    projects: {
      // GET /web/projects (web-api.md §2).
      list: async () => (await projectList()).projects.map(toSummary),
      // GET /web/projects/:id: the ten steps, their approvers and cards.
      get: async (id) => {
        const [view, list] = await Promise.all([projectView(id), projectList().catch(() => null)]);
        const item = list?.projects.find((p) => p.id === id);
        return toProject(view, item ? toSummary(item) : undefined);
      },
      // Org Brain's server-side setup, step by step (web-api.md §6; #23).
      create: createProject,
      cancel: notOnOrgBrain("Cancelling a project"),
      // PUT /web/projects/:id/approvals?org= (org-brain #492, B9 #84). Org Brain keeps "all" only for a step with two or more approvers.
      updateApprovals: async (id, input) => {
        await call("PUT", await withOrg(`/web/projects/${enc(id)}/approvals`), input);
        forget(id);
        return toProject(await projectView(id));
      },
      // Org Brain keeps no "last opened"; the sidebar orders by last change instead.
      recordAccess: async () => {},
      subscribeList: poll,
    },
    setup: {
      // POST /web/setups opens a setup (or …/check re-checks the one this tab opened): its connections lines.
      checkConnections: async () => toConnections(await openSetup()),
    },
    membership: {
      // Capabilities are per organization: ask for the chosen one's (GET /web/me?org=, as Costs does).
      getSession: async () => {
        const chosen = chosenOrg();
        return toSession(await call<WireMe>("GET", `/web/me${chosen ? `?org=${enc(chosen)}` : ""}`), chosen);
      },
      chooseOrganization: (organizationId) => window.localStorage.setItem(ORG_KEY, organizationId),
      updateProfile: async (profile) => {
        await call("PUT", "/web/me", profile);
      },
      // Org Brain lists the organization's people only as an open setup's candidates (web-api.md §6):
      // GET /web/setups reads them without opening one. With none open, the list is the signed-in person.
      listOrganizationUsers: async () => {
        const [list, me] = await Promise.all([
          call<{ setups: (WireSetup & { candidates?: WireCandidate[]; team: (WireSetup["team"][number] & Partial<WireCandidate>)[] })[] }>("GET", await setupPath()).catch(() => ({ setups: [] })),
          call<WireMe>("GET", "/web/me"),
        ]);
        const people = new Map<string, User>();
        const add = (p: Partial<WireCandidate> & { userId: string }) =>
          people.set(p.userId, { id: p.userId, name: p.name ?? p.userId, email: "", initials: initialsOf(p.name ?? "?"), jobRole: JOB_ROLE[(p.role ?? "").toLowerCase()] });
        add({ userId: me.user.id, name: me.user.name, role: String(me.organizations.find((o) => o.id === workingOrganization(me, chosenOrg()))?.jobRole ?? "") });
        for (const s of list.setups) for (const p of [...s.team, ...(s.candidates ?? [])]) add(p);
        return [...people.values()];
      },
      listRoles: async () => [],
      listMembers: async (id) => toMembers(await projectView(id)),
      // Org Brain has no /access route and no per-project role: the project view's `capabilities`
      // say what the person may do, with "project.manage" when they may edit approvals (org-brain #492).
      getAccess: async (id) => {
        const [view, me] = await Promise.all([call<{ capabilities?: ProjectAccess["capabilities"] }>("GET", await withOrg(`/web/projects/${enc(id)}`)), session()]);
        return {
          projectId: id,
          userId: me.userId,
          roleId: "",
          capabilities: view.capabilities ?? [],
        };
      },
    },
    // Org Brain PR #723 (CD-073, #226): the signed-in person's account keys.
    accountKeys: {
      list: async () => (await call<{ keys: AccountKey[] }>("GET", "/web/me/keys")).keys,
      create: (input) => call<{ key: AccountKey; secret: string }>("POST", "/web/me/keys", input),
      revoke: async (keyId) => (await call<{ key: AccountKey }>("POST", `/web/me/keys/${enc(keyId)}/revoke`)).key,
      roll: (keyId) => call<{ key: AccountKey; replaces: string; secret: string }>("POST", `/web/me/keys/${enc(keyId)}/roll`),
    },
    playground: {
      // Org Brain PR #650 (Ivy, org-brain-ui #209): platform owners only.
      catalog: () => call("GET", "/web/playground/catalog"),
      runs: (ids) => call("GET", `/web/playground/runs${ids?.length ? `?ids=${ids.map(enc).join(",")}` : ""}`),
      start: (body) => call("POST", "/web/playground/runs", body),
    },
    orgMembers: {
      // org-brain GET/PATCH/DELETE /web/orgs/:orgId/members (Hugo, org-brain PR #652).
      list: async (orgId) => {
        const r = await call<{ members: WireOrgMember[] } | WireOrgMember[]>("GET", `/web/orgs/${enc(orgId)}/members`);
        return (Array.isArray(r) ? r : r.members).map(toMember);
      },
      update: async (orgId, userId, change) => {
        const r = await call<{ member: WireOrgMember } | WireOrgMember>("PATCH", `/web/orgs/${enc(orgId)}/members/${enc(userId)}`, {
          ...change,
          ...(change.jobRole !== undefined ? { jobRole: change.jobRole && jobRoleKey(change.jobRole) } : {}),
        });
        return toMember("member" in r ? r.member : r);
      },
      remove: async (orgId, userId) => {
        await call("DELETE", `/web/orgs/${enc(orgId)}/members/${enc(userId)}`);
      },
    },
    invitations: {
      accept: (token, name, email) => call("POST", "/web/invitations/accept", { token, ...(name ? { name } : {}), ...(email ? { email } : {}) }),
      createLink: (orgId, jobRole) => call("POST", `/web/orgs/${enc(orgId)}/invitations`, jobRole ? { jobRole: jobRoleKey(jobRole) } : {}),
      sendSlackSignInLinks: (orgId) => call("POST", `/web/orgs/${enc(orgId)}/sign-in-links`),
    },
    stages: {
      // The project view's steps (web-api.md §2); there are no stage routes.
      list: async (id) => toStages(await projectView(id)),
      get: async (id, stage) => {
        const s = toStages(await projectView(id)).find((x) => x.key === stage);
        if (!s) throw new ServiceError("not_found", "Step not found");
        return s;
      },
    },
    conversation: {
      // GET /web/projects/:id/messages, every page, kept for the step.
      listMessages: async (id, stage) => (await projectMessages(id)).filter((m) => m.step === stage).flatMap((m) => toMessage(id, m) ?? []),
      subscribe: projectStream,
    },
    questions: {
      get: findQuestion,
      listForStage: async (id, stage) => (await questionsOf(id)).filter((q) => q.stage === stage),
      // Org Brain takes an answer as a reply to the agent, as Slack's thread does (#95).
      submitAnswer: async (qid, input) => {
        const q = await findQuestion(qid);
        await call("POST", await withOrg(`/web/projects/${enc(q.projectId)}/replies`), { text: answerText(q, input.value) });
        const me = await session();
        const answer = {
          value: input.value,
          attachmentIds: [],
          answeredBy: me.userId,
          answeredAt: new Date().toISOString(),
        };
        sentAnswers.set(qid, answer);
        forget(q.projectId);
        return { ...q, status: "answered", answer };
      },
      // Drafts stay in this browser: Org Brain keeps none.
      getDraft: async (qid) => {
        const raw = window.localStorage.getItem(`${DRAFT_KEY}${qid}`);
        return raw ? (JSON.parse(raw) as QuestionDraft) : null;
      },
      saveDraft: async (qid, draft) => window.localStorage.setItem(`${DRAFT_KEY}${qid}`, JSON.stringify({ ...draft, savedAt: new Date().toISOString() })),
      clearDraft: async (qid) => window.localStorage.removeItem(`${DRAFT_KEY}${qid}`),
    },
    approvals: {
      get: getReview,
      listForStage: cardsOf,
      // The step's `canDecide` in the project view (web-api.md §2).
      getReviewerContext: async (rid) => {
        const r = await getReview(rid);
        const step = (await projectView(r.projectId)).steps.find((s) => s.key === r.stage);
        return {
          reviewId: rid,
          canDecide: Boolean(step?.canDecide) && r.status === "pending",
        };
      },
      approve: (rid, options) => decide(rid, "approve", undefined, options),
      requestRevision: (rid, reason, options) => decide(rid, "revise", reason, options),
      reject: (rid, reason, options) => decide(rid, "reject", reason, options),
      rejectDraft: (rid, reason, options) => decide(rid, "reject-draft", reason, options),
    },
    runs: {
      // GET /web/projects/:id carries the latest agent run (web-api.md §2); null when there is none.
      getCurrent: async (id) => {
        const view = await call<{ run?: WireRun | null }>("GET", await withOrg(`/web/projects/${enc(id)}`));
        if (!view.run) return null;
        const run = toAgentRun(id, view.run);
        runProjects.set(run.id, id);
        return run;
      },
      // POST /web/projects/:id/runs/check → 200 { checked: true, message } (web-api.md §4).
      checkNow: async (runId) => {
        const res = await call<{ checked: boolean; message: string }>("POST", await runPath(runId, "check"));
        return { message: res.message };
      },
      // POST /web/projects/:id/runs/retry → 202 { started: true }; 409 not_started + message.
      retry: async (runId) => {
        await call("POST", await runPath(runId, "retry"));
      },
    },
    replies: {
      // POST /web/projects/:id/replies { text, files?: { name, text }[] } → 202 { started: true } (web-api.md §4).
      // The browser has already read each file as UTF-8 text. 409 card_waiting is the server's
      // backstop for the composer's own rule (reason reply_blocked_by_card); 409 not_started
      // carries a message; 400 names each refused file with file_type, file_size or file_count.
      send: async (id, input) => {
        const body = {
          text: input.text,
          ...(input.files.length && {
            files: input.files.map((f) => ({ name: f.name, text: f.text })),
          }),
        };
        try {
          await call("POST", await withOrg(`/web/projects/${enc(id)}/replies`), body);
        } catch (e) {
          if (!(e instanceof ServiceError)) throw e;
          const reason = REPLY_REASONS[e.details?.reason ?? ""] ?? e.details?.reason ?? e.details?.files?.[0]?.reason;
          throw new ServiceError(e.code, e.message, { ...e.details, reason });
        }
      },
    },
    documents: {
      getStructure: (id) => call("GET", `/projects/${enc(id)}/deliverables/structure`),
      // Org Brain has no document routes yet (#95): each card links its document on GitHub instead.
      list: async () => [],
      get: (id, did) => call("GET", `/projects/${enc(id)}/documents/${enc(did)}`),
      save: (id, did, input) => call("PUT", `/projects/${enc(id)}/documents/${enc(did)}`, input),
      download: (id, did) => blobCall(`/projects/${enc(id)}/documents/${enc(did)}/download`),
    },
    inputs: {
      list: (id) => call("GET", `/projects/${enc(id)}/inputs`),
      get: (id, nid) => call("GET", `/projects/${enc(id)}/inputs/${enc(nid)}`),
      uploadAnswerAttachment: (id, file) => call("POST", `/projects/${enc(id)}/inputs/answer-attachments`, file),
      replaceFile: (id, nid, file) => call("PUT", `/projects/${enc(id)}/inputs/${enc(nid)}/content`, file),
      saveText: (id, nid, text) => call("PUT", `/projects/${enc(id)}/inputs/${enc(nid)}/text`, { text }),
      download: (id, nid) => blobCall(`/projects/${enc(id)}/inputs/${enc(nid)}/download`),
    },
    previews: {
      // From the project view's steps[].preview (org-brain #501); there is no preview route.
      get: async (id, _target, buildId) => toPreview(await projectView(id), buildId),
    },
    code: {
      getTree: (id) => call("GET", `/projects/${enc(id)}/code/tree`),
      getFile: (id, path) => call("GET", `/projects/${enc(id)}/code/file?path=${enc(path)}`),
    },
    github: {
      getConnection: () => call("GET", "/integrations/github"),
      connect: async () => {
        // GitHub App installation/authorization happens in a popup; the backend completes it.
        const { authorizeUrl } = await call<{ authorizeUrl: string }>("POST", "/integrations/github/authorize");
        window.open(authorizeUrl, "wewebplus-github", "width=720,height=760");
        return call("GET", "/integrations/github?await=true");
      },
      listRepositories: () => call("GET", "/integrations/github/repositories"),
      createRepository: (name) =>
        call("POST", "/integrations/github/repositories", {
          name,
          private: true,
        }),
      validateRepository: (repositoryId, role, applicationRepositoryName) =>
        call("POST", "/integrations/github/repositories/validate", {
          repositoryId,
          role,
          applicationRepositoryName,
        }),
    },
    handoff: {
      get: (id) => call("GET", `/projects/${enc(id)}/handoff`),
    },
    attention: {
      // `waitingOnYou` in GET /web/projects (web-api.md §2).
      list: async () => ((await projectList()).waitingOnYou ?? []).map(toAttention),
      subscribe: poll,
    },
    waiting: {
      // GET /web/waiting (first release step 2): every organization the person belongs to, longest-waiting first.
      // Until Org Brain serves it, the 404 reaches the page, which says "not available yet": an
      // empty list would wrongly say nothing waits.
      // Org Brain names steps by its stage ids ("project-plan", "uiux"); the web's step keys where there is one.
      list: async () =>
        (await call<{ items: WaitingItem[] }>("GET", "/web/waiting")).items.map((item) =>
          item.step ? { ...item, step: (STEP_OF_STAGE[item.step] ?? item.step) as WaitingItem["step"] } : item,
        ),
      subscribe: poll,
      // A question is answered as a reply to its project's phase agent, in the item's organization (as the project page does).
      answer: async (item, text) => {
        if (item.kind !== "question" || !item.project || !item.organization) throw new ServiceError("validation", "Only a phase agent's question is answered here");
        try {
          await call("POST", `/web/projects/${enc(item.project.id)}/replies?org=${enc(item.organization.id)}`, { text });
        } catch (e) {
          if (!(e instanceof ServiceError)) throw e;
          const reason = REPLY_REASONS[e.details?.reason ?? ""] ?? e.details?.reason;
          throw new ServiceError(e.code, e.message, { ...e.details, reason });
        }
        forget(item.project.id);
      },
    },
    // GET /web/spend (#142): no organization, it is the company's own spend. 403 unless a platform owner.
    spend: {
      get: () => call("GET", "/web/spend"),
    },
    platformAgents: {
      // GET /web/platform-agents (web-api.md §10): no organization, the agents work on Org Brain itself.
      get: () => call("GET", "/web/platform-agents"),
      // POST /web/platform-agents/:name/messages (first release step 3): platform owners only.
      // A 404 without error.code "not_found" is Org Brain without the route yet (org-brain #625), not a missing agent.
      message: async (name, text) => {
        try {
          return (await call<{ message: PlatformAgentMessage }>("POST", `/web/platform-agents/${enc(name)}/messages`, { text })).message;
        } catch (e) {
          if (e instanceof ServiceError && e.code === "not_found" && e.details?.backendCode !== "not_found") {
            throw new ServiceError("not_found", "Messaging is not available yet", { ...e.details, reason: "not_available" });
          }
          throw e;
        }
      },
    },
    decisions: {
      // GET /web/orgs/:orgId/decisions (first release step 5): organization admins only; Org Brain defaults to 30 days.
      list(orgId, range = {}) {
        const q = new URLSearchParams(Object.entries(range).filter(([, v]) => v) as [string, string][]).toString();
        return call("GET", `/web/orgs/${enc(orgId)}/decisions${q ? `?${q}` : ""}`);
      },
    },
    goals: {
      // GET /web/goals (first release step 4, org-brain #626): platform owners only.
      list: () => call("GET", "/web/goals"),
      judge: async (goalKey, position, verdict, note) =>
        (await call<{ judgment: GoalJudgment }>("POST", `/web/goals/${enc(goalKey)}/evidence/${position}/judgment`, { verdict, ...(note ? { note } : {}) })).judgment,
    },
    report: {
      // GET /web/report (org-brain lib/web-report.mjs): platform owners only.
      get: (range) => {
        const query = new URLSearchParams();
        if (range?.since) query.set("since", range.since);
        if (range?.until) query.set("until", range.until);
        const qs = query.toString();
        return call("GET", `/web/report${qs ? `?${qs}` : ""}`);
      },
    },
    costs: {
      get: (orgId, range) => {
        const query = new URLSearchParams();
        if (range?.since) query.set("since", range.since);
        if (range?.until) query.set("until", range.until);
        const q = query.toString();
        return call("GET", `/web/orgs/${enc(orgId)}/costs${q ? `?${q}` : ""}`);
      },
      infra: (orgId, range) => {
        const query = new URLSearchParams();
        if (range?.since) query.set("since", range.since);
        if (range?.until) query.set("until", range.until);
        const q = query.toString();
        return call("GET", `/web/orgs/${enc(orgId)}/infra-costs${q ? `?${q}` : ""}`);
      },
      scope: async (organizationId) => {
        const me = await call<{
          organizations: { id: string; name: string }[];
          activeOrganizationId: string;
          capabilities: string[];
        }>("GET", `/web/me${organizationId ? `?org=${enc(organizationId)}` : ""}`);
        const org = me.organizations.find((o) => o.id === me.activeOrganizationId);
        return {
          organizationId: me.activeOrganizationId,
          organizationName: org?.name ?? "",
          canView: me.capabilities.includes("org.manage"),
          organizations: me.organizations.map((o) => ({
            id: o.id,
            name: o.name,
          })),
        };
      },
    },
    // Delegate agents (#129): every call with the Clerk token and ?org= (delegate-mapping.ts).
    delegates: {
      list: async () => toDelegateAgents(await call("GET", await withOrg("/web/agents"))),
      register: async (name) => {
        const made = await call<{ agent?: unknown; key?: unknown }>("POST", await withOrg("/web/agents"), { name });
        return { agent: toDelegateAgent(made.agent ?? made), key: keyOf(made) };
      },
      newKey: async (agentId) => ({ key: keyOf(await call("POST", await withOrg(`/web/agents/${enc(agentId)}/keys`), {})) }),
      // GET /web/agents/:agentId/delegable?org=&project=&phases= | &newProjects=1 (owner, 19 Dec 2026).
      delegable: async (agentId, scope) => toDelegableOptions(await call("GET", await withOrg(`/web/agents/${enc(agentId)}/delegable?${delegableQuery(scope)}`))),
      grant: async (agentId, input) => {
        const made = await call<{ grant?: unknown }>("POST", await withOrg(`/web/agents/${enc(agentId)}/grants`), grantBody(input));
        return toDelegateGrant(made?.grant ?? made);
      },
      revoke: async (grantId) => {
        await call("POST", await withOrg(`/web/agent-grants/${enc(grantId)}/revoke`), {});
      },
      disable: async (agentId) => {
        await call("POST", await withOrg(`/web/agents/${enc(agentId)}/disable`), {});
      },
    },
    // Owner, 19 Dec 2026 (org-brain lib/delegation-controls.mjs): the stop switch and person-only steps.
    delegationControls: {
      pause: async (orgId) => toDelegationPause(await call("GET", `/web/orgs/${enc(orgId)}/delegation`)),
      setPaused: async (orgId, paused) => toDelegationPause(await call("PUT", `/web/orgs/${enc(orgId)}/delegation`, { paused })),
      personOnly: async (projectId) => {
        const orgId = (await session()).organizationId;
        return toPersonOnlySteps(await call("GET", `/web/orgs/${enc(orgId)}/projects/${enc(projectId)}/person-only`), projectId);
      },
      // The PUT answers { project, step, personOnly, steps } without mayChange: it was allowed, so yes.
      setPersonOnly: async (projectId, step, personOnly) => {
        const orgId = (await session()).organizationId;
        const path = `/web/orgs/${enc(orgId)}/projects/${enc(projectId)}/steps/${enc(ORG_BRAIN_STEP[step])}/person-only`;
        return toPersonOnlySteps(await call("PUT", path, { personOnly }), projectId, true);
      },
    },
    system: {
      getConnectionState: () => connection,
      subscribeConnection: (listener) => {
        connectionListeners.add(listener);
        return () => connectionListeners.delete(listener);
      },
    },
    localization: {
      getLocale: () => (typeof window !== "undefined" && window.localStorage.getItem("wewebplus.locale") === "th" ? "th" : "en"),
      setLocale: (locale: Locale) => window.localStorage.setItem("wewebplus.locale", locale),
      supportedLocales: () => ["en", "th"],
    },
  };
}
