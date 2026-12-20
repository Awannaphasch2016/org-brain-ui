"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import type { PlaygroundAgent, PlaygroundCatalog, PlaygroundRun, PlaygroundStart, PlaygroundSubagent } from "@/domain/playground";
import { modelRef } from "@/domain/playground-labels";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Card } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const REPO = "https://github.com/Awannaphasch2016/org-brain/blob/main/";
const usd = (n: number | undefined) => (n == null ? "—" : `$${n.toFixed(2)}`);
const secs = (ms: number | undefined) => (ms == null ? "—" : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60_000).toFixed(1)} min`);
const lowest = (r: PlaygroundRun) => {
  const s = (r.scores ?? []).map((x) => x.score).filter((x): x is number => x != null);
  return s.length ? Math.min(...s) : null;
};
const models = (r: PlaygroundRun) => {
  const w = r.settings.writerModel ?? r.settings.model ?? "—";
  const v = r.settings.verifierModel ?? r.settings.model ?? w;
  return w === v ? w : `${w} / ${v}`;
};

/**
 * Agent Playground (#209, Ivy's spec): platform owners see how each phase agent and subagent is
 * set up, run the SRS writer + verifier pair alone, and compare two playground runs. A 403 hides
 * the page; a 404 means Org Brain doesn't serve the routes yet (org-brain PR #650).
 */
export function PlaygroundPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const owner = session.capabilities.includes("report.read");
  const catalog = useLive(() => (owner ? services.playground.catalog() : Promise.resolve(null)), [owner]);
  const runs = useLive(() => (owner ? services.playground.runs() : Promise.resolve(null)), [owner]);
  const [selected, setSelected] = useState<string>("specification");
  const [picked, setPicked] = useState<string[]>([]);
  const [compare, setCompare] = useState<PlaygroundRun[] | null>(null);

  const running = runs.data?.runs.some((r) => r.status === "running");
  const reloadRuns = runs.reload;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => void reloadRuns(), 10_000);
    return () => clearInterval(id);
  }, [running, reloadRuns]);

  const error = catalog.error ?? runs.error;
  const hidden = !owner || isServiceError(error, "permission");
  const notServed = isServiceError(error, "not_found");
  const budget = runs.data?.budget ?? catalog.data?.playground.budget;

  const entries = useMemo(() => {
    const out: { key: string; agent: PlaygroundAgent; sub?: PlaygroundSubagent }[] = [];
    for (const a of catalog.data?.agents ?? []) {
      out.push({ key: a.name, agent: a });
      for (const s of a.subagents ?? []) out.push({ key: `${a.name}/${s.name}`, agent: a, sub: s });
    }
    return out;
  }, [catalog.data]);
  const current = entries.find((e) => e.key === selected) ?? entries[0];

  async function openCompare() {
    try {
      const res = await services.playground.runs(picked);
      setCompare(picked.map((id) => res.runs.find((r) => r.id === id)).filter((r): r is PlaygroundRun => !!r));
    } catch (err) {
      toast.error(errorMessage(t, err));
    }
  }

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:px-8">
        <div>
          <h1 className="font-sans text-2xl font-semibold">{t("playground.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("playground.subtitle")}</p>
        </div>

        {hidden ? (
          <EmptyState title={t("playground.ownersOnly")} className="rounded-xl border bg-surface" />
        ) : catalog.loading ? (
          <LoadingState />
        ) : notServed ? (
          <EmptyState title={t("playground.notAvailable")} hint={t("playground.notAvailableHint")} className="rounded-xl border bg-surface" />
        ) : error && !catalog.data ? (
          <ErrorState error={error} onRetry={catalog.reload} />
        ) : catalog.data ? (
          <>
            <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
              <Card title={t("playground.catalog")}>
                <ul className="space-y-1" data-testid="playground-catalog">
                  {entries.map((e) => {
                    // Ivy, 20 Dec: an agent runs alone by input.runsAlone; a subagent by its unit's playground flag.
                    // An agent whose writer/verifier pair runs in the playground says so separately.
                    const alone = e.sub ? !!e.sub.unit?.playground : !!e.agent.input?.runsAlone;
                    const pair = !e.sub && e.agent.unit?.playground ? e.agent.unit.id : null;
                    return (
                      <li key={e.key}>
                        <button
                          type="button"
                          onClick={() => setSelected(e.key)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${e.sub ? "pl-6" : "font-medium"} ${current?.key === e.key ? "bg-muted" : ""}`}
                        >
                          <span className="truncate">{e.sub ? e.sub.name : e.agent.name}</span>
                          {alone && <Badge variant="secondary" className="shrink-0 text-[10px]">{t("playground.canRunAlone")}</Badge>}
                          {pair && <Badge variant="outline" className="shrink-0 text-[10px]">{t("playground.pairRunnable", { pair: pair.toUpperCase() })}</Badge>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
              {current && <Detail agent={current.agent} sub={current.sub} />}
            </div>

            <TryIt catalog={catalog.data} budget={budget} onStarted={() => void runs.reload()} />

            <Card title={t("playground.runs")}>
              {runs.loading && !runs.data ? (
                <LoadingState />
              ) : !runs.data?.runs.length ? (
                <p className="text-sm text-muted-foreground">{t("playground.noRuns")}</p>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm" data-testid="playground-runs">
                      <thead className="text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="w-8" />
                          {(["label", "started", "models", "thresholdRounds", "status", "lowest", "findings", "cost", "duration"] as const).map((k) => (
                            <th key={k} className="whitespace-nowrap px-2 py-1 font-medium">{t(`playground.col.${k}`)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {runs.data.runs.map((r) => {
                          const low = lowest(r);
                          const on = picked.includes(r.id);
                          return (
                            <tr key={r.id}>
                              <td className="px-2 py-1.5">
                                <Checkbox
                                  checked={on}
                                  disabled={!on && picked.length >= 2}
                                  aria-label={t("playground.pick", { label: r.settings.label || r.id })}
                                  onCheckedChange={(v) => setPicked((p) => (v ? [...p, r.id].slice(-2) : p.filter((x) => x !== r.id)))}
                                />
                              </td>
                              <td className="px-2 py-1.5 font-medium">{r.settings.label || <span className="text-muted-foreground">{r.id}</span>}</td>
                              <td className="whitespace-nowrap px-2 py-1.5">{new Date(r.startedAt).toLocaleString("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}</td>
                              <td className="px-2 py-1.5">{models(r)}</td>
                              <td className="px-2 py-1.5">{r.settings.threshold ?? "—"} / {r.settings.maxRounds ?? "—"}</td>
                              <td className="px-2 py-1.5">
                                <span className="inline-flex items-center gap-1" title={r.reason}>
                                  {r.status === "running" && <Loader2 className="size-3 animate-spin" />}
                                  {t(`playground.status.${r.status}`)}
                                </span>
                                {r.status === "failed" && r.reason && <p className="text-xs text-destructive">{r.reason}</p>}
                              </td>
                              <td className={`px-2 py-1.5 ${low != null && low < (r.settings.threshold ?? 8) ? "text-warning font-medium" : ""}`}>{low ?? "—"}</td>
                              <td className="px-2 py-1.5">{r.findings?.length ?? "—"}</td>
                              <td className="px-2 py-1.5">{usd(r.costUsd)}</td>
                              <td className="px-2 py-1.5">{secs(r.durationMs)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Button size="sm" variant="outline" disabled={picked.length !== 2} onClick={() => void openCompare()}>
                    {t("playground.compare")}
                  </Button>
                </div>
              )}
            </Card>

            {compare && compare.length === 2 && <Compare runs={compare} onClose={() => setCompare(null)} />}
            <p className="text-xs text-muted-foreground">{t("playground.limits")}</p>
          </>
        ) : null}
      </div>
    </main>
  );
}

function PathLink({ path }: { path: string }) {
  return (
    <a href={REPO + path} target="_blank" rel="noreferrer" className="break-all font-mono text-xs underline-offset-2 hover:underline">
      {path}
    </a>
  );
}

function Detail({ agent, sub }: { agent: PlaygroundAgent; sub?: PlaygroundSubagent }) {
  const { t } = useI18n();
  const model = sub?.model ?? (agent.model ? { source: "environment" as const, ...agent.model } : undefined);
  const env = model && "env" in model ? model.env : undefined;
  const fallback = modelRef(model && "fallback" in model ? model.fallback : undefined);
  const files = [sub?.files?.agent ?? (!sub ? agent.files?.agent : undefined), !sub ? agent.files?.core : undefined, ...(sub?.files?.instructions ?? []), ...(sub?.files?.skills ?? [])].filter(
    (x): x is string => !!x,
  );
  const tools = sub ? sub.tools : agent.tools;
  const variantModel = (value: unknown) => {
    const ref = modelRef(value);
    if (!ref) return "—";
    return ref.reasoning ? `${ref.id} · ${t("playground.reasoning", { effort: ref.reasoning })}` : ref.id;
  };
  return (
    <Card title={sub ? `${agent.name} › ${sub.name}` : agent.name}>
      <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]" data-testid="playground-detail">
        {sub?.description && (
          <>
            <dt className="text-muted-foreground">{t("playground.does")}</dt>
            <dd>{sub.description}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{t("playground.model")}</dt>
        <dd className="space-y-1">
          {fallback && (
            <div>
              {fallback.id}
              {fallback.reasoning && <span className="text-muted-foreground"> · {t("playground.reasoning", { effort: fallback.reasoning })}</span>}
            </div>
          )}
          {env?.length ? <div className="text-xs text-muted-foreground">{t("playground.envSetting", { names: env.join(", ") })}</div> : null}
          {agent.variants?.map((v) => (
            <div key={v.index} className="text-xs text-muted-foreground">
              {(v.workflows ?? []).join(", ") || `#${v.index}`}: {variantModel(v.model)}
            </div>
          ))}
          {!fallback && !env?.length && !agent.variants?.length && "—"}
        </dd>
        <dt className="text-muted-foreground">{t("playground.files")}</dt>
        <dd className="space-y-0.5">{files.length ? files.map((f) => <div key={f}><PathLink path={f} /></div>) : "—"}</dd>
        <dt className="text-muted-foreground">{t("playground.tools")}</dt>
        <dd className="flex flex-wrap gap-1">{tools?.length ? tools.map((x) => <Badge key={x} variant="outline" className="font-mono text-[11px]">{x}</Badge>) : "—"}</dd>
        {sub?.unit && sub.output != null && (
          <>
            <dt className="text-muted-foreground">{t("playground.output")}</dt>
            <dd>
              <details>
                <summary className="cursor-pointer text-xs">{t("playground.outputSchema")}</summary>
                <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(sub.output, null, 2)}</pre>
              </details>
            </dd>
          </>
        )}
      </dl>
    </Card>
  );
}

function TryIt({ catalog, budget, onStarted }: { catalog: PlaygroundCatalog; budget?: { capUsd: number; spentUsd: number; leftUsd: number }; onStarted: () => void }) {
  const { t } = useI18n();
  const services = useServices();
  const pg = catalog.playground;
  const [input, setInput] = useState("");
  const [model, setModel] = useState(pg.defaults.model);
  const [verifierModel, setVerifierModel] = useState("same");
  const [threshold, setThreshold] = useState(pg.defaults.threshold);
  const [maxRounds, setMaxRounds] = useState(pg.defaults.maxRounds);
  const [extra, setExtra] = useState("");
  const [verifierExtra, setVerifierExtra] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const capReached = !!budget && budget.leftUsd <= 0;

  async function start() {
    setBusy(true);
    try {
      const body: PlaygroundStart = {
        pair: pg.pairs[0]?.pair ?? "srs",
        input,
        model,
        ...(verifierModel !== "same" ? { writerModel: model, verifierModel } : {}),
        threshold,
        maxRounds,
        ...(extra.trim() ? { extraInstructions: extra.trim() } : {}),
        ...(verifierExtra.trim() ? { verifierInstructions: verifierExtra.trim() } : {}),
        ...(label.trim() ? { label: label.trim() } : {}),
      };
      await services.playground.start(body);
      toast.success(t("playground.started"));
      onStarted();
    } catch (err) {
      toast.error(isServiceError(err, "conflict") ? t("playground.capReached") : errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  const modelLabel = (m: (typeof pg.models)[number]) => (m.prices ? `${m.name} · ${usd(m.prices.input)} / ${usd(m.prices.output)} ${t("playground.perMillion")}` : m.name);

  return (
    <Card title={t("playground.tryIt", { pair: pg.pairs[0] ? `${pg.pairs[0].writer} + ${pg.pairs[0].verifier}` : "SRS" })}>
      <div className="space-y-4" data-testid="playground-try">
        {budget && (
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("playground.spent", { spent: usd(budget.spentUsd), cap: usd(budget.capUsd) })}</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${Math.min(100, (budget.spentUsd / (budget.capUsd || 1)) * 100)}%` }} />
            </div>
          </div>
        )}
        {capReached && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">{t("playground.capReached")}</p>}
        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("playground.input")}</span>
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} maxLength={60_000} rows={6} placeholder={t("playground.inputHint")} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.model")}</span>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{pg.models.map((m) => <SelectItem key={m.name} value={m.name}>{modelLabel(m)}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.verifierModel")}</span>
            <Select value={verifierModel} onValueChange={setVerifierModel}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="same">{t("playground.sameModel")}</SelectItem>
                {pg.models.map((m) => <SelectItem key={m.name} value={m.name}>{modelLabel(m)}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.threshold")}</span>
            <Input type="number" min={1} max={10} value={threshold} onChange={(e) => setThreshold(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.rounds")}</span>
            <Input type="number" min={1} max={3} value={maxRounds} onChange={(e) => setMaxRounds(Math.max(1, Math.min(3, Number(e.target.value) || 1)))} />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.extraWriter")}</span>
            <Textarea value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={4000} rows={3} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("playground.extraVerifier")}</span>
            <Textarea value={verifierExtra} onChange={(e) => setVerifierExtra(e.target.value)} maxLength={4000} rows={3} />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-64 space-y-1 text-sm">
            <span className="font-medium">{t("playground.label")}</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />
          </label>
          <Button onClick={() => void start()} disabled={busy || capReached || !input.trim()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {t("playground.run")}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Compare({ runs, onClose }: { runs: PlaygroundRun[]; onClose: () => void }) {
  const { t } = useI18n();
  const [a, b] = runs;
  const keys = ["label", "model", "writerModel", "verifierModel", "threshold", "maxRounds", "extraInstructions", "verifierInstructions"] as const;
  const criteria = [...new Set([...(a.scores ?? []), ...(b.scores ?? [])].map((s) => s.criterion))];
  const score = (r: PlaygroundRun, c: string) => r.scores?.find((s) => s.criterion === c);
  const cell = (r: PlaygroundRun, c: string) => {
    const s = score(r, c);
    const below = s?.score != null && s.score < (r.settings.threshold ?? 8);
    return (
      <td className={`px-2 py-1.5 ${below ? "font-medium text-warning" : ""}`} title={s?.evidence}>
        {s?.score ?? "—"}
      </td>
    );
  };
  return (
    <Card title={t("playground.compareTitle")}>
      <div className="space-y-4 text-sm" data-testid="playground-compare">
        <table className="w-full">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-48 px-2 py-1" />
              <th className="px-2 py-1">{a.settings.label || a.id}</th>
              <th className="px-2 py-1">{b.settings.label || b.id}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {keys.map((k) => {
              const va = a.settings[k] ?? "—";
              const vb = b.settings[k] ?? "—";
              const diff = String(va) !== String(vb);
              return (
                <tr key={k} className={diff ? "bg-warning/10" : ""}>
                  <td className="px-2 py-1.5 text-muted-foreground">{t(`playground.setting.${k}`)}</td>
                  <td className="max-w-xs truncate px-2 py-1.5">{String(va)}</td>
                  <td className="max-w-xs truncate px-2 py-1.5">{String(vb)}</td>
                </tr>
              );
            })}
            {criteria.map((c) => (
              <tr key={c}>
                <td className="px-2 py-1.5 text-muted-foreground">{c}</td>
                {cell(a, c)}
                {cell(b, c)}
              </tr>
            ))}
            <tr>
              <td className="px-2 py-1.5 text-muted-foreground">{t("playground.findingsByKind")}</td>
              {[a, b].map((r) => (
                <td key={r.id} className="px-2 py-1.5">
                  {(["writer", "person", "unit"] as const).map((k) => {
                    const list = (r.findings ?? []).filter((f) => f.kind === k);
                    return list.length ? (
                      <div key={k}>
                        <span className="text-xs text-muted-foreground">{t(`playground.kind.${k}`)}:</span>
                        <ul className="ml-4 list-disc">{list.map((f, i) => <li key={i}>{f.text}</li>)}</ul>
                      </div>
                    ) : null;
                  })}
                  {!r.findings?.length && "—"}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-2 py-1.5 text-muted-foreground">{t("playground.costDuration")}</td>
              {[a, b].map((r) => <td key={r.id} className="px-2 py-1.5">{usd(r.costUsd)} · {secs(r.durationMs)}</td>)}
            </tr>
          </tbody>
        </table>
        <div className="grid gap-4 md:grid-cols-2">
          {[a, b].map((r) => (
            <pre key={r.id} className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-xs">{r.output ?? t("playground.noOutput")}</pre>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>{t("playground.closeCompare")}</Button>
      </div>
    </Card>
  );
}
