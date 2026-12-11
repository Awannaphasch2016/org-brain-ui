import { AuthShell } from "@/components/app/auth-shell";
import { InvitePage } from "@/components/invite/invite-page";

// Client-rendered after mount (Clerk state and service adapters live in the browser).
export const instant = false;

export default function Page() {
  return (
    <AuthShell>
      <InvitePage />
    </AuthShell>
  );
}
