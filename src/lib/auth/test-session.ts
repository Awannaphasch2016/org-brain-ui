/** Cookies and Org Brain endpoint for test sign-in (`AUTH_MODE=test`). */

/** httpOnly cookie holding the Org Brain test-session token. */
export const TEST_SESSION_COOKIE = "obui_test_session";
/** httpOnly cookie holding the signed-in test user and the session's expiry. */
export const TEST_USER_COOKIE = "obui_test_user";

export interface TestUser {
  id: string;
  name: string;
  email: string;
  /** ISO timestamp when the session ends. */
  expiresAt: string;
}

/** Parses the test-user cookie; `undefined` when missing or malformed. */
export function parseTestUser(value: string | undefined): TestUser | undefined {
  if (!value) return undefined;
  try {
    const user = JSON.parse(value) as Partial<TestUser>;
    if (typeof user.id !== "string" || typeof user.email !== "string" || typeof user.expiresAt !== "string") return undefined;
    return { id: user.id, name: typeof user.name === "string" ? user.name : "", email: user.email, expiresAt: user.expiresAt };
  } catch {
    return undefined;
  }
}

/** True while the session's expiry, when known, is still in the future. */
export function isTestSessionLive(user: TestUser | undefined): boolean {
  if (!user) return true;
  const expires = Date.parse(user.expiresAt);
  return Number.isNaN(expires) || expires > Date.now();
}

/**
 * Base URL of Org Brain's API. Required in production builds; development
 * falls back to a local Org Brain on port 4010.
 */
export function getOrgBrainApiUrl(): string | undefined {
  const url = process.env.ORG_BRAIN_API_URL?.trim();
  if (url) return url.replace(/\/+$/, "");
  return process.env.NODE_ENV === "production" ? undefined : "http://localhost:4010";
}

/** Keeps only same-origin relative paths; anything else becomes `/`. */
export function safeRedirectPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value;
}
