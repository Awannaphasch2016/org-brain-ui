"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { STAGE_KEYS, type StageKey, type WaitingItem } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { ServiceError } from "@/services/errors";
import { useLive } from "@/hooks/use-live";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { useSession } from "@/components/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** Where an item opens in its project: an approval's card, or the step a question waits in. */
/**
 * Org Brain writes some summaries with the step's key ("Decide on the srs card", #177): name the step instead.
 * "release" is Org Brain's word for the rel step; uiux has its own label.
 */
export function readableSummary(summary: string, stageName: (stage: StageKey) => string): string {
  return summary.replace(/\bthe (tor|plan|srs|arc|iss|bld|tst|uat|rel|cls|uiux|release) card\b/g, (_, key: string) => `the ${stageName((key === "release" ? "rel" : key) as StageKey)} card`);
}

export function waitingHref(item: WaitingItem) {
  if (!item.project || !item.step) return null;
  const base = `/projects/${item.project.id}/stages/${item.step}`;
  return item.kind === "approval" && item.cardId ? `${base}?review=${item.cardId}` : base;
}

const NUMBER_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function pageTitle(t: TFunction, locale: string, n: number) {
  if (n === 0) return t("waiting.titleNone");
  if (n === 1) return t("waiting.titleOne");
  return t("waiting.titleMany", { n: locale === "en" && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : n });
}

export function WaitingPage() {
  const { t, locale } = useI18n();
  const services = useServices();
  const { data, error, loading, reload } = useLive(() => services.waiting.list(), [], (cb) => services.waiting.subscribe(cb));
  // Answers sent from here leave the queue at once; Org Brain closes them when the phase agent moves on.
  const [sent, setSent] = useState<string[]>([]);
  const items = (data ?? []).filter((i) => !sent.includes(i.id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto grid max-w-7xl gap-8 px-8 py-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section aria-labelledby="waiting-title">
          <h1 id="waiting-title" className="text-3xl font-medium tracking-tight">
            {loading || error ? t("waiting.title") : pageTitle(t, locale, items.length)}
          </h1>
          {loading ? (
            <LoadingState />
          ) : error instanceof ServiceError && error.code === "not_found" ? (
            <EmptyState title={t("waiting.notAvailable")} hint={t("waiting.notAvailableHint")} className="mt-6 rounded-xl border bg-surface" />
          ) : error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : items.length === 0 ? (
            <EmptyState title={t("waiting.emptyUnanswered")} className="mt-6 rounded-xl border bg-surface" />
          ) : (
            <Queue items={items} selected={selected} onSelect={setSelectedId} />
          )}
        </section>
        {selected ? <ItemCard key={selected.id} item={selected} onSent={() => setSent((s) => [...s, selected.id])} /> : null}
      </div>
    </main>
  );
}

function kindLabel(t: TFunction, item: WaitingItem) {
  return item.kind === "question" ? t("waiting.kindQuestion") : item.kind === "approval" ? t("waiting.kindApproval") : t("waiting.kindAgent");
}

/** A web step's name; Org Brain's UI/UX design step has none of its own (#177). */
const stepName = (t: TFunction, stageName: (s: StageKey) => string) => (step: string) =>
  (STAGE_KEYS as readonly string[]).includes(step) ? stageName(step as StageKey) : step === "uiux" ? t("delegates.step.uiux") : step;

/** "Plant tracker · acceptance testing", or the platform agent for a platform agent request. */
function placeOf(item: WaitingItem, stepName: (s: string) => string) {
  if (item.project) return [item.project.name, item.step ? stepName(item.step) : null].filter(Boolean).join(" · ");
  return item.platformAgent ?? "";
}

function Queue({ items, selected, onSelect }: { items: WaitingItem[]; selected: WaitingItem | null; onSelect: (id: string) => void }) {
  const { t, stageName, formatDateTime } = useI18n();
  const { session } = useSession();
  return (
    <ol aria-label={t("waiting.queue")} className="mt-6 border-t border-foreground/80">
      {items.map((item, i) => {
        const current = item.id === selected?.id;
        const elsewhere = item.organization && item.organization.id !== session.organization.id;
        return (
          <li key={item.id} className="border-b">
            <button
              type="button"
              aria-current={current ? "true" : undefined}
              onClick={() => onSelect(item.id)}
              className={cn("flex w-full gap-3 px-2.5 py-3.5 text-left transition hover:bg-muted/60 focus-visible:outline-offset-[-2px]", current && "bg-accent hover:bg-accent")}
            >
              <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-attention text-xs font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start gap-3">
                  <span className="flex-1 text-sm font-medium">{readableSummary(item.summary, stageName)}</span>
                  <span className="shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{kindLabel(t, item)}</span>
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {placeOf(item, stepName(t, stageName))}
                  {elsewhere ? ` · ${t("waiting.otherOrganization", { organization: item.organization!.name })}` : null}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  <time dateTime={item.waitingSince}>{t("waiting.since", { time: formatDateTime(item.waitingSince) })}</time>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ItemCard({ item, onSent }: { item: WaitingItem; onSent: () => void }) {
  const { t, stageName, formatDateTime } = useI18n();
  const place = placeOf(item, stepName(t, stageName));
  return (
    <section aria-labelledby="waiting-item-title" className="self-start rounded-xl border bg-surface p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em]">{kindLabel(t, item)}</span>
        <span className="text-xs text-muted-foreground">{t("waiting.header", { place, time: formatDateTime(item.waitingSince) })}</span>
      </div>
      <h2 id="waiting-item-title" className="mt-3 text-xl font-semibold leading-snug">
        {item.question?.prompt ?? readableSummary(item.summary, stageName)}
      </h2>
      {item.kind === "question" && item.question ? (
        <AnswerForm item={item} onSent={onSent} />
      ) : item.kind === "platform_agent_request" ? (
        <Footer hint={item.platformAgent ? `${t("waiting.fromAgent", { agent: item.platformAgent })}. ${t("waiting.agentHint")}` : t("waiting.agentHint")}>
          {item.url ? (
            <Button asChild variant="outline">
              <a href={item.url} target="_blank" rel="noreferrer">
                {t("waiting.openWork")}
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Button>
          ) : null}
        </Footer>
      ) : (
        <Footer hint={item.kind === "approval" ? t("waiting.cardHint") : t("waiting.projectHint")}>
          {waitingHref(item) ? (
            <Button asChild>
              <Link href={waitingHref(item)!}>{item.kind === "approval" ? t("waiting.openCard") : t("waiting.openProject")}</Link>
            </Button>
          ) : null}
        </Footer>
      )}
    </section>
  );
}

function Footer({ hint, children }: { hint: string; children?: React.ReactNode }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">{hint}</p>
      {children}
    </div>
  );
}

const OWN = "__own__";

function AnswerForm({ item, onSent }: { item: WaitingItem; onSent: () => void }) {
  const { t, stageName } = useI18n();
  const services = useServices();
  const options = item.question!.options;
  const [choice, setChoice] = useState<string>(options[0]?.id ?? OWN);
  const [own, setOwn] = useState("");
  const [sending, setSending] = useState(false);
  const text = choice === OWN ? own.trim() : (options.find((o) => o.id === choice)?.label ?? "");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text) return;
    setSending(true);
    try {
      await services.waiting.answer(item, text);
      toast.success(t("waiting.sent"));
      onSent();
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className="mt-5">
      {options.length === 0 ? (
        <Textarea aria-label={t("waiting.answerPlaceholder")} placeholder={t("waiting.answerPlaceholder")} value={own} onChange={(e) => setOwn(e.target.value)} rows={4} />
      ) : (
        <fieldset className="space-y-2.5">
          <legend className="sr-only">{item.question!.prompt}</legend>
          {[...options, { id: OWN, label: t("waiting.ownAnswer") }].map((o) => {
            const on = choice === o.id;
            return (
              <label key={o.id} className={cn("block cursor-pointer rounded-lg border bg-background px-4 py-3 transition", on && "border-primary bg-accent ring-1 ring-primary")}>
                <span className="flex items-center gap-3 text-sm font-medium">
                  <input type="radio" name="answer" value={o.id} checked={on} onChange={() => setChoice(o.id)} className="size-4 accent-[var(--primary)]" />
                  {o.label}
                </span>
                {o.id === OWN && on ? (
                  <Input autoFocus className="mt-2.5 bg-background" aria-label={t("waiting.ownPlaceholder")} placeholder={t("waiting.ownPlaceholder")} value={own} onChange={(e) => setOwn(e.target.value)} />
                ) : null}
              </label>
            );
          })}
        </fieldset>
      )}
      <Footer hint={t("waiting.goesTo", { agent: stepName(t, stageName)(item.step ?? item.question!.askedBy), project: item.project?.name ?? "" })}>
        <Button type="submit" disabled={!text || sending}>
          {t("waiting.send")}
        </Button>
      </Footer>
    </form>
  );
}
