/**
 * MOCK ONLY — example cost figures for the organization in the mock store, so
 * the Costs page can be demonstrated before it reads Org Brain. Deterministic:
 * the same store gives the same figures. Every run belongs to a project of
 * this organization; nothing here comes from another organization.
 */
import type { CostArchitectureStats, CostPerson, CostReport, CostRun, CostStep } from "@/domain/types";
import type { MockDb } from "./db";

const STAGES = ["tor", "project-plan", "srs", "architecture", "planning", "implementation", "testing", "uat", "release", "closure"] as const;
/** Typical model cost of each step, in US dollars. */
const STAGE_COST = [0.22, 0.18, 0.64, 0.52, 0.31, 2.14, 0.61, 0.38, 0.24, 0.17];
const STAGE_CALLS = [6, 4, 9, 8, 5, 22, 9, 6, 4, 3];

const PAST_PROJECTS = [
  "room-booking", "lunch-poll", "expense-tracker", "team-wiki", "visitor-log", "leave-requests", "asset-register",
  "event-signup", "helpdesk-lite", "menu-board", "parking-permits", "training-tracker", "supplier-portal", "feedback-box",
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const DAY = 24 * 3600 * 1000;

function quantile(sorted: number[], q: number) {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function mockCostReport(db: MockDb, since: string | undefined, now: Date): CostReport {
  const rand = rng(7);
  const users = db.users;
  const runs: CostRun[] = [];
  const steps: CostStep[] = [];

  const addRun = (projectKey: string, userIndex: number, startedAt: Date, stagesDone: number, complete: boolean) => {
    let t = startedAt.getTime();
    let cost = 0;
    let calls = 0;
    let failed = 0;
    for (let i = 0; i < stagesDone; i++) {
      const factor = 0.7 + rand() * 0.7;
      const stepCost = Math.round(STAGE_COST[i] * factor * 100) / 100;
      const stepCalls = Math.max(1, Math.round(STAGE_CALLS[i] * factor));
      const stepFailed = rand() < 0.12 ? 1 : 0;
      const duration = Math.round(stepCalls * (3000 + rand() * 4000));
      steps.push({
        projectKey,
        architecture: "v2-eve",
        stage: STAGES[i],
        agent: STAGES[i],
        revisions: rand() < 0.15 ? 1 : 0,
        startedAt: new Date(t).toISOString(),
        endedAt: new Date(t + duration).toISOString(),
        calls: stepCalls,
        inputTokens: stepCalls * 6200,
        outputTokens: stepCalls * 540,
        cachedTokens: stepCalls * 2100,
        durationMs: duration,
        costUsd: stepCost,
        callsWithoutCost: 0,
        failedCalls: stepFailed,
        basis: "measured",
      });
      t += duration + 6 * 3600 * 1000;
      cost += stepCost;
      calls += stepCalls;
      failed += stepFailed;
    }
    const user = users[userIndex % users.length];
    runs.push({
      projectKey,
      architecture: "v2-eve",
      status: complete ? "complete" : "in-progress",
      startedAt: startedAt.toISOString(),
      endedAt: new Date(t).toISOString(),
      userId: user?.id ?? null,
      userName: user?.name ?? null,
      calls,
      inputTokens: calls * 6200,
      outputTokens: calls * 540,
      cachedTokens: calls * 2100,
      durationMs: 0,
      costUsd: Math.round(cost * 100) / 100,
      callsWithoutCost: 0,
      failedCalls: failed,
      basis: "measured",
    });
  };

  PAST_PROJECTS.forEach((key, i) => addRun(key, i % 3, new Date(now.getTime() - (80 - i * 5) * DAY), STAGES.length, true));
  // The organization's current projects, still running.
  Object.values(db.projects).forEach((project, i) => addRun(project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), i, new Date(now.getTime() - (4 + i) * DAY), 3 + (i % 4), false));

  const inRange = (iso: string) => !since || iso >= since;
  const keptRuns = runs.filter((r) => inRange(r.startedAt));
  const keys = new Set(keptRuns.map((r) => r.projectKey));
  const keptSteps = steps.filter((s) => keys.has(s.projectKey));

  const people = new Map<string, CostPerson>();
  for (const run of keptRuns) {
    const id = run.userId ?? "unknown";
    const p = people.get(id) ?? { userId: run.userId, userName: run.userName ?? "", runs: 0, calls: 0, costUsd: 0, callsWithoutCost: 0, basis: "measured" as const };
    p.runs += 1;
    p.calls += run.calls;
    p.costUsd = Math.round((p.costUsd + run.costUsd) * 100) / 100;
    people.set(id, p);
  }

  const complete = keptRuns.filter((r) => r.status === "complete").map((r) => r.costUsd).sort((a, b) => a - b);
  const architectures: CostArchitectureStats[] = [];
  if (complete.length) {
    const mean = complete.reduce((a, b) => a + b, 0) / complete.length;
    const sd = Math.sqrt(complete.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, complete.length - 1));
    architectures.push({
      architecture: "v2-eve",
      n: complete.length,
      mean,
      median: quantile(complete, 0.5),
      sd,
      p75: quantile(complete, 0.75),
      p90: quantile(complete, 0.9),
      p95: quantile(complete, 0.95),
      min: complete[0],
      max: complete[complete.length - 1],
      basis: "measured",
    });
  }

  return {
    organization: { id: db.organization.id, name: db.organization.name },
    since: since ?? "1970-01-01T00:00:00.000Z",
    until: now.toISOString(),
    dataSince: new Date(now.getTime() - 80 * DAY).toISOString(),
    runs: keptRuns,
    steps: keptSteps,
    users: [...people.values()].sort((a, b) => b.costUsd - a.costUsd),
    architectures,
    runsNotComplete: keptRuns.length - complete.length,
    unattributed: [],
  };
}
