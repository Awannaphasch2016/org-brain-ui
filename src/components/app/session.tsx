"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useUser } from "@clerk/nextjs";
import type { CurrentSession, Role, User } from "@/domain/types";
import { useLive } from "@/hooks/use-live";
import { useServices } from "@/services/provider";
import { SessionGate } from "./session-gate";

interface SessionValue {
  session: CurrentSession;
  users: User[];
  roles: Role[];
  userById: (id: string) => User | undefined;
  roleById: (id: string) => Role | undefined;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Loads the authenticated user, organization directory and roles once. */
export function SessionProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const { membership } = useServices();
  const { data, error, reload } = useLive(
    async () => {
      const [session, users, roles] = await Promise.all([
        membership.getSession(),
        membership.listOrganizationUsers(),
        membership.listRoles(),
      ]);
      return { session, users, roles };
    },
    [],
  );
  // Org Brain keeps the name and email it shows others (Members page): send the Clerk profile once
  // per browser session when it changed (org-brain #656). Failures, such as a 404 before that
  // route is served, are ignored.
  const { user } = useUser();
  const signedInId = data?.session.user.id;
  const displayName = user?.fullName?.trim() || undefined;
  const email = user?.primaryEmailAddress?.emailAddress || undefined;
  useEffect(() => {
    if (!signedInId || !membership.updateProfile || (!displayName && !email)) return;
    const key = `ob.profileSent.${signedInId}`;
    const value = JSON.stringify({ displayName, email });
    if (window.sessionStorage.getItem(key) === value) return;
    window.sessionStorage.setItem(key, value);
    membership.updateProfile({ displayName, email }).catch(() => window.sessionStorage.removeItem(key));
  }, [membership, signedInId, displayName, email]);
  // Without a session nothing can be drawn, not even the top bar. A failure used to leave the
  // loading skeleton up forever (a blank page with no way to sign out); now it says why.
  if (!data && error) return <SessionGate error={error} onRetry={reload} />;
  if (!data) return <>{fallback}</>;
  const value: SessionValue = {
    ...data,
    userById: (id) => data.users.find((u) => u.id === id),
    roleById: (id) => data.roles.find((r) => r.id === id),
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
