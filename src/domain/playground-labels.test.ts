// The Playground's catalog contract on the web side (org-brain-ui #209): every model
// reference Org Brain sends becomes plain text, so a shape change cannot crash the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog } from "@/domain/playground.fixture";
import { modelRef } from "@/domain/playground-labels";

const isText = (ref: ReturnType<typeof modelRef>) => ref === null || (typeof ref.id === "string" && (ref.reasoning === undefined || typeof ref.reasoning === "string"));

test("every model reference in the catalog becomes text or nothing", () => {
  const refs: unknown[] = [];
  for (const agent of catalog.agents) {
    refs.push(agent.model?.fallback, ...(agent.variants ?? []).map((v) => v.model));
    for (const sub of agent.subagents ?? []) if (sub.model && "fallback" in sub.model) refs.push(sub.model.fallback);
  }
  for (const ref of refs) assert.ok(isText(modelRef(ref)), JSON.stringify(ref));
  assert.deepEqual(modelRef(catalog.agents[0].variants?.[0].model), { id: "deepseek/deepseek-v3", reasoning: "high" });
  assert.equal(modelRef(catalog.agents[0].variants?.[1].model), null);
});

test("an unexpected shape is never passed on as an object", () => {
  assert.deepEqual(modelRef("deepseek/deepseek-v3"), { id: "deepseek/deepseek-v3" });
  assert.equal(modelRef({ reasoning: "high" }), null);
  assert.equal(modelRef({ id: { nested: true } }), null);
  assert.deepEqual(modelRef({ id: "m", reasoning: { level: 3 } }), { id: "m" });
  assert.equal(modelRef(undefined), null);
  assert.equal(modelRef(true), null);
});
