import { SignIn } from "@clerk/nextjs";
import { AuthShell } from "@/components/app/auth-shell";

export default function SignInPage() {
  return (
    <AuthShell>
      <SignIn />
    </AuthShell>
  );
}
