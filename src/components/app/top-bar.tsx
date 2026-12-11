"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton, useUser } from "@clerk/nextjs";
import { Check, ChartColumn, FlaskConical, Globe, Home, Inbox, LogOut } from "lucide-react";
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
  const { data: items } = useLive(() => services.attention.list(), [], (cb) => services.attention.subscribe(cb));
  const pending = items?.filter((i) => i.state === "unanswered").length ?? 0;

  const links = [
    { href: "/", label: t("nav.home"), Icon: Home, active: pathname === "/" },
    { href: "/waiting", label: t("nav.waiting"), Icon: Inbox, active: pathname.startsWith("/waiting"), count: pending },
    // Organization admins only: the cost dashboard shows each person's spend.
    ...(session.capabilities.includes("org.manage") ? [{ href: "/costs", label: t("nav.costs"), Icon: ChartColumn, active: pathname.startsWith("/costs"), count: 0 }] : []),
  ];
  const locales: { id: Locale; label: string }[] = [
    { id: "en", label: "English" },
    { id: "th", label: "ไทย" },
  ];

  return (
    <header className="flex h-14 shrink-0 items-center gap-6 border-b bg-background px-4">
      <Link href="/" className="rounded-md focus-visible:outline-2" aria-label={`${t("app.name")} — ${t("nav.home")}`}>
        <Logo />
      </Link>
      <nav aria-label={t("nav.primary")} className="flex items-center gap-1">
        {links.map(({ href, label, Icon, active, count }) => (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
            {count ? (
              <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                {count}
                <span className="sr-only"> {t("home.pending", { n: count })}</span>
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        {services.adapter === "mock" && !(pathname.startsWith("/costs") && services.live?.includes("costs")) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-warning/40 bg-warning-soft px-2 text-[11px] font-medium text-warning"
              >
                <FlaskConical className="size-3" aria-hidden />
                {t("app.mockBadge")}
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
            <DropdownMenuLabel className="font-normal">
              <div className="text-xs text-muted-foreground">{t("nav.organization")}</div>
              <div className="text-sm">{session.organization.name}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {signedInUser && (
              <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
                {t("nav.signedInAs", { name: signedInUser.primaryEmailAddress?.emailAddress ?? signedInUser.id })}
              </DropdownMenuLabel>
            )}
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
