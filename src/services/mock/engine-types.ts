/**
 * MOCK ONLY — serializable simulation-engine state. Everything here must be
 * JSON-safe because it is persisted so the simulation resumes after refresh.
 */
import type { MessageKind, Reference, StageKey } from "@/domain/types";

export type HandlerName =
  | "intake.afterQuestions"
  | "intake.readInputs"
  | "design.generate"
  | "design.enterEditing"
  | "design.afterEditingAnswer"
  | "design.consistencyCheck"
  | "design.applyResolutions"
  | "impl.firstBuild"
  | "impl.secondBuild"
  | "code.application"
  | "code.cicd"
  | "testing.afterPerformance"
  | "uat.run"
  | "uat.afterExclusion"
  | "cicd.afterCredentials"
  | "rejection.afterClarification"
  | "rejection.plan"
  | "rejection.afterPlan"
  | "rejection.redo"
  | "handoff.prerequisites"
  | "handoff.finalize"
  | "handoff.publish"
  | "handoff.verify";

export type Step =
  | { t: "say"; text: string; refs?: Reference[]; kind?: Extract<MessageKind, "text" | "status"> }
  | { t: "pause"; ms: number }
  | { t: "docs"; keys: string[] }
  | { t: "docs.finish"; keys: string[] }
  | { t: "ask"; questions: string[]; then?: HandlerName }
  | { t: "review"; key: string }
  | { t: "complete_stage" }
  | { t: "call"; handler: HandlerName; arg?: string };

export type Wait =
  | { type: "questions"; questionIds: string[]; then?: HandlerName; graceUntil?: number }
  | { type: "review"; reviewId: string }
  | { type: "design_editing"; questionId: string; graceUntil?: number };

export interface EngineState {
  stage: StageKey;
  queue: Step[];
  wait: Wait | null;
  nextAt: number;
  stream: { messageId: string; startedAt?: number } | null;
  halted: boolean;
  /** Stage 4: id of the instruction currently being processed. */
  processingInstructionId?: string;
  instructionDoneAt?: number;
  /** Simulated co-reviewer decisions (clearly marked as simulated). */
  simulatedDecisions?: { reviewId: string; userId: string; at: number }[];
  /** Simulated answers by co-members for questions assigned only to them. */
  simulatedAnswers?: { questionId: string; userId: string; at: number }[];
  vars: Record<string, string | number | boolean | string[]>;
}
