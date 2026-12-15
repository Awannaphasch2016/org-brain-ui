import type { ReportView } from "@/domain/types";

/** Mock Report page data, shaped like org-brain's GET /web/report (figures from 12–15 Dec 2026). */
export function mockReport(now = Date.now()): ReportView {
  const at = (hoursAgo: number) => new Date(now - hoursAgo * 3600_000).toISOString();
  return {
    updatedAt: at(0),
    since: at(72),
    until: at(0),
    needsYou: [
      { id: "9", title: "Confirm the ORG_BRAIN_UI_URL setting: the last step before the web sign-in test", url: null, agent: "hugo", since: at(96), reason: "only the owner can confirm a production setting" },
    ],
    platformAgents: { states: { working: 4, idle: 3, silent: 1, no_session: 1 }, unclaimed: { count: 2, oldestAt: at(5) } },
    goals: {
      takenAt: at(1),
      active: [
        { id: "web-identity", name: "Every user on the web", priority: "P1", deadline: null, closed: 11, total: 12, status: { kind: "waits_owner", text: "Waits on you · 4 days" }, lastActivityAt: at(96), open: [{ ref: "org-brain#449", title: "Plan: agent work for every Org Brain user", url: null }] },
        { id: "web-real-data", name: "Web app on real data", priority: "P1", deadline: null, closed: 55, total: 61, status: { kind: "waits_agent", text: "Waits on Org Brain agent · 43 h" }, lastActivityAt: at(43), open: [{ ref: "org-brain-ui#95", title: "Plan and estimate: switch production from demo data", url: null }] },
        { id: "web-acceptance", name: "Web app accepted by testing", priority: "P2", deadline: null, closed: 22, total: 24, status: { kind: "waits_agent", text: "Waits on another platform agent · 60 h" }, lastActivityAt: at(60), open: [] },
        { id: "iso-slack", name: "ISO workflow on Slack", priority: "P2", deadline: null, closed: 46, total: 53, status: { kind: "idle", text: "No activity · 40 h" }, lastActivityAt: at(40), open: [] },
        { id: "cost", name: "Cost measured and reduced", priority: "P3", deadline: null, closed: 30, total: 34, status: { kind: "moving", text: "Moving · worked on today" }, lastActivityAt: at(2), open: [] },
        { id: "uiux-v1", name: "UI/UX v1 workflow", priority: "P3", deadline: null, closed: 14, total: 18, status: { kind: "idle", text: "Nothing queued · 2 fixes wait for a reviewer" }, lastActivityAt: at(56), open: [] },
      ],
      done: [{ id: "web-parity", name: "Web app matches Slack", priority: null, deadline: null, closed: 49, total: 49, status: { kind: "done", text: "Done" }, lastActivityAt: at(70), open: [] }],
    },
    spend: {
      totalUsd: 1.87,
      calls: 1984,
      subagentUsd: 1.44,
      subagentShare: 0.77,
      byPhaseAgent: [
        { agent: "uiux", costUsd: 0.65, ownUsd: 0.2, subagentUsd: 0.45, calls: 732, subagents: [{ agent: "figma-design-grader", calls: 570, inputTokens: 67573370, cachedTokens: 66295808, outputTokens: 427315, costUsd: 0.45, pricedCalls: 570 }] },
        { agent: "specification", costUsd: 0.71, ownUsd: 0.15, subagentUsd: 0.56, calls: 650, subagents: [{ agent: "srs-writer", calls: 382, inputTokens: 38738571, cachedTokens: 38198912, outputTokens: 385733, costUsd: 0.28, pricedCalls: 382 }, { agent: "web-design-spec-grader", calls: 107, inputTokens: 5992666, cachedTokens: 5313920, outputTokens: 427951, costUsd: 0.21, pricedCalls: 107 }, { agent: "srs-verifier", calls: 12, inputTokens: 492351, cachedTokens: 221952, outputTokens: 140449, costUsd: 0.07, pricedCalls: 12 }] },
        { agent: "shared", costUsd: 0.25, ownUsd: 0, subagentUsd: 0.25, calls: 292, subagents: [{ agent: "sonnet-coder", calls: 292, inputTokens: 29311019, cachedTokens: 28601344, outputTokens: 319680, costUsd: 0.25, pricedCalls: 292 }] },
        { agent: "architecture", costUsd: 0.21, ownUsd: 0.03, subagentUsd: 0.18, calls: 195, subagents: [] },
        { agent: "release", costUsd: 0.03, ownUsd: 0.03, subagentUsd: 0, calls: 73, subagents: [] },
        { agent: "closure", costUsd: 0.02, ownUsd: 0.02, subagentUsd: 0, calls: 42, subagents: [] },
      ],
      drivers: [
        { agent: "figma-design-grader", costUsd: 0.45, calls: 570, inputTokens: 67573370, cachedTokens: 66295808 },
        { agent: "srs-writer", costUsd: 0.28, calls: 382, inputTokens: 38738571, cachedTokens: 38198912 },
        { agent: "sonnet-coder", costUsd: 0.25, calls: 292, inputTokens: 29311019, cachedTokens: 28601344 },
      ],
      notCounted: ["Claude Code sessions of platform agents", "Vercel hosting", "Tool use per call"],
    },
  };
}
