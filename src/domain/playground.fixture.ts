import type { PlaygroundCatalog } from "./playground";

// GET /web/playground/catalog as Org Brain answers since #650, with every field its
// contract requires (src/contracts/playground.schema.json). Typed as PlaygroundCatalog,
// so tsc fails if the domain type drifts from it; a test checks it against the schema.
export const catalog: PlaygroundCatalog = {
  version: 1,
  generatedFrom: ["agents/specification/agent.ts"],
  agents: [
    {
      name: "specification",
      kind: "phase-agent",
      step: "srs",
      dir: "agents/specification",
      model: { env: ["SPECIFICATION_AGENT_MODEL"], fallback: { id: "deepseek/deepseek-v3", reasoning: "medium" }, variants: [] },
      files: { agent: "agents/specification/agent.ts", core: null },
      tools: ["run_unit"],
      variants: [
        { index: 0, workflows: ["iso"], model: { id: "deepseek/deepseek-v3", reasoning: "high" }, core: "agents/specification/core.md", instructions: [], skills: [], subagents: [], loop: null, execution: null },
        { index: 1, workflows: [], model: null, core: "agents/specification/core.md", instructions: [], skills: [{ name: "srs", file: "skills/srs.md" }], subagents: [], loop: {}, execution: "harness" },
      ],
      subagents: [
        {
          name: "srs-writer",
          kind: "fixed",
          description: "Writes the SRS.",
          model: { source: "environment", env: ["SRS_WRITER_MODEL"], fallback: { id: "deepseek/deepseek-v3", reasoning: null } },
          files: { agent: "agents/specification/srs-writer.ts", instructions: [], skills: [] },
          skills: [],
          tools: [],
          unit: { id: "srs", role: "writer", rubric: "rubric.md", playground: true },
          output: null,
        },
        {
          name: "reviewer",
          kind: "harness",
          description: "A harness subagent.",
          model: { source: "harness", definitionModel: null, variants: [{ id: "anthropic/claude-haiku" }] },
          files: { agent: "agents/specification/reviewer.ts", instructions: [], skills: [] },
          skills: [],
          tools: [],
          unit: null,
          output: {},
        },
      ],
      unit: { id: "srs", tool: "run_unit", writer: "srs-writer", verifier: "srs-verifier", rubric: "rubric.md", playground: true },
      input: { kind: "tor", runsAlone: true },
    },
  ],
  playground: {
    pairs: [{ pair: "srs", agent: "specification", writer: "srs-writer", verifier: "srs-verifier" }],
    models: [
      { name: "deepseek", model: "deepseek/deepseek-v3", host: "openrouter", prices: { input: 0.27, output: 1.1, cacheRead: 0.07 } },
      { name: "haiku", model: "anthropic/claude-haiku", host: "openrouter", prices: null },
    ],
    defaults: { model: "deepseek", threshold: 8, maxRounds: 2 },
    capUsd: 2,
    budget: { capUsd: 2, spentUsd: 0, heldUsd: 0, leftUsd: 2 },
  },
};
