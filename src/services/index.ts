/**
 * Adapter selection. Configured by environment, never by a UI control:
 *   NEXT_PUBLIC_WEWEBPLUS_ADAPTER = "mock" | "http"; unset, "http" on Vercel production
 *     builds and "mock" everywhere else (next.config.ts)
 *   NEXT_PUBLIC_WEWEBPLUS_API_URL = base URL for the http adapter
 *   NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES = "costs,platformAgents,spend,report": with the mock adapter, serve only
 *     these services from Org Brain (the rest of Org Brain's /web API is not live yet).
 */
import type { WeWebPlusServices } from "./contracts";
import { createHttpServices } from "./http/adapters";
import { initMockBackend } from "./mock";

export function createServices(): WeWebPlusServices {
  const adapter = process.env.NEXT_PUBLIC_WEWEBPLUS_ADAPTER ?? process.env.NEXT_PUBLIC_WEWEBPLUS_ADAPTER_DEFAULT ?? "mock";
  if (adapter === "http") {
    return createHttpServices(process.env.NEXT_PUBLIC_WEWEBPLUS_API_URL ?? "/api");
  }
  const services = initMockBackend();
  const live = (process.env.NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES ?? "").split(",").map((s) => s.trim());
  const fromOrgBrain = (["costs", "platformAgents", "spend", "report"] as const).filter((name) => live.includes(name));
  if (fromOrgBrain.length) {
    const http = createHttpServices(process.env.NEXT_PUBLIC_WEWEBPLUS_API_URL ?? "/api");
    if (fromOrgBrain.includes("costs")) services.costs = http.costs;
    if (fromOrgBrain.includes("platformAgents")) services.platformAgents = http.platformAgents;
    if (fromOrgBrain.includes("spend")) services.spend = http.spend;
    if (fromOrgBrain.includes("report")) services.report = http.report;
    services.live = fromOrgBrain;
  }
  return services;
}

export type { WeWebPlusServices } from "./contracts";
