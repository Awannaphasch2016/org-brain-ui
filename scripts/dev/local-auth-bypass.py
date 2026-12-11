#!/usr/bin/env python3
"""LOCAL TESTING ONLY: run the app without Clerk so Playwright can drive the mock.

    python3 scripts/dev/local-auth-bypass.py apply    # stub Clerk, open the proxy
    npx next dev -p 3130                              # then test with Playwright
    python3 scripts/dev/local-auth-bypass.py restore  # put everything back

Commit your real work BEFORE `apply`, and never `git add -A` while it is applied.
`tsc` reports type errors while it is applied (the stub user is null); `next dev` still runs.
`restore` uses `git checkout` on the files it touched, so uncommitted edits to them are lost.
"""
import os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "src")
STUB = os.path.join(SRC, "lib", "clerk-stub.tsx")
STUB_CODE = '''"use client";
import type { ReactNode } from "react";
export const ClerkProvider = ({ children }: { children: ReactNode }) => <>{children}</>;
export const SignIn = () => null;
export const SignUp = () => null;
export const SignOutButton = ({ children }: { children?: ReactNode }) => <>{children}</>;
export const useUser = () => ({ isLoaded: true, isSignedIn: true, user: null });
export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "u_nida", getToken: async () => null });
'''


def apply():
    open(STUB, "w").write(STUB_CODE)
    for d, _, fs in os.walk(SRC):
        for f in fs:
            p = os.path.join(d, f)
            if not p.endswith((".ts", ".tsx")) or p == STUB:
                continue
            s = open(p).read()
            if 'from "@clerk/nextjs"' in s:
                open(p, "w").write(s.replace('from "@clerk/nextjs"', 'from "@/lib/clerk-stub"'))
                print("stubbed", os.path.relpath(p, ROOT))
    p = os.path.join(SRC, "app", "layout.tsx")
    s = open(p).read()
    s = s.replace('import { ClerkProvider } from "@/lib/clerk-stub";\n', "")
    s = s.replace('<ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up">{children}</ClerkProvider>', "{children}")
    open(p, "w").write(s)
    open(os.path.join(SRC, "proxy.ts"), "w").write("export default function proxy() {}\n")


def restore():
    touched = subprocess.run(["git", "diff", "--name-only", "--", "src"], cwd=ROOT, capture_output=True, text=True).stdout.split()
    if touched:
        subprocess.run(["git", "checkout", "--", *touched], cwd=ROOT, check=True)
    if os.path.exists(STUB):
        os.remove(STUB)
    print("restored", len(touched), "files")


if __name__ == "__main__":
    {"apply": apply, "restore": restore}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: sys.exit(__doc__))()
