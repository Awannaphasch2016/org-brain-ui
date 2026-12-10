/**
 * Real backend adapters (integration boundary).
 *
 * These clients implement the same contracts as the mock adapters against a
 * REST + Server-Sent Events API rooted at NEXT_PUBLIC_WEWEBPLUS_API_URL. The
 * endpoint shapes are documented in docs/frontend/service-contracts.md. UI
 * components never import this file directly; select it with
 * NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http.
 */
import type { ConnectionState, ConversationEvent } from "@/domain/types";
import type { Locale, WeWebPlusServices } from "../contracts";
import { ServiceError, type ServiceErrorCode } from "../errors";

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

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      const auth = await authorization();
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
      // Org Brain answers `{ error: { code, message, reason?, fieldErrors? } }` (web-api.md).
      type ErrorPayload = { message?: string; reason?: string; fieldErrors?: Record<string, string>; conflictId?: string };
      const raw = (await res.json().catch(() => ({}))) as ErrorPayload & { error?: ErrorPayload };
      const payload = raw.error ?? raw;
      throw new ServiceError(STATUS_TO_CODE[res.status] ?? "unavailable", payload.message ?? res.statusText, {
        fieldErrors: payload.fieldErrors,
        conflictId: payload.conflictId,
        reason: payload.reason,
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
      get: (rid) => call("GET", `/reviews/${enc(rid)}`),
      listForStage: (id, stage) => call("GET", `/projects/${enc(id)}/stages/${stage}/reviews`),
      getReviewerContext: (rid) => call("GET", `/reviews/${enc(rid)}/me`),
      recordDocumentOpened: (id, did) => call("POST", `/projects/${enc(id)}/documents/${enc(did)}/opened`),
      approve: (rid) => call("POST", `/reviews/${enc(rid)}/approve`),
      reject: (rid, reason) => call("POST", `/reviews/${enc(rid)}/reject`, { reason }),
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
