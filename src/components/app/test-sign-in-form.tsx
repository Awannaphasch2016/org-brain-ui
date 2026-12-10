"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { testSignIn, type TestSignInState } from "@/lib/auth/test-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Email + password form for `AUTH_MODE=test` (docs/frontend/test-auth.md). */
export function TestSignInForm() {
  const redirectUrl = useSearchParams().get("redirect_url") ?? "/";
  const [state, action, pending] = useActionState<TestSignInState, FormData>(testSignIn, {});

  return (
    <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-sm">
      <h1 className="text-lg font-semibold">Sign in to Org Brain UI (test accounts)</h1>
      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-dashed border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
        <FlaskConical className="size-3" aria-hidden />
        Test sign-in — for testing deployments only
      </p>
      <form action={action} className="mt-5 flex flex-col gap-4">
        <input type="hidden" name="redirect_url" value={redirectUrl} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="test-email">Email</Label>
          <Input id="test-email" name="email" type="email" autoComplete="username" defaultValue={state.email} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="test-password">Password</Label>
          <Input id="test-password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
