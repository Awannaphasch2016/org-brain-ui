/**
 * Real backend adapters (integration boundary).
 *
 * These clients implement the same contracts as the mock adapters against a
 * REST + Server-Sent Events API rooted at NEXT_PUBLIC_WEWEBPLUS_API_URL. The
 * endpoint shapes are documented in docs/frontend/service-contracts.md. UI
 * components never import this file directly; select it with
 * NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http.
 */
import type { AgentRun, AgentRunStatus, ConnectionState, ConversationEvent, CreateProjectInput, Project, ProjectAccess, ProjectId, Review, ReviewId, RunId, SetupConnections, StageKey } from "@/domain/types";
import type { DecisionOptions, Locale, WeWebPlusServices } from "../contracts";
import { ServiceError, type ServiceErrorCode } from "../errors";
import { newIdempotencyKey } from "../idempotency";

const STATUS_TO_CODE: Record<number, ServiceErrorCode> = {
  400: "validation",
  422: "validation",
  401: "unauthenticated",
  403: "permission",
  404: "not_found",
  409: "conflict",
  503: "unavailable",
};

type ClerkGlobal = { loaded?: boolean; session?: { getToken(): Promise<string | null> } | null };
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

/** The signed-in user's Clerk session token, sent to Org Brain as `Authorization: Bearer`. */
async function authorization(): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  const clerk = await loadedClerk();
  const token = await clerk?.session?.getToken().catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Web decision actions (docs/frontend/web-api.md §3). */
type DecisionAction = "approve" | "revise" | "reject" | "reject-draft";

/** Error body: `{ error: { code, message, reason?, fieldErrors?, newestCardId? } }` (older endpoints send the fields flat). */
type ErrorBody = {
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
const REPLY_REASONS: Record<string, string> = { card_waiting: "reply_blocked_by_card" };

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

/** Org Brain's run states (org-brain #438) → the web's AgentRunStatus. */
const RUN_STATES: Record<string, AgentRunStatus> = {
  starting: "starting",
  running: "running",
  waiting: "waiting_for_answer",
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
    let res: Response;
    try {
      const auth = { ...(await authorization()), ...extraHeaders };
      res = await fetch(`${baseUrl}${path}`, {
        method,
        credentials: "include",
        headers: body instanceof FormData ? auth : { ...auth, "Content-Type": "application/json" },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      });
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
      const raw = (await res.json().catch(() => ({}))) as ErrorBody & { error?: ErrorBody };
      const payload = raw.error ?? raw;
      throw new ServiceError(STATUS_TO_CODE[res.status] ?? "unavailable", payload.message ?? res.statusText, {
        fieldErrors: payload.fieldErrors,
        conflictId: payload.conflictId,
        reason: payload.reason,
        newestCardId: payload.newestCardId,
        files: payload.files,
        ...(payload.steps && { stages: payload.steps.map((x) => x.stage) }),
        ...(payload.plan?.name && { suggestedName: payload.plan.name }),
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

  /** `named` maps named SSE events (`event: run`) to the listener's events. */
  function sse<T>(path: string, listener: (event: T) => void, named?: Record<string, (data: unknown) => T>) {
    const source = new EventSource(`${baseUrl}${path}`, { withCredentials: true });
    source.onmessage = (e) => listener(JSON.parse(e.data) as T);
    for (const [name, map] of Object.entries(named ?? {})) source.addEventListener(name, (e) => listener(map(JSON.parse((e as MessageEvent<string>).data))));
    return () => source.close();
  }

  const enc = encodeURIComponent;

  /**
   * The signed-in person's active organization, from GET /web/me, read once. Org Brain's
   * project and setup routes need it as `?org=<id>` (web-api.md §2, §6).
   */
  let activeOrg: Promise<{ organizationId: string; userId: string }> | null = null;
  const session = () =>
    (activeOrg ??= call<{ activeOrganizationId: string; user?: { id: string } }>("GET", "/web/me").then(
      (me) => ({ organizationId: me.activeOrganizationId, userId: me.user?.id ?? "" }),
      (e) => {
        activeOrg = null;
        throw e;
      },
    ));
  const withOrg = async (path: string) => `${path}${path.includes("?") ? "&" : "?"}org=${enc((await session()).organizationId)}`;

  /** Review (card) id → project id, learned from reads; decisions are posted under the project. */
  const reviewProjects = new Map<ReviewId, ProjectId>();
  const remember = <T extends Review | Review[]>(value: T): T => {
    for (const r of Array.isArray(value) ? value : [value]) reviewProjects.set(r.id, r.projectId);
    return value;
  };
  const getReview = async (rid: ReviewId) => remember(await call<Review>("GET", `/reviews/${enc(rid)}`));

  /**
   * POST /web/projects/:id/cards/:cardId/decision. One idempotency key per press
   * (the card's, or a new one), sent as the Idempotency-Key header and in the body,
   * and reused when the request is retried after a network failure. 409 not_ready,
   * card_closed / card_replaced and slack_account_needed, and 403, arrive as
   * ServiceError with details.reason for the card to explain.
   */
  async function decide(rid: ReviewId, action: DecisionAction, reason?: string, options?: DecisionOptions): Promise<Review> {
    const projectId = reviewProjects.get(rid) ?? (await getReview(rid)).projectId;
    const idempotencyKey = options?.idempotencyKey ?? newIdempotencyKey();
    const body = { action, ...(reason !== undefined && { reason }), idempotencyKey };
    const path = `/web/projects/${enc(projectId)}/cards/${enc(rid)}/decision`;
    for (let attempt = 1; ; attempt++) {
      try {
        await call("POST", await withOrg(path), body, { "Idempotency-Key": idempotencyKey });
        break;
      } catch (e) {
        if (attempt >= 2 || !(e instanceof ServiceError) || e.code !== "unavailable") throw e;
      }
    }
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
  const toConnections = (s: WireSetup): SetupConnections => ({ connections: s.connections ?? [], blocked: s.blockedConnections ?? [] });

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
      if (e instanceof ServiceError && e.code === "validation") throw new ServiceError("validation", e.message, { fieldErrors: { tor: torFieldError(e.message) } });
      throw e;
    }
    // One call per person; people left from an earlier try who aren't in the team now are removed.
    const wanted = new Map(input.team.map((m) => [m.userId, m.approverFor.map((k) => ORG_BRAIN_STAGE[k])]));
    for (const m of s.team) if (!m.starter && !wanted.has(m.userId)) await call("POST", await setupPath(`/${id}/team`), { userId: m.userId, stages: null });
    for (const [userId, stages] of wanted) {
      try {
        await call("POST", await setupPath(`/${id}/team`), { userId, stages });
      } catch (e) {
        if (e instanceof ServiceError && e.code === "validation" && e.details?.stages)
          throw new ServiceError("validation", e.message, { fieldErrors: { team: "approver_not_allowed" }, userId });
        if (e instanceof ServiceError && e.code === "not_found") throw new ServiceError("validation", e.message, { fieldErrors: { team: "unknown_member" }, userId });
        throw e;
      }
    }
  }

  /** `setup_blocked` covers a broken connection and a step nobody may approve: check the connections again to tell which
   *  (only start and …/check answer with `blockedConnections`). */
  async function blockedReason(id: string, message: string): Promise<ServiceError> {
    const s = await call<WireSetup>("POST", await setupPath(`/${id}/check`));
    if (s.blockedConnections?.length) return new ServiceError("validation", message, { reason: "connections_missing" });
    const steps = (s.uncovered ?? []).map((stage) => STEP_OF_STAGE[stage] ?? stage);
    if (steps.includes("tor")) return new ServiceError("validation", message, { reason: "no_first_step_approver", stages: steps });
    return new ServiceError("validation", message, { reason: "steps_uncovered", stages: steps });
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
        await call("POST", await setupPath(`/${id}/create`), { name: input.name });
      } catch (e) {
        if (e instanceof ServiceError && e.details?.reason === "name_taken")
          throw new ServiceError("conflict", e.message, { ...e.details, fieldErrors: { name: "taken" } });
        if (e instanceof ServiceError && e.details?.reason === "setup_blocked") throw await blockedReason(id, e.message);
        throw e;
      }
    }
    // No event exists for a setup: ask every 3 s until it is done (with projectId) or failed.
    for (const started = Date.now(); ; ) {
      s = await call<WireSetup>("GET", await setupPath(`/${id}`));
      if (s.status === "done" && s.projectId) break;
      if (s.step === "failed") throw new ServiceError("unavailable", "Creating the project failed", { reason: "create_failed" });
      if (Date.now() - started > SETUP_POLL_LIMIT_MS) throw new ServiceError("unavailable", "Creating the project is taking too long", { reason: "create_failed" });
      await new Promise((resolve) => setTimeout(resolve, SETUP_POLL_MS));
    }
    window.sessionStorage.removeItem(SETUP_KEY);
    // The wizard needs only the id (to open the project) and the name (for its toast).
    return { id: s.projectId, name: input.name } as Project;
  }

  return {
    adapter: "http",
    projects: {
      list: () => call("GET", "/projects"),
      get: (id) => call("GET", `/projects/${enc(id)}`),
      // Org Brain's server-side setup, step by step (web-api.md §6; #23).
      create: createProject,
      cancel: (id) => call("POST", `/projects/${enc(id)}/cancel`),
      // PUT /web/projects/:id/approvals?org= (org-brain #492, B9 #84). Org Brain keeps "all" only for a step with two or more approvers.
      updateApprovals: async (id, input) => call("PUT", await withOrg(`/web/projects/${enc(id)}/approvals`), input),
      recordAccess: (id) => call("POST", `/projects/${enc(id)}/access`),
      subscribeList: (listener) => sse("/events/projects", () => listener()),
    },
    setup: {
      // POST /web/setups opens a setup (or …/check re-checks the one this tab opened): its connections lines.
      checkConnections: async () => toConnections(await openSetup()),
    },
    membership: {
      getSession: () => call("GET", "/session"),
      listOrganizationUsers: () => call("GET", "/organization/users"),
      listRoles: () => call("GET", "/organization/roles"),
      listMembers: (id) => call("GET", `/projects/${enc(id)}/members`),
      // Org Brain has no /access route and no per-project role: the project view's `capabilities`
      // say what the person may do, with "project.manage" when they may edit approvals (org-brain #492).
      getAccess: async (id) => {
        const [view, me] = await Promise.all([call<{ capabilities?: ProjectAccess["capabilities"] }>("GET", await withOrg(`/web/projects/${enc(id)}`)), session()]);
        return { projectId: id, userId: me.userId, roleId: "", capabilities: view.capabilities ?? [] };
      },
    },
    invitations: {
      accept: (token, name) => call("POST", "/web/invitations/accept", name ? { token, name } : { token }),
      createLink: (orgId, jobRole) => call("POST", `/web/orgs/${enc(orgId)}/invitations`, jobRole ? { jobRole } : {}),
      sendSlackSignInLinks: (orgId) => call("POST", `/web/orgs/${enc(orgId)}/sign-in-links`),
    },
    stages: {
      list: (id) => call("GET", `/projects/${enc(id)}/stages`),
      get: (id, stage) => call("GET", `/projects/${enc(id)}/stages/${stage}`),
    },
    conversation: {
      listMessages: (id, stage) => call("GET", `/projects/${enc(id)}/stages/${stage}/messages`),
      subscribe: (id, listener) =>
        sse<ConversationEvent>(`/projects/${enc(id)}/events`, listener, {
          // Org Brain's `run` event carries the run's state, not its id: re-read it through runs.getCurrent.
          run: () => ({ type: "run.updated", projectId: id, runId: "" }),
        }),
    },
    questions: {
      get: (qid) => call("GET", `/questions/${enc(qid)}`),
      listForStage: (id, stage) => call("GET", `/projects/${enc(id)}/stages/${stage}/questions`),
      submitAnswer: (qid, input) => call("PUT", `/questions/${enc(qid)}/answer`, input),
      getDraft: (qid) => call("GET", `/questions/${enc(qid)}/draft`),
      saveDraft: (qid, draft) => call("PUT", `/questions/${enc(qid)}/draft`, draft),
      clearDraft: (qid) => call("DELETE", `/questions/${enc(qid)}/draft`),
    },
    approvals: {
      get: getReview,
      listForStage: async (id, stage) => remember(await call<Review[]>("GET", `/projects/${enc(id)}/stages/${stage}/reviews`)),
      getReviewerContext: (rid) => call("GET", `/reviews/${enc(rid)}/me`),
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
        const body = { text: input.text, ...(input.files.length && { files: input.files.map((f) => ({ name: f.name, text: f.text })) }) };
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
      list: (id) => call("GET", `/projects/${enc(id)}/documents`),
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
      get: (id, target, buildId) => call("GET", `/projects/${enc(id)}/previews/${target}${buildId ? `?build=${enc(buildId)}` : ""}`),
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
      createRepository: (name) => call("POST", "/integrations/github/repositories", { name, private: true }),
      validateRepository: (repositoryId, role, applicationRepositoryName) =>
        call("POST", "/integrations/github/repositories/validate", { repositoryId, role, applicationRepositoryName }),
    },
    handoff: {
      get: (id) => call("GET", `/projects/${enc(id)}/handoff`),
    },
    attention: {
      list: () => call("GET", "/me/attention"),
      subscribe: (listener) => sse("/events/attention", () => listener()),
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
          organizations: me.organizations.map((o) => ({ id: o.id, name: o.name })),
        };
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
