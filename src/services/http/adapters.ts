/**
 * Real backend adapters (integration boundary).
 *
 * These clients implement the same contracts as the mock adapters against a
 * REST + Server-Sent Events API rooted at NEXT_PUBLIC_WEWEBPLUS_API_URL. The
 * endpoint shapes are documented in docs/frontend/service-contracts.md. UI
 * components never import this file directly; select it with
 * NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http.
 */
import type { ConnectionState, ConversationEvent, ProjectId, Review, ReviewId } from "@/domain/types";
import type { DecisionOptions, Locale, WeWebPlusServices } from "../contracts";
import { ServiceError, type ServiceErrorCode } from "../errors";
import { newIdempotencyKey } from "../idempotency";

const STATUS_TO_CODE: Record<number, ServiceErrorCode> = {
  400: "validation",
  422: "validation",
  401: "permission",
  403: "permission",
  404: "not_found",
  409: "conflict",
  503: "unavailable",
};

/** The signed-in user's Clerk session token, sent to Org Brain as `Authorization: Bearer`. */
async function authorization(): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  const clerk = (window as unknown as { Clerk?: { session?: { getToken(): Promise<string | null> } | null } }).Clerk;
  const token = await clerk?.session?.getToken().catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Web decision actions (docs/frontend/web-api.md §3). */
type DecisionAction = "approve" | "revise" | "reject" | "reject-draft";

/** Error body: `{ error: { code, message, reason?, fieldErrors?, newestCardId? } }` (older endpoints send the fields flat). */
type ErrorBody = { message?: string; reason?: string; fieldErrors?: Record<string, string>; conflictId?: string; newestCardId?: string };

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

  function sse<T>(path: string, listener: (event: T) => void) {
    const source = new EventSource(`${baseUrl}${path}`, { withCredentials: true });
    source.onmessage = (e) => listener(JSON.parse(e.data) as T);
    return () => source.close();
  }

  const enc = encodeURIComponent;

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
        await call("POST", path, body, { "Idempotency-Key": idempotencyKey });
        break;
      } catch (e) {
        if (attempt >= 2 || !(e instanceof ServiceError) || e.code !== "unavailable") throw e;
      }
    }
    return getReview(rid);
  }

  return {
    adapter: "http",
    projects: {
      list: () => call("GET", "/projects"),
      get: (id) => call("GET", `/projects/${enc(id)}`),
      create: (input) => call("POST", "/projects", input),
      cancel: (id) => call("POST", `/projects/${enc(id)}/cancel`),
      recordAccess: (id) => call("POST", `/projects/${enc(id)}/access`),
      subscribeList: (listener) => sse("/events/projects", () => listener()),
    },
    membership: {
      getSession: () => call("GET", "/session"),
      listOrganizationUsers: () => call("GET", "/organization/users"),
      listRoles: () => call("GET", "/organization/roles"),
      listMembers: (id) => call("GET", `/projects/${enc(id)}/members`),
      getAccess: (id) => call("GET", `/projects/${enc(id)}/access`),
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
      subscribe: (id, listener) => sse<ConversationEvent>(`/projects/${enc(id)}/events`, listener),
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
      createFolder: (id, parentId, name) => call("POST", `/projects/${enc(id)}/inputs/folders`, { parentId, name }),
      upload: (id, parentId, files, strategy) => call("POST", `/projects/${enc(id)}/inputs/files`, { parentId, files, strategy }),
      uploadAnswerAttachment: (id, file) => call("POST", `/projects/${enc(id)}/inputs/answer-attachments`, file),
      rename: (id, nid, name) => call("PATCH", `/projects/${enc(id)}/inputs/${enc(nid)}`, { name }),
      move: (id, nid, parentId) => call("PATCH", `/projects/${enc(id)}/inputs/${enc(nid)}`, { parentId }),
      remove: (id, nid) => call("DELETE", `/projects/${enc(id)}/inputs/${enc(nid)}`),
      replaceFile: (id, nid, file) => call("PUT", `/projects/${enc(id)}/inputs/${enc(nid)}/content`, file),
      saveText: (id, nid, text) => call("PUT", `/projects/${enc(id)}/inputs/${enc(nid)}/text`, { text }),
      download: (id, nid) => blobCall(`/projects/${enc(id)}/inputs/${enc(nid)}/download`),
      proposeOrganization: (files) => call("POST", "/setup/inputs/organize", { files }),
    },
    previews: {
      get: (id, target) => call("GET", `/projects/${enc(id)}/previews/${target}`),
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
