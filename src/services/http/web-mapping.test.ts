// Unknown is a value: a status or decision this app does not recognise is shown as unknown,
// never as a success-like guess (approved, running).
import { test } from "node:test";
import assert from "node:assert/strict";
import { toProjectStatus, toReview, type WireCard } from "@/services/http/web-mapping";

const card = (over: Partial<WireCard>): WireCard =>
  ({
    id: "c1",
    step: "srs",
    state: "decided",
    decision: "approve",
    pullRequest: 1,
    headSha: "abc",
    postedAt: "2026-12-19T00:00:00Z",
    summary: "",
    readiness: { state: "passed", passed: 0, total: 0, checks: [] },
    ...over,
  }) as WireCard;

test("a known project status maps to itself", () => {
  assert.equal(toProjectStatus("completed"), "completed");
  assert.equal(toProjectStatus("setting_up"), "running");
});

test("an unrecognised project status is unknown, not running", () => {
  assert.equal(toProjectStatus("paused_by_someone"), "unknown");
  assert.equal(toProjectStatus(""), "unknown");
});

test("a decided card with a known decision keeps it", () => {
  assert.equal(toReview("p1", card({ decision: "approve" }), undefined).status, "approved");
  assert.equal(toReview("p1", card({ decision: "reject" }), undefined).status, "rejected");
});

test("a decided card with a missing or unrecognised decision is unknown, not approved", () => {
  assert.equal(toReview("p1", card({ decision: null }), undefined).status, "unknown");
  assert.equal(toReview("p1", card({ decision: "" }), undefined).status, "unknown");
  assert.equal(toReview("p1", card({ decision: "approve-ish" }), undefined).status, "unknown");
});

test("an open card is pending and a replaced card is superseded", () => {
  assert.equal(toReview("p1", card({ state: "open", decision: null }), undefined).status, "pending");
  assert.equal(toReview("p1", card({ state: "replaced" }), undefined).status, "superseded");
});

test("a delegate decision without a time has no time, not 1 January 1970", async () => {
  const { toDelegateDecision } = await import("@/services/http/delegate-mapping");
  assert.equal(toDelegateDecision({ id: "d1", action: "answer" }, 0).at, null);
  assert.equal(toDelegateDecision({ id: "d2", at: "2026-12-19T01:00:00Z" }, 0).at, "2026-12-19T01:00:00Z");
});
