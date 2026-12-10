import { TopBar } from "@/components/app/top-bar";
import { SkipLink } from "@/components/app/skip-link";
import { Providers } from "@/components/app/providers";

// The authenticated app shell renders client-side after mount (service adapters
// and the mock backend live in the browser), so it opts out of static-shell
// instant-navigation validation.
export const instant = false;

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Providers>
      <div className="flex h-screen flex-col overflow-hidden">
        <SkipLink />
        <TopBar />
        <div className="flex min-h-0 flex-1">{children}</div>
      </div>
    </Providers>
  );
}
