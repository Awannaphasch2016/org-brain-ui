import type { PlatformAgentsReport } from "@/domain/types";

const ago = (now: number, minutes: number) => new Date(now - minutes * 60_000).toISOString();

/** Sample platform agents for the mock adapter: one of each state the page shows. */
export function mockPlatformAgents(now = Date.now()): PlatformAgentsReport {
  return {
    updatedAt: new Date(now).toISOString(),
    agents: [
      {
        name: "pia",
        role: "tester",
        state: "working",
        task: { id: "603", title: "Platform agents page for Org Brain UI", url: null, since: ago(now, 12) },
        note: { text: "Drawing the screens in Figma", at: ago(now, 2) },
        lastFinished: { title: "Doorbell rules merged", at: ago(now, 40) },
        since: null,
        waiting: 0,
        onHold: 10,
      },
      {
        name: "sara",
        role: "designer",
        state: "working",
        task: { id: "598", title: "Slack message redesign: chapters and router", url: "https://github.com/Awannaphasch2016/org-brain/issues/524", since: ago(now, 100) },
        note: { text: "Router message done, chapters next", at: ago(now, 9) },
        lastFinished: { title: "Card layout for approvals", at: ago(now, 170) },
        since: null,
        waiting: 1,
        onHold: 0,
      },
      { name: "zane", role: "builder", state: "idle", task: null, note: null, lastFinished: { title: "Reviewed Closure card", at: ago(now, 35) }, since: ago(now, 35), waiting: 0, onHold: 1 },
      { name: "emil", role: "engineer", state: "no_session", task: null, note: null, lastFinished: null, since: ago(now, 2880), waiting: 3, onHold: 0 },
    ],
    needsYou: [
      {
        id: "512",
        title: "Walkthrough 8: answer the pnpm or npm question",
        url: "https://github.com/Awannaphasch2016/org-brain/issues/512",
        agent: "pia",
        since: ago(now, 2880),
        reason: "only a person can answer",
      },
    ],
    unclaimed: { count: 2, oldestAt: ago(now, 20) },
  };
}
