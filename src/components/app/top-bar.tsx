"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton, useUser } from "@clerk/nextjs";
import { Bot, ChartColumn, Target, Check, FileText, FolderKanban, FlaskConical, Globe, Home, Inbox, KeyRound, LogOut, Menu, Scale, SlidersHorizontal, UserCog, Users, Wallet } from "lucide-react";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { useSession } from "./session";
import { UserAvatar } from "@/components/common/user-avatar";
import { Logo } from "./logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Locale } from "@/services/contracts";

export function TopBar() {
  const { t, locale, setLocale } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const { user: signedInUser } = useUser();
  const pathname = usePathname();
  // The same list as the Waiting on you page, so the count and the page agree.
  const { data: items } = useLive(() => services.waiting.list(), [], (cb) => services.waiting.subscribe(cb));
  const pending = items?.length ?? 0;

  const links = [
    { href: "/", label: t("nav.home"), Icon: Home, active: pathname === "/" },
    // Every member (owner, 17 Dec 2026): the projects and Create project, one click from anywhere.
    { href: "/projects", label: t("nav.projects"), Icon: FolderKanban, active: pathname.startsWith("/projects"), count: 0 },
    // Platform owners only (first release step 4): the goals and their evidence.
    ...(session.capabilities.includes("report.read") ? [{ href: "/goals", label: t("nav.goals"), Icon: Target, active: pathname.startsWith("/goals"), count: 0 }] : []),
    { href: "/waiting", label: t("nav.waiting"), Icon: Inbox, active: pathname.startsWith("/waiting"), count: pending },
    // Every member may register their own delegate agents (#129).
    { href: "/delegate-agents", label: t("nav.delegates"), Icon: Bot, active: pathname.startsWith("/delegate-agents"), count: 0 },
    // Organization admins only: the cost dashboard shows each person's spend.
    ...(session.capabilities.includes("org.manage") ? [{ href: "/decisions", label: t("nav.decisions"), Icon: Scale, active: pathname.startsWith("/decisions"), count: 0 }] : []),
    ...(session.capabilities.includes("org.manage") ? [{ href: "/members", label: t("nav.members"), Icon: UserCog, active: pathname.startsWith("/members"), count: 0 }] : []),
    ...(session.capabilities.includes("org.manage") ? [{ href: "/costs", label: t("nav.costs"), Icon: ChartColumn, active: pathname.startsWith("/costs"), count: 0 }] : []),
    // Platform owners only (#142): what the company pays each vendor.
    ...(session.capabilities.includes("spend.view") ? [{ href: "/spend", label: t("nav.spend"), Icon: Wallet, active: pathname.startsWith("/spend"), count: 0 }] : []),
    // Every signed-in person (owner, 15 Dec 2026): who in Org Brain's own team of AI workers is doing what.
    { href: "/platform-agents", label: t("nav.platformAgents"), Icon: Users, active: pathname.startsWith("/platform-agents"), count: 0 },
    // Platform owners only (owner, 15 Dec 2026): goals, what needs the owner, and model spend.
    // Platform owners only (#209): run the SRS writer + verifier pair alone and compare playground runs.
    ...(session.capabilities.includes("report.read") ? [{ href: "/playground", label: t("nav.playground"), Icon: SlidersHorizontal, active: pathname.startsWith("/playground"), count: 0 }] : []),
    ...(session.capabilities.includes("report.read") ? [{ href: "/report", label: t("nav.report"), Icon: FileText, active: pathname.startsWith("/report"), count: 0 }] : []),
  ];
  const locales: { id: Locale; label: string }[] = [
    { id: "en", label: "English" },
    { id: "th", label: "ไทย" },
  ];

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 md:gap-4 md:px-4">
      <Link href="/" className="rounded-md focus-visible:outline-2" aria-label={`${t("app.name")} — ${t("nav.home")}`}>
        <Logo compact />
      </Link>
      {/* Below 1280 px (#69; owner, 17 Dec): the links move into a menu so every tab stays on one line and language and account stay on screen. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="nav-menu"
          className="relative inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground xl:hidden"
          aria-label={pending ? `${t("nav.menu")} — ${t("home.pending", { n: pending })}` : t("nav.menu")}
        >
          <Menu className="size-5" aria-hidden />
          {pending ? <span aria-hidden className="absolute right-1 top-1 size-2 rounded-full bg-primary" /> : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {links.map(({ href, label, Icon, active, count }) => (
            <DropdownMenuItem key={href} asChild className={cn(active && "bg-accent text-accent-foreground")}>
              <Link href={href} aria-current={active ? "page" : undefined}>
                <Icon aria-hidden />
                {label}
                {count ? (
                  <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-attention px-1.5 text-[11px] font-semibold text-primary-foreground">
                    {count}
                  </span>
                ) : null}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <nav aria-label={t("nav.primary")} className="hidden min-w-0 items-center gap-0.5 xl:flex">
        {links.map(({ href, label, Icon, active, count }) => (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-1.5 text-[13px] min-[1720px]:px-2.5 min-[1720px]:text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {/* Icons only where every tab still fits on one line (owner, 17 Dec: no tab on two lines). */}
            <Icon className="hidden size-4 min-[1720px]:block" aria-hidden />
            {label}
            {count ? (
              <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-attention px-1.5 text-[11px] font-semibold text-primary-foreground">
                {count}
                <span className="sr-only"> {t("home.pending", { n: count })}</span>
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-1 md:gap-2">
        {services.adapter === "mock" && !(pathname.startsWith("/costs") && services.live?.includes("costs")) && !(pathname.startsWith("/platform-agents") && services.live?.includes("platformAgents")) && !(pathname.startsWith("/report") && services.live?.includes("report")) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-warning/40 bg-warning-soft px-2 text-[11px] font-medium text-warning"
              >
                <FlaskConical className="size-3" aria-hidden />
                <span className="sr-only md:not-sr-only">{t("app.mockBadge")}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{t("app.mockBadgeHint")}</TooltipContent>
          </Tooltip>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={`${t("nav.language")}: ${locales.find((l) => l.id === locale)?.label}`}
          >
            <Globe className="size-4" aria-hidden />
            <span className="uppercase">{locale}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{t("nav.language")}</DropdownMenuLabel>
            {locales.map((l) => (
              <DropdownMenuItem key={l.id} onSelect={() => setLocale(l.id)} lang={l.id}>
                <Check className={cn("size-4", l.id !== locale && "invisible")} aria-hidden />
                {l.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger className="rounded-full" aria-label={t("nav.account")}>
            <UserAvatar user={session.user} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <div className="text-sm font-medium">{session.user.name}</div>
              <div className="text-xs text-muted-foreground">{session.user.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {session.organizations && services.membership.chooseOrganization ? (
              // Someone in several organizations works in one at a time (#95); choosing another reloads the app in it.
              <>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("nav.organization")}</DropdownMenuLabel>
                {session.organizations.map((o) => (
                  <DropdownMenuItem
                    key={o.id}
                    data-testid={`org-${o.id}`}
                    onSelect={() => {
                      if (o.id === session.organization.id) return;
                      services.membership.chooseOrganization?.(o.id);
                      window.location.assign(window.location.origin);
                    }}
                  >
                    <Check className={cn("size-4", o.id !== session.organization.id && "invisible")} aria-hidden />
                    {o.name}
                  </DropdownMenuItem>
                ))}
              </>
            ) : (
              <DropdownMenuLabel className="font-normal">
                <div className="text-xs text-muted-foreground">{t("nav.organization")}</div>
                <div className="text-sm">{session.organization.name}</div>
              </DropdownMenuLabel>
            )}
            <DropdownMenuSeparator />
            {signedInUser && (
              <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
                {t("nav.signedInAs", { name: signedInUser.primaryEmailAddress?.emailAddress ?? signedInUser.id })}
              </DropdownMenuLabel>
            )}
            <DropdownMenuItem asChild>
              <Link href="/account/keys" data-testid="nav-keys">
                <KeyRound aria-hidden />
                {t("nav.keys")}
              </Link>
            </DropdownMenuItem>
            <SignOutButton>
              <DropdownMenuItem>
                <LogOut aria-hidden />
                {t("nav.signOut")}
              </DropdownMenuItem>
            </SignOutButton>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
