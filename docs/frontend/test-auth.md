# Test sign-in (`AUTH_MODE=test`)

Clerk's bot check (CAPTCHA) stops automated testers. Test sign-in replaces Clerk with a plain email + password form backed by test accounts in Org Brain, for debugging and end-to-end testing of non-production deployments.

Clerk stays the default. Nothing changes unless a deployment sets `AUTH_MODE=test`.

## Environment variables

| Variable | Values | Default |
|---|---|---|
| `AUTH_MODE` | `clerk` \| `test` | `clerk` |
| `ORG_BRAIN_API_URL` | Base URL of Org Brain's API, e.g. `https://org-brain.example.com` | none in production builds; `http://localhost:4010` in development |

Both are server-only. Clerk's own keys (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) are still needed in Clerk mode.

The root layout and pages read `AUTH_MODE` when the app is built, so changing it needs a new build (on Vercel, a redeploy).

## Production guard

`src/lib/auth/mode.ts` resolves the mode for the whole app (proxy, layouts, sign-in and sign-up pages, server actions, `getOrgBrainToken()`). If `AUTH_MODE=test` and `VERCEL_ENV=production`, it ignores the setting, logs `AUTH_MODE=test is ignored on production (VERCEL_ENV=production); using Clerk.` and uses Clerk. Test sign-in therefore works only on Vercel preview and development deployments, and locally.

## What changes in test mode

- `/sign-in` shows "Sign in to Org Brain UI (test accounts)" with an email + password form and the notice "Test sign-in — for testing deployments only". There is no sign-up; `/sign-up` redirects to `/sign-in`.
- Submitting posts `{ email, password }` to `POST ${ORG_BRAIN_API_URL}/web/test-auth/session` from the server. On `200 { token, expiresAt, user: { id, name } }` the app sets two httpOnly, SameSite=Lax, path `/` cookies that expire at `expiresAt` (Secure in production builds): `obui_test_session` holds the token, `obui_test_user` holds the user's id, name, email and expiry. It then goes to `redirect_url` (same-origin paths only; otherwise `/`). On `401` the form shows "Email or password is incorrect."
- `src/proxy.ts` sends every other page to `/sign-in?redirect_url=<original path>` unless the session cookie is present and not past its expiry.
- The account menu shows "Signed in as <name>" (or the email when there is no name). Sign out calls `DELETE ${ORG_BRAIN_API_URL}/web/test-auth/session` with `Authorization: Bearer <token>` (failures ignored), clears both cookies and returns to `/sign-in`.
- `ClerkProvider` is not rendered. Components read the signed-in person through `useAppSession()` (`src/components/app/app-session.tsx`), never through Clerk hooks.
- `getOrgBrainToken()` (`src/lib/auth/token.ts`) returns the test-session token instead of the Clerk session token, so the http adapters send it to Org Brain the same way (`docs/frontend/web-api.md`).

## Signing in as a tester

1. Ask the Org Brain team for a test account on the Org Brain instance the deployment points at.
2. Open the deployment; you land on the test sign-in page.
3. Enter the test account's email and password.

## Switching back to Clerk

Unset `AUTH_MODE` (or set it to `clerk`) and redeploy.

## Backend

Org Brain's `POST` and `DELETE /web/test-auth/session` routes are specified in GitHub issue #46 and not built yet.
