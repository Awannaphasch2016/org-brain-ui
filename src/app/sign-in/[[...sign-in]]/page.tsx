import { SignIn } from "@clerk/nextjs";
import { AuthShell } from "@/components/app/auth-shell";
import { TestSignInForm } from "@/components/app/test-sign-in-form";
import { getAuthMode } from "@/lib/auth/mode";

export default function SignInPage() {
  return <AuthShell>{getAuthMode() === "test" ? <TestSignInForm /> : <SignIn />}</AuthShell>;
}
