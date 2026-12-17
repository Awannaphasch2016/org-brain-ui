import type { Goal, GoalJudgment, GoalsReport } from "@/domain/types";
import { ServiceError } from "../errors";

/** Demo goals after the Figma Goals screen: four goals, goal 3 with evidence produced and waiting on the owner. */
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();

let goals: Goal[] | null = null;

function seed(): Goal[] {
  const none = (position: number, statement: string, type: Goal["evidence"][number]["type"], producedBy: string | null) => ({
    position,
    statement,
    type,
    producedBy,
    checkedBy: "owner",
    state: "nothing_yet" as const,
    produced: null,
    judgment: null,
  });
  return [
    {
      key: "goal-1",
      number: 1,
      name: "Centralize agent coordination and run overnight without interruption",
      kind: "capability",
      deadline: "Today (minimum)",
      verified: 0,
      total: 2,
      evidence: [none(1, "Every platform agent takes its work from the agent bus", "run_result", "Zoe"), none(2, "A night passes with no permission prompt", "run_result", null)],
    },
    {
      key: "goal-2",
      number: 2,
      name: "Product demonstration videos",
      kind: "deliverable",
      deadline: "Before the partner meeting · Thu 17 Dec",
      verified: 0,
      total: 1,
      evidence: [none(1, "One video per phase agent", "artifact", "Mei")],
    },
    {
      key: "goal-3",
      number: 3,
      name: "ISO workflow walkthrough",
      kind: "deliverable",
      deadline: null,
      verified: 0,
      total: 3,
      evidence: [
        {
          position: 1,
          statement: "One ISO workflow passes every gate",
          type: "run_result",
          producedBy: null,
          checkedBy: "owner",
          state: "produced",
          produced: { at: hoursAgo(3), by: "Lunch poll 1", url: null, summary: "10 of 10 gates approved", eventId: "ev_1" },
          judgment: null,
        },
        none(2, "The walkthrough is recorded from beginning to end", "artifact", "Mei"),
        none(3, "You accept the walkthrough", "human_judgment", null),
      ],
    },
    {
      key: "goal-4",
      number: 4,
      name: "Ready for someone other than me to use",
      kind: "outcome",
      deadline: "Before Fri 18 Dec · 15:00",
      verified: 0,
      total: 1,
      evidence: [none(1, "Someone other than the owner finishes a project", "human_judgment", null)],
    },
  ];
}

export function mockGoals(): GoalsReport {
  goals ??= seed();
  return { goals: structuredClone(goals), busConnected: true };
}

export function judgeMockGoal(goalKey: string, position: number, verdict: GoalJudgment["verdict"], note: string | null): GoalJudgment {
  goals ??= seed();
  const goal = goals.find((g) => g.key === goalKey);
  const evidence = goal?.evidence.find((e) => e.position === position);
  if (!goal || !evidence) throw new ServiceError("not_found", "No such evidence");
  const judgment: GoalJudgment = { verdict, note, at: new Date().toISOString(), by: "owner" };
  evidence.judgment = judgment;
  evidence.state = verdict;
  goal.verified = goal.evidence.filter((e) => e.state === "verified").length;
  return judgment;
}
