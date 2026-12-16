/**
 * Org Brain's delegate-agent routes (#129) → the web's DelegateAgent types.
 *
 * Every call carries the Clerk token and `?org=`:
 *   GET  /web/agents                         agents with `grants` and their last 20 `decisions`
 *   POST /web/agents { name }                → { agent, key }   (the key is returned once)
 *   POST /web/agents/:agentId/keys           → { key }
 *   POST /web/agents/:agentId/grants { project, phases, actions, expiresAt } | { newProjects: true, phases, … }
 *   POST /web/agent-grants/:grantId/revoke
 *   POST /web/agents/:agentId/disable
 *
 * The exact response shapes were not yet confirmed on #129 when this was written, so the
 * readers below accept the field names the issue uses and their obvious variants, and the
 * whole mapping lives here, in one place, to correct once Org Brain confirms them.
 */
import type { DelegateAgent, DelegateDecision, DelegateGrant, DelegateGrantInput, StageKey } from "@/domain/types";

/** Org Brain's step ids ↔ the web's step keys (the same table as adapters.ts). */
export const ORG_BRAIN_STEP: Record<StageKey, string> = {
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
const WEB_STEP: Record<string, StageKey> = Object.fromEntries(Object.entries(ORG_BRAIN_STEP).map(([k, v]) => [v, k as StageKey]));
/** An Org Brain step id as the web's step key; ids the web has no step for (such as `uiux`) are kept as given. */
const webStep = (id: string): StageKey | string => WEB_STEP[id] ?? (id in ORG_BRAIN_STEP ? (id as StageKey) : id);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : undefined);
const pick = (o: Obj, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

/** `project: "id"`, `project: { id, name }`, or `projectId` + `projectName`. */
function projectOf(o: Obj): { id: string; name: string } | null {
  const p = pick(o, "project");
  if (isObj(p)) {
    const id = str(pick(p, "id", "projectId"));
    return id ? { id, name: str(pick(p, "name", "title")) ?? id } : null;
  }
  const id = str(p) ?? str(pick(o, "projectId"));
  return id ? { id, name: str(pick(o, "projectName")) ?? id } : null;
}

/** `phases` (or `steps`): `["*"]` or no list means every step. */
function stepsOf(o: Obj): (StageKey | string)[] {
  const raw = pick(o, "phases", "steps", "stages");
  const list = Array.isArray(raw) ? raw.map(str).filter((x): x is string => !!x) : [];
  return list.includes("*") ? [] : list.map(webStep);
}

/** Org Brain returns a grant's actions as permission names (`phase.approve`); the web keeps the short ones. */
const ACTION: Record<string, string> = {
  "phase.approve": "approve",
  "phase.reject": "reject",
  "phase.request_revision": "revise",
  request_revision: "revise",
};
const actionOf = (a: string) => ACTION[a] ?? a;

export function toDelegateGrant(raw: unknown): DelegateGrant {
  const o = isObj(raw) ? raw : {};
  const project = projectOf(o);
  const actions = pick(o, "actions");
  const covers = str(pick(o, "covers", "scope"));
  const everything = pick(o, "everything") === true || covers === "all";
  return {
    id: str(pick(o, "id", "grantId")) ?? "",
    ...(everything ? { everything: true } : {}),
    project,
    // `covers: "new-projects"` with `project: null` (Org Brain's GET /web/agents, #129).
    newProjects: !everything && (pick(o, "newProjects") === true || (!project && (covers === "new-projects" || covers === "new_projects"))),
    steps: stepsOf(o),
    actions: Array.isArray(actions) ? [...new Set(actions.map(str).filter((x): x is string => !!x).map(actionOf))] : [],
    expiresAt: str(pick(o, "expiresAt", "expires_at")) ?? null,
    createdAt: str(pick(o, "createdAt", "created_at")),
    revokedAt: str(pick(o, "revokedAt", "revoked_at")) ?? null,
  };
}

/** A decision or a refusal: `refused: true`, or an outcome/result/status of refused, denied or rejected_by_policy. */
export function toDelegateDecision(raw: unknown, index: number): DelegateDecision {
  const o = isObj(raw) ? raw : {};
  const outcome = str(pick(o, "outcome", "result", "status"))?.toLowerCase();
  const refused = pick(o, "refused") === true || pick(o, "ok") === false || (!!outcome && /refus|denied|forbidden|blocked/.test(outcome));
  const step = str(pick(o, "phase", "step", "stage"));
  const reason = pick(o, "reason", "refusal", "error", "message");
  return {
    id: str(pick(o, "id", "decisionId")) ?? `${index}`,
    at: str(pick(o, "at", "createdAt", "decidedAt", "created_at")) ?? new Date(0).toISOString(),
    project: projectOf(o),
    step: step ? webStep(step) : null,
    action: ((a) => (a ? actionOf(a) : null))(str(pick(o, "action"))),
    refused,
    reason: isObj(reason) ? str(pick(reason, "message", "reason")) : str(reason),
  };
}

export function toDelegateAgent(raw: unknown): DelegateAgent {
  const o = isObj(raw) ? raw : {};
  const owner = pick(o, "owner", "principal", "user");
  // `owner: { id, name }` (org-brain #567); before it, only `createdBy` (an id).
  const ownerId = isObj(owner) ? str(pick(owner, "id", "userId")) : (str(owner) ?? str(pick(o, "ownerId", "createdBy", "principalUserId", "userId")));
  const ownerName = (isObj(owner) ? str(pick(owner, "name", "displayName")) : undefined) ?? str(pick(o, "ownerName", "principalName"));
  const status = str(pick(o, "status", "state"))?.toLowerCase();
  const grants = pick(o, "grants");
  const decisions = pick(o, "decisions");
  return {
    id: str(pick(o, "id", "agentId")) ?? "",
    name: str(pick(o, "name")) ?? "",
    owner: ownerId ? { id: ownerId, name: ownerName ?? ownerId } : null,
    disabled: pick(o, "disabled") === true || !!pick(o, "disabledAt", "disabled_at") || status === "disabled",
    createdAt: str(pick(o, "createdAt", "created_at")),
    grants: Array.isArray(grants) ? grants.map(toDelegateGrant) : [],
    decisions: (Array.isArray(decisions) ? decisions.map(toDelegateDecision) : []).sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/** `GET /web/agents`: a list, or `{ agents: [...] }`. */
export const toDelegateAgents = (raw: unknown): DelegateAgent[] =>
  (Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.agents) ? raw.agents : []).map(toDelegateAgent);

/** `{ key }`, `{ key: { secret } }` or `{ secret }`. */
export function keyOf(raw: unknown): string {
  const o = isObj(raw) ? raw : {};
  const k = pick(o, "key", "secret", "token");
  return (isObj(k) ? str(pick(k, "secret", "key", "token", "value")) : str(k)) ?? "";
}

/** The grant body Org Brain takes (#129). */
export function grantBody(input: DelegateGrantInput) {
  if (input.everything) return { everything: true, expiresAt: input.expiresAt };
  const phases = input.steps.length ? input.steps.map((s) => ORG_BRAIN_STEP[s]) : ["*"];
  return input.project === "new"
    ? { newProjects: true, phases, actions: input.actions, expiresAt: input.expiresAt }
    : { project: input.project, phases, actions: input.actions, expiresAt: input.expiresAt };
}
