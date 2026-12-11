/**
 * MOCK ONLY — entry point for the simulated backend.
 */
import type { WeWebPlusServices } from "../contracts";
import { createMockServices, simulateOutage } from "./adapters";
import { getDb, registerSeed, resetDb } from "./db";
import { failNextChecks, failNextFinalization, raceNextDecision, replaceCard, simulateFailure, startEngine } from "./engine";
import { createSeed } from "./seed";

export function initMockBackend(): WeWebPlusServices {
  registerSeed(createSeed);
  const services = createMockServices();
  if (typeof window !== "undefined") {
    getDb();
    startEngine();
    if (process.env.NODE_ENV !== "production") {
      // Development-only helpers (never rendered in the UI):
      //   __wewebplus.reset()                      restore the single Stage 1 (TOR) sample project
      //   __wewebplus.simulateFailure(projectId)   exhausted recovery → Fail state
      //   __wewebplus.failNextFinalization(id)     make closing the project fail (after Closure is approved)
      //   __wewebplus.failNextChecks(id)           fail the first check of the next review card
      //   __wewebplus.simulateOutage(ms)           blocking connection-error screen
      //   __wewebplus.replaceCard(id)              a newer card replaces the open card (people added commits)
      //   __wewebplus.raceNextDecision(id, kind)   the next decision press is refused: "replaced" (card_replaced) or "decided" (card_closed)
      //   __wewebplus.services                     the mock service adapters (test scripting)
      (window as unknown as { __wewebplus: unknown }).__wewebplus = {
        reset: resetDb,
        simulateFailure,
        failNextFinalization,
        failNextChecks,
        simulateOutage,
        replaceCard,
        raceNextDecision,
        services,
      };
    }
  }
  return services;
}
