import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { TopBar } from "@/components/app/top-bar";
import { SkipLink } from "@/components/app/skip-link";
import { Providers } from "@/components/app/providers";
import { AppSessionProvider } from "@/components/app/app-session";
import { AppSkeleton } from "@/components/app/app-skeleton";
import { getAuthMode } from "@/lib/auth/mode";
import { TEST_USER_COOKIE, parseTestUser } from "@/lib/auth/test-session";

// The authenticated app shell renders client-side after mount (service adapters
// and the mock backend live in the browser), so it opts out of static-shell
// instant-navigation validation.
export const instant = false;

export default function AppLayout({ children }: LayoutProps<"/">) {
  const shell = (
    <Providers>
      <div className="flex h-screen flex-col overflow-hidden">
        <SkipLink />
        <TopBar />
        <div className="flex min-h-0 flex-1">{children}</div>
      </div>
    </Providers>
  );
  if (getAuthMode() === "clerk") return <AppSessionProvider mode="clerk">{shell}</AppSessionProvider>;
  return (
    <Suspense fallback={<AppSkeleton />}>
      <TestAppSession>{shell}</TestAppSession>
    </Suspense>
  );
}

/** Reads the signed-in test user from its cookie (`AUTH_MODE=test`). */
async function TestAppSession({ children }: { children: ReactNode }) {
  const user = parseTestUser((await cookies()).get(TEST_USER_COOKIE)?.value);
  return (
    <AppSessionProvider mode="test" testUser={user && { name: user.name, email: user.email }}>
      {children}
    </AppSessionProvider>
  );
}
