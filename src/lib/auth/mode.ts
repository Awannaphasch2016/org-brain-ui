/**
 * How people sign in. `clerk` is the default and the only mode production
 * allows. `test` swaps Clerk for a plain email + password form backed by
 * Org Brain's test accounts (#46), so automated testers aren't stopped by
 * Clerk's bot check. See docs/frontend/test-auth.md.
 */
export type AuthMode = "clerk" | "test";

let warned = false;

/** Resolves `AUTH_MODE`, refusing `test` on the Vercel production environment. */
export function getAuthMode(): AuthMode {
  if (process.env.AUTH_MODE !== "test") return "clerk";
  if (process.env.VERCEL_ENV === "production") {
    if (!warned) {
      warned = true;
      console.warn("AUTH_MODE=test is ignored on production (VERCEL_ENV=production); using Clerk.");
    }
    return "clerk";
  }
  return "test";
}
