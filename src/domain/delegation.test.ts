// Owner, 19 Dec 2026: "Select all" ticks every action the person may delegate, and only those.
import { test } from "node:test";
import assert from "node:assert/strict";
import { allEligible, delegableChoices, keepEligible, narrowDefault } from "@/domain/delegation";
import type { DelegableOption } from "@/domain/types";

const opt = (action: string, eligible: boolean, step: string | null = null, reason: string | null = null): DelegableOption => ({ action, step, eligible, reason });

test("an action is eligible only when it is eligible on every chosen step", () => {
  const choices = delegableChoices([
    opt("approve", true, "srs"),
    opt("approve", false, "arc", "decided by a person only"),
    opt("run.answer", true, "srs"),
    opt("run.answer", true, "arc"),
  ]);
  assert.deepEqual(choices, [
    { action: "approve", eligible: false, blocked: [{ step: "arc", reason: "decided by a person only" }] },
    { action: "run.answer", eligible: true, blocked: [] },
  ]);
});

test("Select all ticks every eligible action and no other", () => {
  const choices = delegableChoices([opt("approve", true), opt("reject", false, null, "you are not named for this step"), opt("run.check", true), opt("project.create", false)]);
  assert.deepEqual(allEligible(choices), ["approve", "run.check"]);
});

test("known actions come in the app's order; one the app has no words for follows", () => {
  const choices = delegableChoices([opt("run.pause", true), opt("run.check", true), opt("approve", true)]);
  assert.deepEqual(
    choices.map((c) => c.action),
    ["approve", "run.check", "run.pause"],
  );
});

test("the narrow default is answering and checking, only where eligible (W0-6)", () => {
  assert.deepEqual(narrowDefault(delegableChoices([opt("approve", true), opt("run.answer", true), opt("run.check", true)])), ["run.answer", "run.check"]);
  assert.deepEqual(narrowDefault(delegableChoices([opt("run.answer", false), opt("run.check", true)])), ["run.check"]);
  assert.deepEqual(narrowDefault([]), []);
});

test("no options means nothing can be ticked", () => {
  assert.deepEqual(allEligible(delegableChoices([])), []);
});

test("ticks no longer eligible are dropped when the scope changes", () => {
  const choices = delegableChoices([opt("approve", false, "arc", "decided by a person only"), opt("run.answer", true)]);
  assert.deepEqual(keepEligible(["approve", "run.answer", "run.retry"], choices), ["run.answer"]);
});
