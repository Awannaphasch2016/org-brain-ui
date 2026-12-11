import type { JobRole, StageKey } from "./types";

/**
 * Which ISO steps a job role may approve (Slack setup, TR-SU-14/15): Closure is the PM's alone, and
 * a developer does not approve the requirements (SRS). People without a job role are not limited.
 * The server applies the same rule on Create; the wizard uses it to offer only the allowed ticks.
 */
export function canApproveStep(jobRole: JobRole | undefined, step: StageKey): boolean {
  if (!jobRole) return true;
  if (step === "cls") return jobRole === "PM";
  if (step === "srs") return jobRole !== "Dev";
  return true;
}

/** Setup's TOR limits (TR-SU-10): one .md or .txt file of at most 1 MB. */
export const TOR_MAX_BYTES = 1024 * 1024;
export const TOR_EXTENSIONS = [".md", ".txt"] as const;

/** The project's title from the TOR: its first Markdown heading, else its first non-empty line. */
export function torTitle(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const heading = lines.find((l) => /^#{1,6}\s+\S/.test(l));
  const raw = (heading ?? lines[0] ?? "").replace(/^#{1,6}\s+/, "").replace(/[*_`]/g, "").trim();
  return raw.slice(0, 80).trim();
}

/** A name not in `taken` (case-insensitive): the base, else "base 2", "base 3", … (TR-SU-17). */
export function freeName(base: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!used.has(base.trim().toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base} ${i}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
