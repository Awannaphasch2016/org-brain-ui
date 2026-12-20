// The Playground's catalog contract on the web side (org-brain-ui #209): every model
// reference Org Brain sends becomes plain text, so a shape change cannot crash the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlaygroundCatalog } from "@/domain/playground";
import { modelRef } from "@/domain/playground-labels";

// The shape GET /web/playground/catalog answers with since Org Brain #650 (Ivy, 20 Dec 2026).
const catalog: PlaygroundCatalog = {
  version: 1,
  agents: [
    {
      name: "specification",
      kind: "phase-agent",
      model: { env: ["SPECIFICATION_AGENT_MODEL"], fallback: { id: "deepseek/deepseek-v3", reasoning: "medium" } },
      variants: [
        { index: 0, workflows: ["iso"], model: { id: "deepseek/deepseek-v3", reasoning: "high" } },
        { index: 1, model: null },
      ],
      subagents: [{ name: "srs-writer", kind: "fixed", model: { source: "environment", env: ["SRS_WRITER_MODEL"], fallback: { id: "deepseek/deepseek-v3" } } }],
    },
  ],
  playground: {
    pairs: [{ pair: "srs", agent: "specification", writer: "srs-writer", verifier: "srs-verifier" }],
    models: [
      { name: "deepseek", model: "deepseek/deepseek-v3", prices: { input: 0.27, output: 1.1 } },
      { name: "haiku", model: "anthropic/claude-haiku", prices: null },
    ],
    defaults: { model: "deepseek", threshold: 8, maxRounds: 2 },
    capUsd: 2,
    budget: { capUsd: 2, spentUsd: 0, heldUsd: 0, leftUsd: 2 },
  },
};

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
