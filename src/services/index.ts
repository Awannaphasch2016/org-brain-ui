/**
 * Adapter selection. Configured by environment, never by a UI control:
 *   NEXT_PUBLIC_WEWEBPLUS_ADAPTER = "mock" (default) | "http"
 *   NEXT_PUBLIC_WEWEBPLUS_API_URL = base URL for the http adapter
 */
import type { WeWebPlusServices } from "./contracts";
import { createHttpServices } from "./http/adapters";
import { initMockBackend } from "./mock";

export function createServices(): WeWebPlusServices {
  const adapter = process.env.NEXT_PUBLIC_WEWEBPLUS_ADAPTER ?? "mock";
  if (adapter === "http") {
    return createHttpServices(process.env.NEXT_PUBLIC_WEWEBPLUS_API_URL ?? "/api");
  }
  return initMockBackend();
}

export type { WeWebPlusServices } from "./contracts";
