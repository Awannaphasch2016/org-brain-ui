import { Suspense, type ReactNode } from "react";
import { Logo } from "./logo";

/**
 * Centered frame for Clerk's sign-in and sign-up forms. The forms read the
 * URL, so they stream in after the static frame.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-6 overflow-y-auto p-6">
      <Logo />
      <Suspense>{children}</Suspense>
    </main>
  );
}
