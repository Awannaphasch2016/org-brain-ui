// W0-6 (owner, 2026-12-19): a new grant starts narrow. Gate decisions are delegated
// only when the person ticks them, never by default; there is no "everything" grant (19 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DELEGATE_ACTIONS, GATE_DECISION_ACTIONS, NARROW_DEFAULT_ACTIONS } from "@/domain/types";

test("a new grant starts with no gate decision", () => {
  for (const action of GATE_DECISION_ACTIONS) assert.ok(!NARROW_DEFAULT_ACTIONS.includes(action), action);
});

test("the narrow default is answering questions and running checks, both delegable", () => {
  assert.deepEqual([...NARROW_DEFAULT_ACTIONS], ["run.answer", "run.check"]);
  for (const action of NARROW_DEFAULT_ACTIONS) assert.ok(DELEGATE_ACTIONS.includes(action), action);
});

test("gate decisions can still be delegated when the person ticks them", () => {
  for (const action of GATE_DECISION_ACTIONS) assert.ok(DELEGATE_ACTIONS.includes(action), action);
});
