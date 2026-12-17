import type { SpendReport } from "@/domain/types";

/**
 * Sample spend for the mock adapter, in the shape of GET /web/spend (#142).
 * The figures follow the agreed design (Figma PZuCRyovy7udRI6p9GzjSb, Round 6):
 * a Dec 5 to Jan 5 billing period on Dec 15, mostly Vercel with some OpenRouter, and Neon (org-brain #634, at Launch list prices).
 */
export function mockSpend(now = Date.now()): SpendReport {
  const dates = ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"];
  const vercel = [1.8, 2.9, 3.6, 1.8, 3.5, 6.0, 4.6, 9.4, 1.1, 0.84];
  const openrouter = [0, 0, 0, 0, 0, 3.16, 0.6, 0.43, 0, 0.12];
  const neon = [0.4, 0.4, 0.4, 0.4, 0.4, 0.5, 0.5, 0.6, 0.4, 0.4];
  const split = (total: number) => {
    const parts: [string, number][] = [
      ["Builds", 0.42],
      ["Monitoring (Observability Plus)", 0.24],
      ["Agent sandboxes", 0.13],
      ["Servers", 0.1],
      ["Saved snapshots", 0.08],
    ];
    const byService: Record<string, number> = {};
    let used = 0;
    for (const [name, share] of parts) {
      const v = Math.round(total * share * 100) / 100;
      byService[name] = v;
      used += v;
    }
    byService.Other = Math.round((total - used) * 100) / 100;
    return byService;
  };
  const round = (n: number) => Math.round(n * 100) / 100;
  const vercelSpent = round(vercel.reduce((a, b) => a + b, 0));
  const openrouterSpent = round(openrouter.reduce((a, b) => a + b, 0));
  const neonSpent = round(neon.reduce((a, b) => a + b, 0));
  const spent = round(vercelSpent + openrouterSpent + neonSpent);
  const daily = dates.map((date, i) => ({ date, total: round(vercel[i] + openrouter[i] + neon[i]), estimated: true }));
  return {
    updatedAt: new Date(now).toISOString(),
    period: { start: "2026-12-05", end: "2027-01-05", today: "2026-12-15" },
    budget: 200,
    total: {
      spent,
      forecast: {
        low: { amount: 54, rule: "7-day average holds" },
        high: { amount: 119, rule: "today's rate holds" },
      },
      average10d: 3.91,
      yesterday: 0.96,
      previous10: [
        { date: "2026-12-03", amount: 2.1 },
        { date: "2026-12-04", amount: 2.4 },
        { date: "2026-12-05", amount: 1.8 },
        { date: "2026-12-06", amount: 2.9 },
        { date: "2026-12-07", amount: 3.6 },
        { date: "2026-12-08", amount: 1.8 },
        { date: "2026-12-09", amount: 3.5 },
        { date: "2026-12-10", amount: 9.16 },
        { date: "2026-12-11", amount: 5.2 },
        { date: "2026-12-12", amount: 9.83 },
      ],
      percentiles: { days: 30, from: "2026-11-15", to: "2026-12-14", p75: 5.4, p90: 9.2 },
    },
    daily,
    vendors: [
      {
        id: "vercel",
        name: "Vercel",
        connected: true,
        spent: vercelSpent,
        share: round(vercelSpent / spent),
        credit: { included: 20, usedUpOn: "2026-12-11" },
        daily: dates.map((date, i) => ({ date, total: vercel[i], byService: split(vercel[i]) })),
        estimated: false,
      },
      {
        id: "openrouter",
        name: "OpenRouter",
        connected: true,
        spent: openrouterSpent,
        share: round(openrouterSpent / spent),
        credit: null,
        daily: dates.map((date, i) => ({ date, total: openrouter[i], byService: { "Model calls": openrouter[i] } })),
        estimated: true,
      },
      {
        id: "neon",
        name: "Neon",
        connected: true,
        spent: neonSpent,
        share: round(neonSpent / spent),
        credit: null,
        daily: dates.map((date, i) => ({ date, total: neon[i], byService: { Compute: round(neon[i] * 0.8), Storage: round(neon[i] * 0.2) } })),
        estimated: true,
        usage: { computeHours: 61.5, storageGbMonth: 0.4, transferGb: 1.2, transferIncludedGbPerProject: 100 },
        projects: [
          { id: "frosty-firefly-19937359", name: "org-brain", spent: round(neonSpent * 0.9), transferGb: 1.1 },
          { id: "young-mud-39743794", name: "office-plant-watering-tracker", spent: round(neonSpent * 0.1), transferGb: 0.1 },
        ],
      },
    ],
    changes: [
      { date: "2026-12-12", vendorId: "vercel", text: "Observability events doubled while open tabs polled Org Brain", amount: 1.8 },
      { date: "2026-12-10", vendorId: "openrouter", text: "Architecture runs used a larger model", amount: 2.5 },
      { date: "2026-12-14", vendorId: "vercel", text: "Hidden tabs stopped polling", amount: -0.9 },
    ],
    sources: [
      { vendorId: "vercel", source: "Vercel billing charges API", estimated: false },
      { vendorId: "openrouter", source: "OpenRouter activity, priced at list rates", estimated: true },
      { vendorId: "neon", source: "Neon consumption, priced at Launch list prices", estimated: true },
    ],
  };
}
