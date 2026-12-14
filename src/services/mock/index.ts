/**
 * MOCK ONLY — entry point for the simulated backend.
 */
import type { WeWebPlusServices } from "../contracts";
import { createMockServices, delegateDecision, failNextCreate, setProjectCreate, setSetupConnection, simulateOutage } from "./adapters";
import { getDb, registerSeed, resetDb } from "./db";
import { blockNextRecording, openDefectsOnNextTesting, failNextRevisionDelivery, skipNextIndependentReview, failNextChecks, failNextFinalization, forceRunState, raceNextDecision, replaceCard, simulateFailure, startEngine } from "./engine";
import { createSeed } from "./seed";

export function initMockBackend(): WeWebPlusServices {
  registerSeed(createSeed);
  const services = createMockServices();
  if (typeof window !== "undefined") {
    getDb();
    startEngine();
    {
      // Test helpers for the mock (never rendered in the UI). Also in production builds while
      // the mock is in use, so the rare ISO branches (blocked recording, defect-fix loop, …) can
      // be verified there: they only change this browser's own mock store.
      //   __wewebplus.reset()                      restore the single Stage 1 (TOR) sample project
      //   __wewebplus.simulateFailure(projectId)   exhausted recovery → Fail state
      //   __wewebplus.failNextFinalization(id)     make closing the project fail (after Closure is approved)
      //   __wewebplus.failNextChecks(id)           fail the first check of the next review card
      //   __wewebplus.simulateOutage(ms)           blocking connection-error screen
      //   __wewebplus.replaceCard(id)              a newer card replaces the open card (people added commits)
      //   __wewebplus.raceNextDecision(id, kind)   the next decision press is refused: "replaced" (card_replaced) or "decided" (card_closed)
      //   __wewebplus.stallRun(id, quiet?)         the step's run may have stopped (no activity for 10 min); quiet: it is only quiet
      //   __wewebplus.failRun(id, error?)          the step's run failed with an error (Try again)
      //   __wewebplus.stopRunBeforeStart(id)       the step's run stopped before doing any work (Try again)
      //   __wewebplus.blockNextRecording(id, reason?)  the next approval's recording is blocked (D11; no retry)
      //   __wewebplus.openDefectsOnNextTesting(id)  the next Testing report has an open major defect (D12 loop)
      //   __wewebplus.failNextRevisionDelivery(id)  the next Request revision does not reach the agent (ST-REV-01)
      //   __wewebplus.skipNextIndependentReview(id)  the next Build card is posted without the independent review (ST-BLD-08)
      //   __wewebplus.setProjectCreate(false)      the current user's role may not start projects (D7); reload to see it
      //   __wewebplus.setSetupConnection(kind, ok)  setup's connection check: "slack", "github" or "knowledge" connected (true) or failed (SU-02)
      //   __wewebplus.failNextCreate()             the next setup Create fails once, with nothing made (SU-12)
      //   __wewebplus.delegateDecision(agentId, refusal?)  the delegate agent records a decision (or a refusal with that reason) (#129)
      //   __wewebplus.services                     the mock service adapters (test scripting)
      (window as unknown as { __wewebplus: unknown }).__wewebplus = {
        reset: resetDb,
        simulateFailure,
        failNextFinalization,
        failNextChecks,
        simulateOutage,
        replaceCard,
        raceNextDecision,
        stallRun: (id: string, quiet = false) => forceRunState(id, quiet ? "quiet" : "may_have_stopped"),
        failRun: (id: string, error?: string) => forceRunState(id, "failed", error),
        stopRunBeforeStart: (id: string) => forceRunState(id, "stopped_before_start"),
        blockNextRecording,
        openDefectsOnNextTesting,
        failNextRevisionDelivery,
        skipNextIndependentReview,
        setProjectCreate,
        setSetupConnection,
        failNextCreate,
        delegateDecision,
        services,
      };
    }
  }
  return services;
}
