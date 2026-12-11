/**
 * MOCK ONLY — serializable simulation-engine state. Everything here must be
 * JSON-safe because it is persisted so the simulation resumes after refresh.
 */
import type { MessageKind, Reference, StageKey } from "@/domain/types";

export type HandlerName =
  | "tor.afterQuestions"
  | "tor.readInputs"
  | "bld.firstBuild"
  | "bld.secondBuild"
  | "code.application"
  | "code.release"
  | "tst.afterPerformance"
  | "tst.defectFix"
  | "tst.retest"
  | "tst.browserVerify"
  | "bld.defectFix"
  | "uat.run"
  | "uat.afterExclusion"
  | "rel.finish"
  | "rejection.afterClarification"
  | "rejection.plan"
  | "rejection.afterPlan"
  | "rejection.redo"
  | "closure.finalize"
  | "closure.publish"
  | "closure.verify"
  | "iss.setup"
  | "rel.deploy";

export type Step =
  | { t: "say"; text: string; refs?: Reference[]; kind?: Extract<MessageKind, "text" | "status"> }
  | { t: "pause"; ms: number }
  | { t: "docs"; keys: string[] }
  | { t: "docs.finish"; keys: string[] }
  | { t: "ask"; questions: string[]; then?: HandlerName }
  | { t: "review"; key: string }
  | { t: "complete_stage" }
  | { t: "call"; handler: HandlerName };

export type Wait =
  | { type: "questions"; questionIds: string[]; then?: HandlerName; graceUntil?: number }
  | { type: "review"; reviewId: string }
  /** D11: the approval is being recorded; `blocked` stops here for good (no retry, as in Slack). */
  | { type: "recording"; until: number; blocked?: string; reported?: boolean };

export interface EngineState {
  stage: StageKey;
  queue: Step[];
  wait: Wait | null;
  nextAt: number;
  stream: { messageId: string; startedAt?: number } | null;
  halted: boolean;
  /** The step's current agent run (D3); a new run starts with each step and after Try again. */
  runId?: string;
  /** Simulated co-reviewer decisions (clearly marked as simulated). */
  simulatedDecisions?: { reviewId: string; userId: string; at: number }[];
  /** Simulated answers by co-members for questions assigned only to them. */
  simulatedAnswers?: { questionId: string; userId: string; at: number }[];
  vars: Record<string, string | number | boolean | string[]>;
}
