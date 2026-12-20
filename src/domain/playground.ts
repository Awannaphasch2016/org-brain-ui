/**
 * Agent Playground (org-brain-ui #209, Ivy's spec; Org Brain PR #650): platform owners run the SRS
 * writer + verifier pair alone with chosen settings and compare playground runs. Shapes follow
 * GET /web/playground/catalog and GET/POST /web/playground/runs.
 */

export interface PlaygroundBudget {
  capUsd: number;
  spentUsd: number;
  heldUsd: number;
  leftUsd: number;
}

export interface PlaygroundModelRef {
  id: string;
  reasoning?: string | null;
}

export interface PlaygroundSubagent {
  name: string;
  kind: "fixed" | "harness";
  description?: string;
  model?: { source: "environment"; env?: string[]; fallback?: PlaygroundModelRef } | { source: "harness"; definitionModel?: string | null; variants?: PlaygroundModelRef[] };
  files?: { agent?: string; instructions?: string[]; skills?: string[] };
  skills?: string[];
  tools?: string[];
  unit?: { id: string; role: "writer" | "verifier"; rubric?: string; playground?: boolean } | null;
  output?: unknown;
}

export interface PlaygroundAgent {
  name: string;
  kind: string;
  step?: string | null;
  dir?: string;
  model?: { env?: string[]; fallback?: PlaygroundModelRef; variants?: PlaygroundModelRef[] };
  files?: { agent?: string; core?: string | null };
  tools?: string[];
  variants?: { index: number; workflows?: string[]; model?: PlaygroundModelRef | null; core?: string; instructions?: string[]; skills?: { name: string; file: string }[]; subagents?: string[]; loop?: unknown; execution?: string | null }[];
  subagents?: PlaygroundSubagent[];
  unit?: { id: string; tool?: string; writer?: string; verifier?: string; rubric?: string; playground?: boolean } | null;
  input?: { kind: string; runsAlone: boolean };
}

export interface PlaygroundModel {
  name: string;
  model: string;
  host?: string;
  prices?: { input: number; output: number; cacheRead?: number } | null;
}

export interface PlaygroundCatalog {
  version: number;
  generatedFrom?: string[];
  agents: PlaygroundAgent[];
  playground: {
    pairs: { pair: string; agent: string; writer: string; verifier: string }[];
    models: PlaygroundModel[];
    defaults: { model: string; threshold: number; maxRounds: number };
    capUsd: number;
    budget: PlaygroundBudget;
  };
}

export interface PlaygroundSettings {
  pair: string;
  model?: string;
  writerModel?: string;
  verifierModel?: string;
  threshold?: number;
  maxRounds?: number;
  extraInstructions?: string;
  verifierInstructions?: string;
  label?: string;
}

export interface PlaygroundRun {
  id: string;
  startedAt: string;
  endedAt?: string;
  status: "running" | "accepted" | "escalated" | "failed";
  reason?: string;
  settings: PlaygroundSettings;
  scores?: { criterion: string; score: number | null; evidence?: string; passed?: boolean }[];
  findings?: { text: string; kind: "writer" | "person" | "unit" }[];
  costUsd?: number;
  durationMs?: number;
  input?: string;
  output?: string;
}

export type PlaygroundStart = PlaygroundSettings & { input: string };
