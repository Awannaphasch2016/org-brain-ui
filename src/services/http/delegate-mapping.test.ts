// Owner, 19 Dec 2026: the delegation controls' answers (org-brain lib/delegation-controls.mjs,
// lib/agent-api.mjs). Unknown is a value: a missing or unrecognised field never reads as eligible,
// running, "no step marked" or "may change".
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  delegableQuery,
  grantBody,
  toDelegableOptions,
  toDelegateAgents,
  toDelegateDecision,
  toDelegateGrant,
  toDelegationPause,
  toPersonOnlySteps,
} from "@/services/http/delegate-mapping";

// --- GET /web/orgs/:orgId/delegation ---------------------------------------------------------

test("a paused organization reads as paused, with who and when", () => {
  const pause = toDelegationPause({
    organization: { id: "org1", name: "Acme" },
    paused: true,
    by: { id: "u1", name: "Nida" },
    at: "2026-12-19T03:00:00.000Z",
    mayChange: true,
  });
  assert.deepEqual(pause, {
    organization: { id: "org1", name: "Acme" },
    state: "paused",
    by: { id: "u1", name: "Nida" },
    at: "2026-12-19T03:00:00.000Z",
    mayChange: true,
  });
});

test("paused: false reads as active", () => {
  const pause = toDelegationPause({ organization: { id: "org1", name: "Acme" }, paused: false, by: null, at: null, mayChange: false });
  assert.equal(pause.state, "active");
  assert.equal(pause.by, null);
  assert.equal(pause.at, null);
});

test("a missing or unrecognised paused is unknown, not active", () => {
  assert.equal(toDelegationPause({ organization: { id: "org1", name: "Acme" } }).state, "unknown");
  assert.equal(toDelegationPause({ paused: "yes" }).state, "unknown");
  assert.equal(toDelegationPause({ paused: null }).state, "unknown");
  assert.equal(toDelegationPause(null).state, "unknown");
});

test("a missing mayChange is no", () => {
  assert.equal(toDelegationPause({ paused: true }).mayChange, false);
  assert.equal(toDelegationPause({ paused: true, mayChange: "true" }).mayChange, false);
});

test("who paused without a name keeps the id and no name", () => {
  assert.deepEqual(toDelegationPause({ paused: true, by: { id: "u9", name: null } }).by, { id: "u9", name: null });
});

// --- person-only steps --------------------------------------------------------------------------

test("person-only steps map Org Brain's step ids to the web's step keys", () => {
  const read = toPersonOnlySteps({ project: "plant", steps: ["architecture", "srs", "uiux"], mayChange: true }, "plant");
  assert.deepEqual(read, { project: "plant", steps: ["arc", "srs", "uiux"], known: true, mayChange: true });
});

test("an empty list is known: no step is marked", () => {
  const read = toPersonOnlySteps({ project: "plant", steps: [], mayChange: false }, "plant");
  assert.equal(read.known, true);
  assert.deepEqual(read.steps, []);
});

test("a missing list is unknown, not 'no step marked'", () => {
  const read = toPersonOnlySteps({ project: "plant", mayChange: true }, "plant");
  assert.equal(read.known, false);
  assert.equal(toPersonOnlySteps({ steps: "srs" }, "plant").known, false);
  assert.equal(toPersonOnlySteps(undefined, "plant").known, false);
});

test("person-only: a missing mayChange is no; the PUT's answer (no mayChange) is allowed by the caller", () => {
  assert.equal(toPersonOnlySteps({ steps: [] }, "plant").mayChange, false);
  const put = toPersonOnlySteps({ project: "plant", step: "architecture", personOnly: true, steps: ["architecture"] }, "plant", true);
  assert.deepEqual(put, { project: "plant", steps: ["arc"], known: true, mayChange: true });
});

// --- GET /web/agents/:agentId/delegable -----------------------------------------------------

test("delegable options map actions and steps, keeping Org Brain's reason", () => {
  const options = toDelegableOptions({
    options: [
      { action: "phase.approve", phase: "architecture", eligible: false, reason: "decided by a person only" },
      { action: "phase.request_revision", phase: "srs", eligible: true },
      { action: "run.answer", eligible: true },
    ],
  });
  assert.deepEqual(options, [
    { action: "approve", step: "arc", eligible: false, reason: "decided by a person only" },
    { action: "revise", step: "srs", eligible: true, reason: null },
    { action: "run.answer", step: null, eligible: true, reason: null },
  ]);
});

test("an option without eligible: true is not eligible", () => {
  const options = toDelegableOptions({ options: [{ action: "phase.approve" }, { action: "run.check", eligible: "true" }, { action: "run.retry", eligible: 1 }] });
  assert.deepEqual(
    options.map((o) => o.eligible),
    [false, false, false],
  );
});

test("an option without an action is dropped; a missing list is no options", () => {
  assert.deepEqual(toDelegableOptions({ options: [{ eligible: true }] }), []);
  assert.deepEqual(toDelegableOptions({}), []);
  assert.deepEqual(toDelegableOptions(null), []);
});

test("an action this app has no words for is kept as Org Brain named it", () => {
  assert.deepEqual(toDelegableOptions({ options: [{ action: "run.pause", eligible: true }] }), [{ action: "run.pause", step: null, eligible: true, reason: null }]);
});

test("the delegable query names the project and its steps as Org Brain's ids, or new projects", () => {
  assert.equal(delegableQuery({ project: "plant", steps: ["arc", "srs"] }), "project=plant&phases=architecture%2Csrs");
  assert.equal(delegableQuery({ project: "plant", steps: [] }), "project=plant&phases=*");
  assert.equal(delegableQuery({ project: "new", steps: [] }), "newProjects=1&phases=*");
});

// --- grants -------------------------------------------------------------------------------------

test("a grant body always names its actions: there is no everything", () => {
  const body = grantBody({ project: "plant", steps: ["arc"], actions: ["approve", "run.answer"], expiresAt: "2027-01-01T00:00:00.000Z" });
  assert.deepEqual(body, { project: "plant", phases: ["architecture"], actions: ["approve", "run.answer"], expiresAt: "2027-01-01T00:00:00.000Z" });
  assert.ok(!("everything" in body));
  assert.deepEqual(grantBody({ project: "new", steps: [], actions: ["project.create"], expiresAt: "x" }), {
    newProjects: true,
    phases: ["*"],
    actions: ["project.create"],
    expiresAt: "x",
  });
});

test("a grant's excludedPersonOnly maps to web step keys", () => {
  const g = toDelegateGrant({ id: "g1", project: "plant", phases: ["*"], actions: ["phase.approve"], excludedPersonOnly: ["architecture", "testing"] });
  assert.deepEqual(g.excludedPersonOnly, ["arc", "tst"]);
});

test("a grant without excludedPersonOnly, or with a non-list, excludes nothing", () => {
  assert.deepEqual(toDelegateGrant({ id: "g1", covers: "new-projects", project: null, phases: ["*"], actions: ["run.answer"] }).excludedPersonOnly, []);
  assert.deepEqual(toDelegateGrant({ id: "g1", excludedPersonOnly: null }).excludedPersonOnly, []);
});

test("GET /web/agents carries each grant's exclusions", () => {
  const [agent] = toDelegateAgents({
    agents: [{ id: "a1", name: "Helper", grants: [{ id: "g1", project: "plant", phases: ["srs", "architecture"], actions: ["phase.approve"], excludedPersonOnly: ["architecture"] }], decisions: [] }],
  });
  assert.deepEqual(agent.grants[0].excludedPersonOnly, ["arc"]);
});

// --- decisions ------------------------------------------------------------------------------

test("a delegate agent's decision keeps its reason; a refusal too", () => {
  const made = toDelegateDecision({ at: "2026-12-19T01:00:00Z", refused: false, project: "plant", stage: "srs", action: "approve", outcome: "approved", reason: "All checks passed and the SRS matches the ToR." }, 0);
  assert.equal(made.refused, false);
  assert.equal(made.reason, "All checks passed and the SRS matches the ToR.");
  const refused = toDelegateDecision({ at: "2026-12-19T01:00:00Z", refused: true, action: "phase.approve", reason: "decided by a person only" }, 1);
  assert.equal(refused.refused, true);
  assert.equal(refused.reason, "decided by a person only");
});

test("a decision without a reason has none", () => {
  assert.equal(toDelegateDecision({ at: "2026-12-19T01:00:00Z", action: "approve", reason: null }, 0).reason, undefined);
});
