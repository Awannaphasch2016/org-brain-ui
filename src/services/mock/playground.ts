import type { PlaygroundBudget, PlaygroundCatalog, PlaygroundRun, PlaygroundStart } from "@/domain/playground";

/** MOCK: the SRS pair from Ivy's spec (#209). Runs finish ~6 s after they start, with made-up scores. */
const CRITERIA = ["Covers every TOR requirement", "Testable requirements", "Clear scope", "Traceability"];
const runs: PlaygroundRun[] = [
  {
    id: "pg_demo_1",
    startedAt: new Date(Date.now() - 3600_000).toISOString(),
    endedAt: new Date(Date.now() - 3400_000).toISOString(),
    status: "accepted",
    settings: { pair: "srs", model: "deepseek", writerModel: "deepseek", verifierModel: "deepseek", threshold: 8, maxRounds: 2, extraInstructions: "", verifierInstructions: "", label: "Baseline" },
    scores: CRITERIA.map((criterion, i) => ({ criterion, score: [9, 8, 8, 9][i], evidence: "Section 3 lists each TOR item.", passed: true })),
    findings: [{ text: "Non-functional requirements are brief.", kind: "unit" }],
    costUsd: 0.21,
    durationMs: 200_000,
    input: "TOR: a lunch poll for the office…",
    output: "# SRS\n\n## 1. Scope\nA lunch poll…",
  },
];
let spent = 0.21;

function budget(): PlaygroundBudget {
  const held = runs.filter((r) => r.status === "running").length * 0.25;
  return { capUsd: 2, spentUsd: spent, heldUsd: held, leftUsd: Math.max(0, 2 - spent - held) };
}

function settle() {
  for (const r of runs) {
    if (r.status === "running" && Date.now() - Date.parse(r.startedAt) > 6000) {
      const low = (r.settings.threshold ?? 8) > 8;
      r.status = low ? "escalated" : "accepted";
      r.endedAt = new Date().toISOString();
      r.scores = CRITERIA.map((criterion, i) => ({ criterion, score: [9, 7, 8, 8][i], evidence: "Mock evidence.", passed: [9, 7, 8, 8][i] >= (r.settings.threshold ?? 8) }));
      r.findings = [{ text: "Two requirements have no acceptance test.", kind: "unit" }];
      r.costUsd = 0.18;
      r.durationMs = 6000;
      r.output = `# SRS (${r.settings.label || r.id})\n\n## 1. Scope\n…`;
      spent += 0.18;
    }
  }
}

export function mockPlaygroundCatalog(): PlaygroundCatalog {
  // Every field Org Brain's contract requires (src/contracts/playground.schema.json; a test checks it).
  const deepseek = { id: "deepseek/deepseek-v3", reasoning: "medium" };
  return {
    version: 1,
    generatedFrom: ["agents/specification/agent.ts", "lib/playground-contract.mjs"],
    agents: [
      {
        name: "specification",
        kind: "phase-agent",
        step: "srs",
        dir: "agents/specification",
        model: { env: ["SPECIFICATION_AGENT_MODEL"], fallback: deepseek, variants: [{ id: "deepseek/deepseek-v3", reasoning: "high" }] },
        files: { agent: "agents/specification/agent.ts", core: "agents/specification/core.md" },
        tools: ["ask_question", "write_document", "run_unit"],
        variants: [
          { index: 0, workflows: ["iso"], model: { id: "deepseek/deepseek-v3", reasoning: "high" }, core: "agents/specification/core.md", instructions: [], skills: [], subagents: ["srs-writer", "srs-verifier"], loop: null, execution: null },
          { index: 1, workflows: [], model: null, core: "agents/specification/core.md", instructions: [], skills: [], subagents: [], loop: null, execution: null },
        ],
        subagents: [
          {
            name: "srs-writer",
            kind: "fixed",
            description: "Writes the SRS from the TOR and plan.",
            model: { source: "environment", env: ["SRS_WRITER_MODEL"], fallback: { id: "deepseek/deepseek-v3" } },
            files: { agent: "agents/specification/srs-writer.ts", instructions: ["agents/specification/srs-writer.md"], skills: [] },
            skills: [],
            tools: [],
            unit: { id: "srs", role: "writer", rubric: "knowledge/rubrics/srs.md", playground: true },
            output: { type: "object", properties: { markdown: { type: "string" } } },
          },
          {
            name: "srs-verifier",
            kind: "fixed",
            description: "Scores the SRS against the rubric.",
            model: { source: "environment", env: ["SRS_VERIFIER_MODEL"], fallback: { id: "deepseek/deepseek-v3" } },
            files: { agent: "agents/specification/srs-verifier.ts", instructions: ["agents/specification/srs-verifier.md"], skills: [] },
            skills: [],
            tools: [],
            unit: { id: "srs", role: "verifier", rubric: "knowledge/rubrics/srs.md", playground: true },
            output: { type: "object", properties: { scores: { type: "array" } } },
          },
        ],
        unit: { id: "srs", tool: "run_unit", writer: "srs-writer", verifier: "srs-verifier", rubric: "knowledge/rubrics/srs.md", playground: true },
        input: { kind: "tor", runsAlone: false },
      },
      {
        name: "planner",
        kind: "phase-agent",
        step: "plan",
        dir: "agents/planner",
        model: { env: ["PLANNER_AGENT_MODEL"], fallback: deepseek, variants: [] },
        files: { agent: "agents/planner/agent.ts", core: null },
        tools: ["ask_question"],
        variants: [],
        subagents: [],
        unit: null,
        input: { kind: "srs", runsAlone: false },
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
      budget: budget(),
    },
  };
}

export function mockPlaygroundRuns(ids?: string[]) {
  settle();
  const list = ids?.length ? runs.filter((r) => ids.includes(r.id)) : runs;
  return { runs: [...list].sort((a, b) => b.startedAt.localeCompare(a.startedAt)), budget: budget() };
}

export function mockPlaygroundStart(body: PlaygroundStart) {
  const { input, ...given } = body;
  // Org Brain answers with every setting filled in (the runs contract requires them).
  const model = given.model ?? "deepseek";
  const writerModel = given.writerModel ?? model;
  const settings = { ...given, model, writerModel, verifierModel: given.verifierModel ?? writerModel, threshold: given.threshold ?? 8, maxRounds: given.maxRounds ?? 2, extraInstructions: given.extraInstructions ?? "", verifierInstructions: given.verifierInstructions ?? "", label: given.label ?? "" };
  const run: PlaygroundRun = { id: `pg_${Date.now()}`, startedAt: new Date().toISOString(), status: "running", settings, input };
  runs.push(run);
  return { run, budget: budget() };
}
