import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Every page needs a signed-in Clerk user, except the sign-in and sign-up
 * pages and invitation links (`/invite/<token>`), which explain the invitation
 * to someone signed out and send them to sign in. Clerk only proves who
 * someone is: which organization and projects they may see will come from Org
 * Brain once the web API exists (#16).
 */
const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)", "/invite(.*)"]);

export default clerkMiddleware(
  async (auth, request) => {
    if (!isPublicRoute(request)) await auth.protect();
  },
  { signInUrl: "/sign-in", signUpUrl: "/sign-up" },
);

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes.
    "/(api|trpc)(.*)",
  ],
};
