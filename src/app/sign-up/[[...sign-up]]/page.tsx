import { SignUp } from "@clerk/nextjs";
import { AuthShell } from "@/components/app/auth-shell";

export default function SignUpPage() {
  return (
    <AuthShell>
      <SignUp />
    </AuthShell>
  );
}
