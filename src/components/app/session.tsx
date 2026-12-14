"use client";

import { createContext, useContext, type ReactNode } from "react";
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
