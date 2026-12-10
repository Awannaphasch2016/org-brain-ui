"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthMode } from "./mode";
import { TEST_SESSION_COOKIE, TEST_USER_COOKIE, getOrgBrainApiUrl, safeRedirectPath, type TestUser } from "./test-session";

export interface TestSignInState {
  error?: string;
  /** Echoed back so the form keeps it after React resets the fields. */
  email?: string;
}

interface SessionResponse {
  token: string;
  expiresAt: string;
  user: { id: string; name: string };
}

/** Signs in a test account through Org Brain and stores its session cookies. */
export async function testSignIn(_previous: TestSignInState, form: FormData): Promise<TestSignInState> {
  if (getAuthMode() !== "test") return { error: "Test sign-in is turned off." };
  const apiUrl = getOrgBrainApiUrl();
  if (!apiUrl) return { error: "Test sign-in isn't configured: ORG_BRAIN_API_URL is not set." };

  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };

  let response: Response;
  try {
    response = await fetch(`${apiUrl}/web/test-auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    return { error: "Couldn't reach Org Brain. Try again.", email };
  }
  if (response.status === 401) return { error: "Email or password is incorrect.", email };
  if (!response.ok) return { error: "Sign-in failed. Try again.", email };

  const session = (await response.json()) as SessionResponse;
  const expires = new Date(session.expiresAt);
  const user: TestUser = { id: session.user.id, name: session.user.name, email, expiresAt: expires.toISOString() };
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
  const store = await cookies();
  store.set(TEST_SESSION_COOKIE, session.token, options);
  store.set(TEST_USER_COOKIE, JSON.stringify(user), options);
  redirect(safeRedirectPath(form.get("redirect_url")));
}

/** Ends the test session in Org Brain (best effort), clears the cookies and returns to sign-in. */
export async function testSignOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(TEST_SESSION_COOKIE)?.value;
  const apiUrl = getOrgBrainApiUrl();
  if (token && apiUrl) {
    try {
      await fetch(`${apiUrl}/web/test-auth/session`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
    } catch {
      // Signing out locally still matters when Org Brain is unreachable.
    }
  }
  store.delete(TEST_SESSION_COOKIE);
  store.delete(TEST_USER_COOKIE);
  redirect("/sign-in");
}
