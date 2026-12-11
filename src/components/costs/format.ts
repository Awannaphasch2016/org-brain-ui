import type { CostArchitecture } from "@/domain/types";

export const V1 = "v1-claude-routine";
export const V2 = "v2-eve";
export const ARCHITECTURES = [V1, V2] as const;
export type KnownArchitecture = (typeof ARCHITECTURES)[number];

/**
 * Org Brain's ten ISO steps, in workflow order (PHASES in lib/phases.mjs).
 * Steps of other workflows, such as UI/UX design, are not among them: their
 * calls appear as an "Other" row.
 */
export const ISO_STEPS = [
  "tor",
  "project-plan",
  "srs",
  "architecture",
  "planning",
  "implementation",
  "testing",
  "uat",
  "release",
  "closure",
] as const;
export type IsoStep = (typeof ISO_STEPS)[number];
export const isIsoStep = (stage: string): stage is IsoStep => (ISO_STEPS as readonly string[]).includes(stage);

/** The architectures a run or step used ("v1-claude-routine,v2-eve" for both). */
export const architecturesOf = (value: CostArchitecture) => value.split(",").filter(Boolean);
export const usesArchitecture = (value: CostArchitecture, arch: KnownArchitecture) => architecturesOf(value).includes(arch);

const usd = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const count = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** "12.34"; amounts under a cent keep up to four decimals so a $0.0042 call is not shown as $0.00. */
export function money(value: number) {
  return Math.abs(value) > 0 && Math.abs(value) < 0.01 ? usdSmall.format(value) : usd.format(value);
}
export const dollars = (value: number) => `$${money(value)}`;
export const number = (value: number) => count.format(value);
export const tokens = (value: number) => compact.format(value);

export function duration(ms: number) {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export type RangeKey = "d7" | "d30" | "d90" | "all";
export const RANGES: RangeKey[] = ["d7", "d30", "d90", "all"];
const DAYS: Record<Exclude<RangeKey, "all">, number> = { d7: 7, d30: 30, d90: 90 };

/** The since time of a range, rounded down to the hour so reloads within the hour ask the same question. */
export function sinceOf(range: RangeKey, now = Date.now()) {
  if (range === "all") return undefined;
  const hour = 3600 * 1000;
  return new Date(Math.floor((now - DAYS[range] * 24 * hour) / hour) * hour).toISOString();
}
