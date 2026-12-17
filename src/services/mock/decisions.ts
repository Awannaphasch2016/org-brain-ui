import type { DecisionEntry, DecisionsReport, Organization } from "@/domain/types";

/** Demo decisions after the Figma Decisions screen: seven entries over three days, newest first. */
const BANGKOK = "Asia/Bangkok";
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: BANGKOK, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const ago = (days: number, hour: number, minute = 0) => {
  const d = new Date(Date.now() - days * 86400e3);
  d.setUTCHours(hour - 7, minute, 0, 0);
  return d.toISOString();
};

type Row = Omit<DecisionEntry, "day">;
const effect = (used: number, more: Partial<NonNullable<DecisionEntry["effect"]>> = {}) => ({ used, approved: 0, sentBack: 0, rejected: 0, answered: 0, lastUsedAt: null, ...more });

export function mockDecisions(organization: Organization): DecisionsReport {
  const rows: Row[] = [
    {
      id: "d7",
      at: ago(1, 17, 40),
      text: "Testing on Plant tracker is approved, on the second round",
      type: "acceptance",
      scope: { kind: "project", projectKey: "plant-tracker", name: "Plant tracker" },
      by: { kind: "delegate-agent", name: "Approval agent" },
      effect: null,
      mark: "holds",
      withoutYou: true,
    },
    {
      id: "d6",
      at: ago(1, 17, 20),
      text: "Testing on Plant tracker is sent back for two faulty checks",
      type: "acceptance",
      scope: { kind: "project", projectKey: "plant-tracker", name: "Plant tracker" },
      by: { kind: "delegate-agent", name: "Approval agent" },
      effect: null,
      mark: "no-longer-holds",
      withoutYou: true,
    },
    {
      id: "d5",
      at: ago(1, 16, 10),
      text: "The approval agent may answer questions, check and retry on Plant tracker",
      type: "authority",
      scope: { kind: "project", projectKey: "plant-tracker", name: "Plant tracker" },
      by: { kind: "you", name: null },
      effect: effect(1, { answered: 1, lastUsedAt: ago(1, 16, 11) }),
      mark: "holds",
      withoutYou: false,
    },
    {
      id: "d4",
      at: ago(2, 15, 0),
      text: "The approval agent may decide Plant tracker's gates",
      type: "authority",
      scope: { kind: "project", projectKey: "plant-tracker", name: "Plant tracker" },
      by: { kind: "you", name: null },
      effect: effect(4, { approved: 3, sentBack: 1, lastUsedAt: ago(1, 17, 24) }),
      mark: "holds",
      withoutYou: false,
    },
    {
      id: "d3",
      at: ago(2, 11, 5),
      text: "Check and retry on New UI/UX project 3110, taken back after 23 seconds",
      type: "authority",
      scope: { kind: "project", projectKey: "uiux-3110", name: "New UI/UX project 3110" },
      by: { kind: "claude-code", name: null },
      effect: effect(0),
      mark: "no-longer-holds",
      withoutYou: true,
    },
    {
      id: "d2",
      at: ago(3, 14, 30),
      text: "The approval agent may act on every new project",
      type: "authority",
      scope: { kind: "new-projects", projectKey: null, name: null },
      by: { kind: "you", name: null },
      effect: effect(12, { approved: 11, rejected: 1, lastUsedAt: ago(1, 9, 2) }),
      mark: "holds",
      withoutYou: false,
    },
    {
      id: "d1",
      at: ago(3, 10, 0),
      text: "The approval agent may act on Lunch poll 3",
      type: "authority",
      scope: { kind: "project", projectKey: "lunch-poll-3", name: "Lunch poll 3" },
      by: { kind: "you", name: null },
      effect: effect(37, { approved: 34, rejected: 3, lastUsedAt: ago(2, 22, 20) }),
      mark: "holds",
      withoutYou: false,
    },
  ];
  const until = new Date().toISOString();
  return {
    organization: { id: organization.id, name: organization.name },
    since: new Date(Date.now() - 30 * 86400e3).toISOString(),
    until,
    dataSince: rows[rows.length - 1].at,
    decisions: rows.map((r) => ({ ...r, day: dayOf(r.at) })),
  };
}
