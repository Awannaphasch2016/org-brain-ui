import { NextResponse, type NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { getAuthMode } from "@/lib/auth/mode";
import { TEST_SESSION_COOKIE, TEST_USER_COOKIE, isTestSessionLive, parseTestUser } from "@/lib/auth/test-session";

/**
 * Every page needs a signed-in Clerk user, except the sign-in and sign-up
 * pages. Clerk only proves who someone is: which organization and projects
 * they may see will come from Org Brain once the web API exists (#16).
 */
const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

function clerkProxy() {
  return clerkMiddleware(
    async (auth, request) => {
      if (!isPublicRoute(request)) await auth.protect();
    },
    { signInUrl: "/sign-in", signUpUrl: "/sign-up" },
  );
}

/**
 * `AUTH_MODE=test` (docs/frontend/test-auth.md): every page needs a live
 * test-session cookie, except sign-in. Sign-up sends people to sign-in.
 */
function testProxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/sign-up")) return NextResponse.redirect(new URL("/sign-in", request.url));
  if (pathname.startsWith("/sign-in")) return NextResponse.next();

  const token = request.cookies.get(TEST_SESSION_COOKIE)?.value;
  const user = parseTestUser(request.cookies.get(TEST_USER_COOKIE)?.value);
  if (token && isTestSessionLive(user)) return NextResponse.next();

  const signIn = new URL("/sign-in", request.url);
  signIn.searchParams.set("redirect_url", `${pathname}${search}`);
  return NextResponse.redirect(signIn);
}

export default getAuthMode() === "test" ? testProxy : clerkProxy();

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes.
    "/(api|trpc)(.*)",
  ],
};
