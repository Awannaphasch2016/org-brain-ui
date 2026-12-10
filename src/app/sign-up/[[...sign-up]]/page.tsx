import { redirect } from "next/navigation";
import { SignUp } from "@clerk/nextjs";
import { AuthShell } from "@/components/app/auth-shell";
import { getAuthMode } from "@/lib/auth/mode";

export default function SignUpPage() {
  // Test accounts are created in Org Brain, not here.
  if (getAuthMode() === "test") redirect("/sign-in");
  return (
    <AuthShell>
      <SignUp />
    </AuthShell>
  );
}
