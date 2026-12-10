import { cookies } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { getAuthMode } from "./mode";
import { TEST_SESSION_COOKIE } from "./test-session";

/**
 * Bearer token for server-side calls to Org Brain (docs/frontend/web-api.md):
 * the Clerk session token, or the test-session token in `AUTH_MODE=test`.
 * `null` when nobody is signed in. Server-only.
 */
export async function getOrgBrainToken(): Promise<string | null> {
  if (getAuthMode() === "test") {
    return (await cookies()).get(TEST_SESSION_COOKIE)?.value ?? null;
  }
  const { getToken } = await auth();
  return getToken();
}
