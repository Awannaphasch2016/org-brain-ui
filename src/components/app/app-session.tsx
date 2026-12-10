"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import type { AuthMode } from "@/lib/auth/mode";
import { testSignOut } from "@/lib/auth/test-actions";

/** Who is signed in to this browser, whichever way they signed in. */
export interface AppSession {
  mode: AuthMode;
  /** False until Clerk has loaded the user. */
  signedIn: boolean;
  name?: string;
  email?: string;
  signOut: () => Promise<void>;
}

const AppSessionContext = createContext<AppSession | null>(null);

/**
 * Feeds `useAppSession()`. The server layout picks the mode; components never
 * call Clerk hooks themselves, because those throw without `ClerkProvider`
 * (absent in `AUTH_MODE=test`).
 */
export function AppSessionProvider({
  mode,
  testUser,
  children,
}: {
  mode: AuthMode;
  testUser?: { name: string; email: string };
  children: ReactNode;
}) {
  if (mode === "test") {
    const value: AppSession = {
      mode,
      signedIn: Boolean(testUser),
      name: testUser?.name || undefined,
      email: testUser?.email,
      signOut: testSignOut,
    };
    return <AppSessionContext.Provider value={value}>{children}</AppSessionContext.Provider>;
  }
  return <ClerkAppSession>{children}</ClerkAppSession>;
}

function ClerkAppSession({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const clerk = useClerk();
  const value: AppSession = {
    mode: "clerk",
    signedIn: Boolean(user),
    email: user ? (user.primaryEmailAddress?.emailAddress ?? user.id) : undefined,
    signOut: () => clerk.signOut(),
  };
  return <AppSessionContext.Provider value={value}>{children}</AppSessionContext.Provider>;
}

export function useAppSession(): AppSession {
  const value = useContext(AppSessionContext);
  if (!value) throw new Error("useAppSession must be used inside AppSessionProvider");
  return value;
}
