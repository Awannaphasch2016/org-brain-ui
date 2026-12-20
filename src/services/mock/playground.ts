import type { PlaygroundBudget, PlaygroundCatalog, PlaygroundRun, PlaygroundStart } from "@/domain/playground";

/** MOCK: the SRS pair from Ivy's spec (#209). Runs finish ~6 s after they start, with made-up scores. */
const CRITERIA = ["Covers every TOR requirement", "Testable requirements", "Clear scope", "Traceability"];
const runs: PlaygroundRun[] = [
  {
    id: "pg_demo_1",
    startedAt: new Date(Date.now() - 3600_000).toISOString(),
    endedAt: new Date(Date.now() - 3400_000).toISOString(),
    status: "accepted",
    settings: { pair: "srs", model: "deepseek", writerModel: "deepseek", verifierModel: "deepseek", threshold: 8, maxRounds: 2, label: "Baseline" },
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
  return {
    version: 1,
    agents: [
      {
        name: "specification",
        kind: "phase-agent",
        step: "srs",
        model: { env: ["SPECIFICATION_AGENT_MODEL"], fallback: { id: "deepseek/deepseek-v3", reasoning: "medium" } },
        variants: [{ index: 0, workflows: ["iso"], model: { id: "deepseek/deepseek-v3", reasoning: "high" } }, { index: 1, model: null }],
        files: { agent: "agents/specification/agent.ts", core: "agents/specification/core.md" },
        tools: ["ask_question", "write_document", "run_unit"],
        subagents: [
          {
            name: "srs-writer",
            kind: "fixed",
            description: "Writes the SRS from the TOR and plan.",
            model: { source: "environment", env: ["SRS_WRITER_MODEL"], fallback: { id: "deepseek/deepseek-v3" } },
            files: { instructions: ["agents/specification/srs-writer.md"], skills: [] },
            tools: [],
            unit: { id: "srs", role: "writer", playground: true },
            output: { type: "object", properties: { markdown: { type: "string" } } },
          },
          {
            name: "srs-verifier",
            kind: "fixed",
            description: "Scores the SRS against the rubric.",
            model: { source: "environment", env: ["SRS_VERIFIER_MODEL"], fallback: { id: "deepseek/deepseek-v3" } },
            files: { instructions: ["agents/specification/srs-verifier.md"] },
            tools: [],
            unit: { id: "srs", role: "verifier", playground: true },
            output: { type: "object", properties: { scores: { type: "array" } } },
          },
        ],
        unit: { id: "srs", playground: true },
      },
      { name: "planner", kind: "phase-agent", step: "plan", tools: ["ask_question"], subagents: [], unit: null },
    ],
    playground: {
      pairs: [{ pair: "srs", agent: "specification", writer: "srs-writer", verifier: "srs-verifier" }],
      models: [
        { name: "deepseek", model: "deepseek/deepseek-v3", prices: { input: 0.27, output: 1.1 } },
        { name: "sonnet", model: "anthropic/claude-sonnet", prices: { input: 3, output: 15 } },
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
  const { input, ...settings } = body;
  const run: PlaygroundRun = { id: `pg_${Date.now()}`, startedAt: new Date().toISOString(), status: "running", settings, input };
  runs.push(run);
  return { run, budget: budget() };
}
