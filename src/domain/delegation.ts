// The grant form's choices (owner, 19 Dec 2026): what a person may delegate comes from Org Brain's
// `GET /web/agents/:agentId/delegable`, never from this app. "Select all" ticks exactly the eligible
// actions; there is no "everything" grant.
import { DELEGATE_ACTIONS, NARROW_DEFAULT_ACTIONS, type DelegableOption, type DelegateAction, type StageKey } from "@/domain/types";

/** One action the form offers: eligible only when every entry Org Brain sent for it is eligible. */
export interface DelegableChoice {
  action: DelegateAction | string;
  eligible: boolean;
  /** Why not, per step (step null when the entry is not about one step). Empty when eligible. */
  blocked: { step: StageKey | string | null; reason: string | null }[];
}

/**
 * Org Brain lists an action once, or once per named step. The person ticks an action for every chosen
 * step at once, and Org Brain refuses a grant that names an action ineligible on any of them, so an
 * action is offered as eligible only when all its entries are. Known actions come first, in the app's
 * order; an action the app has no words for yet follows, as Org Brain named it.
 */
export function delegableChoices(options: readonly DelegableOption[]): DelegableChoice[] {
  const byAction = new Map<string, DelegableOption[]>();
  for (const o of options) byAction.set(o.action, [...(byAction.get(o.action) ?? []), o]);
  const known = DELEGATE_ACTIONS.filter((a) => byAction.has(a));
  const other = [...byAction.keys()].filter((a) => !(DELEGATE_ACTIONS as readonly string[]).includes(a));
  return [...known, ...other].map((action) => {
    const entries = byAction.get(action)!;
    const blocked = entries.filter((e) => !e.eligible).map((e) => ({ step: e.step, reason: e.reason }));
    return { action, eligible: blocked.length === 0, blocked };
  });
}

/** "Select all": every eligible action, and only those. */
export const allEligible = (choices: readonly DelegableChoice[]) => choices.filter((c) => c.eligible).map((c) => c.action);

/** The narrow start (W0-6): answering questions and running checks, where eligible. */
export const narrowDefault = (choices: readonly DelegableChoice[]) =>
  NARROW_DEFAULT_ACTIONS.filter((a) => choices.some((c) => c.action === a && c.eligible));

/** The ticked actions that are still eligible after the options changed (another project or steps). */
export const keepEligible = (ticked: readonly (DelegateAction | string)[], choices: readonly DelegableChoice[]) =>
  ticked.filter((a) => choices.some((c) => c.action === a && c.eligible));
