# Org Brain UI and the Slack app: shared workflow logic

This maps every state and transition in the Slack app's UI/UX state-transition file to Org Brain UI, for issue #15. The IDs, triggers, actors, guards, effects and failure targets come unchanged from the Slack reference copy in [`docs/reference/uiux-slack-state-transitions.md`](../reference/uiux-slack-state-transitions.md). This file only adds the web side: which screen or control shows the state, the web interaction that triggers the transition, and how the person learns the outcome.

Generated, with `slack-parity.json` beside it, by `node scripts/uiux/build-state-mapping.mjs`. Edit the mapping in that script, not these files.

## Status

| Status | Meaning | States | Transitions |
|---|---|---|---|
| mapped | Org Brain UI has an element with the same logic today (mock). | 4 | 14 |
| partial | An element exists but the logic or feedback differs; see its discrepancy. | 24 | 28 |
| missing | Nothing on the web yet; the reason says why. | 73 | 124 |
| server-only | Enforced inside Org Brain; nothing for the web to show. | 0 | 6 |

Org Brain UI implements the ISO workflow, not UI/UX v1 or v2 (owner, 10 Dec; #15). The UI/UX-specific groups are listed so every ID appears, but are not implemented. The ISO workflow's own steps are mapped when Org Brain shares the ISO state model. The shared groups (setup, approval cards, agent runs, Release, Closure, help, typed messages and refused actions) are used by the ISO workflow too, and are mapped in full.

## Discrepancies

### D1. Three decisions, not two

- **Slack:** Approve; Request revision (reason; the agent revises the same pull request and a new card follows); Reject (reason; the pull request is closed and the project stops at PH-R, with no way back).
- **Org Brain UI today:** Approve and Reject only. The web's Reject (reason required) means "send back": the AI revises and a new review round starts. There is no terminal reject and no PH-R state.
- **Proposal:** Rename the web's Reject to Request revision, keeping its behaviour. Add a separate Reject that ends the project, behind a confirmation dialog that says nothing will be merged and there is no way back. Contract: ApprovalService.requestRevision(reviewId, reason) and reject(reviewId, reason); ReviewStatus gains revision_requested; ProjectStatus gains rejected.
- **Next:** Raise as its own UI/UX issue (UI, contract and Figma change).
- **IDs:** `GT-04`, `GT-07`, `GT-08`, `TR-GT-03`, `TR-GT-07`, `TR-GT-08`, `PH-R`

### D2. What gates Approve

- **Slack:** Approve is disabled while the mandatory checks run ("Checks running x of y") and absent when one fails. A failed check sends the card back to the agent automatically, at most twice. The server refuses a forced Approve.
- **Org Brain UI today:** Verification results are shown, but they don't gate Approve. Approve is gated on something Slack doesn't have: every required document has been opened.
- **Proposal:** Gate Approve on the checks, as Slack does, through a server-computed ReviewerContext.approveBlockedBy (checks_running | checks_failed | documents_unopened). Keep the document-opened rule only if the owner wants it on both channels; otherwise drop it, since parity means the same guards.
- **Next:** Ask the owner (keep or drop the document-opened rule); the contract change follows.
- **IDs:** `GT-01`, `GT-03`, `TR-GT-01`, `TR-GT-02`, `TR-X-06`

### D3. Agent runs have no stalled, failed or retry states

- **Slack:** A run with no activity for 10 minutes shows "may have stopped" with Check now; a failed turn shows the error with Try again; a run that can't tell its project stops before doing anything, with Try again.
- **Org Brain UI today:** Only a project-wide status (running or failed). No per-run status, no Check now, no Try again.
- **Proposal:** An AgentRun status line in the conversation, with the same states (starting, running with stage k of n and elapsed time, waiting for an answer, may have stopped, failed, stopped before starting) and Check now / Try again buttons gated by a thread.reply-equivalent capability (run.continue). Contract: AgentRun type, a run.updated event, and RunService.checkNow / retry.
- **Next:** Fix in the UI once the contract is agreed in #16; the mock can simulate it before then.
- **IDs:** `AR-04`, `AR-05`, `AR-08`, `TR-AR-05`, `TR-AR-06`, `TR-AR-07`, `TR-AR-08`, `TR-AR-12`, `TR-AR-13`

### D4. No way to reply to the agent

- **Slack:** Members reply in the thread: a typed answer to a question, an instruction after a reply without a card, "continue". While an approval card waits, a typed message is held and the person is told privately to use the card.
- **Org Brain UI today:** Members can only answer structured question cards. The only free-text composer is the Stage 4 design-instruction composer.
- **Proposal:** A conversation composer, gated by run.reply, that is enabled while an agent run is waiting or has replied without a card. While an approval card waits, the composer is disabled with the reason shown, instead of accepting a message and then holding it. That's the same rule, enforced before the person types rather than after.
- **Next:** Fix in the UI once the contract is agreed in #16.
- **IDs:** `AR-06`, `TR-AR-04`, `TR-AR-11`, `TR-TM-01`, `TR-X-18`

### D5. Setup is a different process

- **Slack:** Five persisted, shared steps: connections check, workflow choice, brief (text or one .md/.txt file of at most 1 MB), team with per-step approvers limited by role, then name and Create. Org Brain creates one repository. Anyone with project.create can continue someone else's setup.
- **Org Brain UI today:** A five-step wizard that only exists in one browser until Create: details, members with a role, two repositories chosen by the person (application and ISO deliverables), an input file tree, then AI organization of the files. No connections check, no workflow choice, no per-step approvers.
- **Proposal:** Rebuild the web wizard on Slack's steps once the owner decides the model: Connections (read-only check), Workflow, Brief, Team and approvals, Create. Keep it client-side until Create unless the owner wants a setup that several people continue (TR-SU-27). In that case setups need the persisted project_setups row through the API.
- **Next:** Waits for the owner's decision; raised in #15.
- **IDs:** `SU-00`, `SU-01`, `SU-02`, `SU-03`, `SU-04`, `SU-05`, `SU-06`, `SU-07`, `SU-08`, `SU-09`, `SU-10`, `SU-11`, `SU-12`, `SU-13`

### D6. Approvers are per project, not per step

- **Slack:** Each step has named approvers. The organization limits roles per step (Closure: PM only; Requirements (SRS): not Dev). Setup refuses Done while nobody may approve the first step.
- **Org Brain UI today:** One approval policy (all or any) per project, and a project-wide stage.review capability.
- **Proposal:** Review.eligibleReviewerIds and ReviewerContext.canDecide already let the server decide per step, so the card needs no change. Setup and Settings need a per-step approvers editor with role-locked ticks, and the policy moves per step.
- **Next:** Contract change; follows D5.
- **IDs:** `SU-07`, `SU-08`, `TR-SU-15`, `TR-X-04`, `TR-X-05`, `TR-X-07`, `TR-X-14`

### D7. No project.create permission

- **Slack:** Only roles the organization allows (PM by default) may start or continue a setup.
- **Org Brain UI today:** Everyone sees New project.
- **Proposal:** An organization-level capability list on CurrentSession (project.create, org.manage) so New project is hidden or explained, with the server still refusing.
- **Next:** Small contract and UI change; can be done now in the mock.
- **IDs:** `TR-SU-01`, `TR-SU-03`, `TR-X-01`

### D8. Stale and closed cards

- **Slack:** A press on a card whose pull request moved replaces the card. A press on a decided, replaced or unknown card is refused with "This card is no longer open… Use the newest card". A repeated decision is recorded once.
- **Org Brain UI today:** A superseded review shows as superseded. A decision on a closed review fails with the generic conflict toast "This conflicts with the current state". Repeats aren't de-duplicated by key.
- **Proposal:** A conflict reason code (card_closed | card_replaced) with Slack's wording, a link that scrolls to the newest card, and an idempotency key on every decision.
- **Next:** Fix in the UI with the contract work.
- **IDs:** `GT-09`, `GT-10`, `TR-GT-09`, `TR-X-16`, `TR-X-17`, `TR-X-08`

### D9. Release and Closure have no web stage (see ISO-1)

- **Slack:** Release is a design hand-over record (nothing is built or deployed). Closure verifies every earlier baseline, and only a PM approves it.
- **Org Brain UI today:** The nine stages end with CI/CD and Developer Handoff, which do something different (credentials, publication). The shared card and agent-run components would render both steps, but no stage exists to hold them.
- **Proposal:** Follows the owner's model decision.
- **Next:** Waits for the owner's decision.
- **IDs:** `RL-01`, `RL-02`, `RL-03`, `RL-04`, `RL-05`, `RL-06`, `CL-01`, `CL-02`, `CL-03`, `CL-04`, `CL-05`, `CL-06`

### D10. Help is private messages in Slack

- **Slack:** /help answers privately with the step, who may continue or approve, and what happens next.
- **Org Brain UI today:** No help command. Screens show the stage and the reviewers, but not "You cannot approve this step. Who can: …".
- **Proposal:** No help command on the web. Put the same facts where they apply: a line on every card saying whether you can act and who can; and a "nothing waits for anyone" line on a completed project.
- **Next:** Fix in the UI (copy and one line per card).
- **IDs:** `TR-HP-01`, `TR-HP-02`, `TR-HP-03`, `TR-HP-04`, `TR-HP-05`, `TR-HP-06`

### ISO-1. Steps

- **Slack:** Ten steps, each an agent run ending in an approval card: TOR, Project plan, Requirements (SRS), Architecture, Feature-issue plan, Build, Testing, UAT, Release, Closure.
- **Org Brain UI today:** Nine stages: Intake, Planning, Requirements, Design, Implementation, Testing, UAT, CI/CD, Handoff. Missing: Feature-issue plan, Release, Closure. Web-only: CI/CD.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-2. Design step

- **Slack:** Architecture is a document; a change is Request revision on its card.
- **Org Brain UI today:** Design is a prototype with a preview; people give instructions on selected components.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-3. Repositories

- **Slack:** One repository per project, created by Org Brain through its GitHub App.
- **Org Brain UI today:** Two repositories chosen by the person: the application and `<app>-iso-29110-deliverables`.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-4. Input

- **Slack:** The terms of reference: text or one .md/.txt file.
- **Org Brain UI today:** A folder tree of client files, organized by the AI.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-5. Credentials

- **Slack:** No credentials store; hosting is connected by the organization.
- **Org Brain UI today:** Stage 8 collects deployment credentials.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-6. Previews

- **Slack:** A preview deployment per Build, used by the readiness checks and UAT.
- **Org Brain UI today:** Previews in Design and Implementation.
- **Proposal:** Follow Org Brain (recommended to the owner in #15).
- **Next:** Waits for the owner's decision.
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

## Lifecycle

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `PH-0` | No project | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-1` | Setup | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-S` | Requirements (SRS) | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-2` | UI/UX design | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-3` | Release | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-4` | Closure | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-5` | Complete | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-X` | Setup cancelled | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-R` | Rejected at a gate | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-L0-01` | PH-0 → PH-1 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-02` | PH-1 → PH-2 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-03` | PH-2 → PH-3 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-04` | PH-3 → PH-4 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-05` | PH-4 → PH-5 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-06` | PH-1 → PH-X | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-07` | PH-2 → PH-R | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-08` | PH-3 → PH-R | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-09` | PH-4 → PH-R | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-10` | PH-1 → PH-S | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-11` | PH-S → PH-2 | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `TR-L0-12` | PH-S → PH-R | valid | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |

## Setup (both workflows)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `SU-00` | Menu shown | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-01` | Checking connections | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-02` | Connections blocked | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-03` | Choosing the workflow | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-04` | Waiting for the brief | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-05` | Brief received | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-06` | Brief refused | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-07` | Team and approvals | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-08` | One member's approvals | New project wizard (create-project-wizard.tsx) | — | — | missing (D5): The web wizard has different steps; rebuild after the model decision |
| `SU-09` | Ready to create | New project wizard (create-project-wizard.tsx) → Details step | Name field | Inline name errors (required, format, duplicate) | partial (D5) |
| `SU-10` | Changing the name | New project wizard (create-project-wizard.tsx) → Details step | Edit the name | Inline name error | partial (D5) |
| `SU-11` | Creating the project | New project wizard (create-project-wizard.tsx) | Create (button disabled while creating) | Spinner on Create | partial (D5) |
| `SU-12` | Creation failed | New project wizard (create-project-wizard.tsx) | Create again | Error toast; the wizard keeps its data | partial (D5) |
| `SU-13` | Project created | Project page | — | Redirect to the new project; stage 1 starts | partial (D5) |
| `PH-0` | No project | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |
| `PH-X` | Setup cancelled | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-SU-01` | PH-0 → SU-01 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-02` | PH-0 → SU-00 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-03` | SU-00 → SU-01 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-04` | SU-01 → SU-03 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-05` | SU-01 → SU-02 | failure | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-06` | SU-02 → SU-01 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-07` | SU-03 → SU-03 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-08` | SU-03 → SU-05 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-09` | SU-04 → SU-05 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-10` | SU-04 → SU-06 | failure | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-11` | SU-05 → SU-04 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-12` | SU-05 → SU-07 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-13` | SU-07 → SU-08 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-14` | SU-08 → SU-08 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-15` | SU-08 → SU-07 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-16` | SU-08 → SU-07 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-17` | SU-07 → SU-09 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-18` | SU-09 → SU-10 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-19` | SU-10 → SU-09 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-20` | SU-10 → SU-10 | failure | Enter an invalid name | Inline name error | partial (D5) |
| `TR-SU-21` | SU-09 → SU-11 | valid | Create | Create disabled while creating | partial (D5) |
| `TR-SU-22` | SU-11 → SU-13 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-23` | SU-11 → SU-12 | failure | — | Error toast | partial (D5) |
| `TR-SU-24` | SU-12 → SU-11 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-25` | SU-02 → PH-X | valid | Cancel / leave the wizard | Nothing is created | mapped |
| `TR-SU-26` | SU-09 → SU-09 | failure | Create with a taken name | Inline "duplicate" name error (Slack suggests a new name instead) | partial (D5) |
| `TR-SU-27` | SU-11 → SU-13 | valid | — | — | missing (D5): Follows the rebuilt setup |
| `TR-SU-28` | SU-03 → PH-X | valid | Cancel / leave the wizard | Nothing is created (the wizard stores nothing before Create) | mapped |

## UI/UX v2: Requirements (SRS)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `SR-01` | SRS start requested | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-02` | SRS did not start | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-03` | SRS agent running | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-04` | SRS stopped without a card | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-05` | SRS card | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-06` | SRS revision requested | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-07` | SRS revision not delivered | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-08` | SRS approved, recording | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-09` | SRS recording blocked | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `SR-10` | SRS rejected | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-SR-01` | SU-13 → SR-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-02` | SU-13 → SR-02 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-03` | SR-01 → SR-03 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-04` | SR-03 → SR-04 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-05` | SR-03 → SR-05 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-06` | SR-04 → SR-03 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-07` | SR-05 → SR-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-08` | SR-06 → SR-05 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-09` | SR-05 → SR-08 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-10` | SR-08 → SR-09 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-SR-11` | SR-05 → SR-10 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

## UI/UX v2: UI/UX design

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `D2-01` | UI/UX agent started | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-02` | UI/UX agent running | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-03` | Build stopped without a card | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-04` | Graded; import into Figma started | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-05` | Import waiting for the designer | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-06` | Import retried automatically | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-07` | Import working | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-08` | Import quiet | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-09` | Import stopped | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-10` | Import started again | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-11` | Import reported | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-12` | Import recording failed | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-13` | Design card with Figma | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-14` | Design card without Figma | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-15` | Design revision requested | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-16` | Design approved, recording | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `D2-17` | Design rejected | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-D2-01` | SR-08 → D2-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-02` | D2-01 → D2-02 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-03` | D2-02 → D2-03 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-04` | D2-03 → D2-02 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-05` | D2-02 → D2-04 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-06` | D2-02 → D2-14 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-07` | D2-04 → D2-05 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-08` | D2-05 → D2-07 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-09` | D2-05 → D2-06 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-10` | D2-06 → D2-09 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-11` | D2-07 → D2-08 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-12` | D2-08 → D2-07 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-13` | D2-08 → D2-09 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-14` | D2-09 → D2-10 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-15` | D2-10 → D2-05 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-16` | D2-07 → D2-11 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-17` | D2-11 → D2-13 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-18` | D2-11 → D2-12 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-19` | D2-13 → D2-15 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-20` | D2-15 → D2-02 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-21` | D2-13 → D2-16 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-22` | D2-14 → D2-16 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-23` | D2-16 → RL-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-D2-24` | D2-13 → D2-17 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

## UI/UX v1: UI/UX design

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `DS-01` | Design start requested | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-02` | Designer start refused | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-03` | Waiting for the designer | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-04` | Retried automatically | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-05` | Never started, twice | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-06` | Designer working | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-07` | Quiet | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-08` | Designer disconnected | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-09` | Designer over time | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-10` | Design reported | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-11` | Hand-over failed | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-12` | Design card: checks running | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-13` | Design card: checks late | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-14` | Design card: checks failed | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-15` | Design card: ready to decide | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-16` | Design card: writing a reason | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-17` | Design card: approvals partial | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-18` | Revision requested | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-19` | Design approved, recording | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-20` | Recording blocked | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `DS-21` | Design rejected | — | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-DS-01` | SU-13 → DS-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-02` | DS-01 → DS-03 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-03` | DS-01 → DS-02 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-04` | DS-03 → DS-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-05` | DS-03 → DS-04 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-06` | DS-04 → DS-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-07` | DS-04 → DS-05 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-08` | DS-06 → DS-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-09` | DS-06 → DS-07 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-10` | DS-07 → DS-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-11` | DS-07 → DS-08 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-12` | DS-08 → DS-06 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-13` | DS-06 → DS-09 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-14` | DS-05 → DS-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-15` | DS-06 → DS-10 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-16` | DS-06 → DS-06 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-17` | DS-08 → DS-10 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-18` | DS-10 → DS-12 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-19` | DS-10 → DS-11 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-20` | DS-12 → DS-15 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-21` | DS-12 → DS-13 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-22` | DS-13 → DS-15 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-23` | DS-12 → DS-14 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-24` | DS-14 → DS-18 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-25` | DS-15 → DS-16 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-26` | DS-16 → DS-15 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-27` | DS-16 → DS-18 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-28` | DS-18 → DS-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-29` | DS-16 → DS-21 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-30` | DS-15 → DS-17 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-31` | DS-15 → DS-19 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-32` | DS-19 → RL-01 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-33` | DS-19 → DS-20 | failure | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-DS-34` | DS-10 → DS-12 | valid | — | — | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |

## Release (both workflows)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `RL-01` | Release agent running | Conversation timeline → agent-run status line (new) | Check now when stalled | Agent-run status line | partial (D9): No Release or Closure stage in the nine-stage model |
| `RL-02` | Release refused: design changed | Conversation timeline → status message (message-item.tsx) | Reply in the composer (CL-02) | The agent's reply naming the reason | partial (D9) |
| `RL-03` | Release card | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card for the step | partial (D9): No Release or Closure stage in the nine-stage model |
| `RL-04` | Release revision requested | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card closed with the revision reason | partial (D1) |
| `RL-05` | Release approved, recording | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved; next step starts | partial (D9) |
| `RL-06` | Release rejected | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Rejected, nothing merged | missing (D1) |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-RL-01` | RL-01 → RL-03 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-02` | RL-01 → RL-02 | failure | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-03` | RL-01 → RL-02 | failure | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-04` | RL-03 → RL-03 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-05` | RL-03 → RL-04 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-06` | RL-04 → RL-03 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-08` | RL-03 → RL-05 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-09` | RL-05 → CL-01 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-RL-11` | RL-03 → RL-06 | valid | Reject with a reason | Rejected, nothing merged | missing (D1) |

## Closure (both workflows)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `CL-01` | Closure agent running | Conversation timeline → agent-run status line (new) | Check now when stalled | Agent-run status line | partial (D9): No Release or Closure stage in the nine-stage model |
| `CL-02` | Closure refused | Conversation timeline → status message (message-item.tsx) | Reply in the composer (CL-02) | The agent's reply naming the reason | partial (D9) |
| `CL-03` | Closure card | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card for the step | partial (D9): No Release or Closure stage in the nine-stage model |
| `CL-04` | Closure revision requested | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card closed with the revision reason | partial (D1) |
| `CL-05` | Closure approved, recording | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved; next step starts | partial (D9) |
| `CL-06` | Closure rejected | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Rejected, nothing merged | missing (D1) |
| `PH-5` | Complete | — | — | — | missing: Mapped once Org Brain shares the ISO workflow's state model |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-CL-01` | CL-01 → CL-03 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-02` | CL-01 → CL-02 | failure | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-05` | CL-03 → CL-04 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-06` | CL-04 → CL-03 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-08` | CL-03 → CL-05 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-09` | CL-05 → PH-5 | valid | As the shared card and run transitions | As the shared card and run transitions | partial (D9) |
| `TR-CL-11` | CL-03 → CL-06 | valid | Reject with a reason | Rejected, nothing merged | missing (D1) |

## Shared: an approval card

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `GT-01` | Card: checks running | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Approve disabled with "Checks running (x of y)" | missing (D2): Checks don't gate Approve today |
| `GT-02` | Card: ready | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject buttons | Card with enabled Approve | mapped (D1) |
| `GT-03` | Card: checks failed | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Checks failed" in place of Approve | missing (D2): Failed checks don't block Approve today |
| `GT-04` | Card: writing a reason | Reject dialog (review-card.tsx RejectDialog) | Dialog with a required reason; Cancel | Inline error when the reason is empty | partial (D1): One dialog serves both revision and reject today |
| `GT-05` | Card: approvals partial | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Reviewer list with each decision; policy line "all reviewers must approve" | partial (D1): No "Approvals: n of m" count |
| `GT-06` | Card: approved | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Status badge Approved; reviewer list shows who approved; buttons removed | mapped |
| `GT-07` | Card: revision requested | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Status badge Rejected with the reason; a new round follows | partial (D1): Called Rejected on the web |
| `GT-08` | Card: rejected | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Closed card: rejected, nothing merged | missing (D1): No terminal reject on the web |
| `GT-09` | Card: replaced (stale) | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Superseded badge on the old card; a new round card below | partial (D8) |
| `GT-10` | Card no longer open | Toast (sonner) | Any decision on a closed card | Generic conflict toast | partial (D8): Needs Slack's wording and a link to the newest card |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-GT-01` | GT-01 → GT-02 | valid | review.updated event | Approve becomes enabled | missing (D2) |
| `TR-GT-02` | GT-01 → GT-03 | failure | review.updated event | "Checks failed" | missing (D2) |
| `TR-GT-03` | GT-02 → GT-04 | valid | Click Request revision or Reject | Reason dialog opens | partial (D1) |
| `TR-GT-04` | GT-04 → GT-02 | valid | Cancel | Dialog closes; buttons unchanged | mapped |
| `TR-GT-05` | GT-02 → GT-06 | valid | Click Approve | Card shows Approved; the next stage starts and the stage tracker moves | mapped |
| `TR-GT-06` | GT-02 → GT-05 | valid | Click Approve (policy all, not last) | Your decision shown; others pending | mapped |
| `TR-GT-07` | GT-04 → GT-07 | valid | Submit reason | Card closed with the reason; a new round follows | partial (D1) |
| `TR-GT-08` | GT-04 → GT-08 | valid | Submit reason after confirming | Project shows Rejected, nothing merged | missing (D1) |
| `TR-GT-09` | GT-02 → GT-09 | valid | Click on a card whose pull request moved | Card replaced by a new round | partial (D8) |

## Shared: an agent run

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `AR-01` | Agent starting | Conversation timeline → status message (message-item.tsx) | — | "<Stage> started" status message | partial (D3): No per-run record; the project status carries it |
| `AR-02` | Agent running | Conversation timeline → status message (message-item.tsx) | — | Streaming message and the project's Running status | partial (D3): No "stage k of n" or elapsed time |
| `AR-03` | Agent asked a question | Conversation timeline → question card (question-card.tsx) | Choose an option or type the answer, then Submit | Card shows Answered; Waiting on You lists it until answered | mapped |
| `AR-04` | Agent may have stopped | Conversation timeline → agent-run status line (new) | Check now | "May have stopped" line | missing (D3): No liveness state on the web |
| `AR-05` | Agent failed | Conversation timeline → agent-run status line (new) | Try again | Project status Failed | partial (D3): No per-run error or Try again |
| `AR-06` | Agent replied, no card | Conversation timeline → status message (message-item.tsx) | Reply in the composer | The agent's reply | partial (D4): No composer to reply with an instruction |
| `AR-07` | Agent posted its card | Conversation timeline → review card (src/components/conversation/review-card.tsx) | The card's buttons | Review card appears; Waiting on You lists it for its reviewers | mapped |
| `AR-08` | Agent stopped: project or workflow unknown | Conversation timeline → agent-run status line (new) | Try again | "Stopped before doing any work" | missing (D3) |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-AR-01` | AR-01 → AR-02 | valid | message.delta / run.updated event | Status updates in place | partial (D3) |
| `TR-AR-02` | AR-02 → AR-03 | valid | question.updated event | Question card appears; Waiting on You count rises | mapped |
| `TR-AR-03` | AR-03 → AR-02 | valid | Choose an option, Submit | Card shows the answer; the run continues | mapped |
| `TR-AR-04` | AR-03 → AR-02 | valid | Type in the card's answer field (free text or note), Submit | Card shows the answer | mapped: The web takes typed answers in the card, not in a thread |
| `TR-AR-05` | AR-02 → AR-04 | failure | run.updated event | "May have stopped" with Check now | missing (D3) |
| `TR-AR-06` | AR-04 → AR-02 | valid | Check now | Status back to running | missing (D3) |
| `TR-AR-07` | AR-02 → AR-05 | failure | run.updated event | Project status Failed | partial (D3) |
| `TR-AR-08` | AR-05 → AR-02 | valid | Try again | New status line; the run continues | missing (D3) |
| `TR-AR-09` | AR-02 → AR-06 | valid | message.created event | The agent's reply in the timeline | mapped |
| `TR-AR-10` | AR-02 → AR-07 | valid | review.updated event | Review card appears | mapped |
| `TR-AR-11` | AR-06 → AR-02 | valid | Send an instruction | Message appears; the run continues | missing (D4) |
| `TR-AR-12` | AR-02 → AR-08 | failure | run.updated event | "Stopped before doing any work" with Try again | missing (D3) |
| `TR-AR-13` | AR-08 → AR-02 | valid | Try again | Run continues | missing (D3) |

## Help and typed messages

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-HP-01` | PH-0 → PH-0 | valid | Open the app | Projects and what waits for you | partial (D10) |
| `TR-HP-02` | SU-03 → SU-03 | valid | — | "Who may continue" line on the setup step | missing (D10) |
| `TR-HP-03` | DS-12 → DS-12 | valid | — | Reviewer list on the card; missing "You cannot approve this step. Who can: …" | partial (D10) |
| `TR-HP-04` | RL-01 → RL-01 | valid | — | Stage tracker shows the step | partial (D10) |
| `TR-HP-05` | PH-5 → PH-5 | valid | — | "Every step is approved; nothing waits for anyone" | missing (D10) |
| `TR-HP-06` | PH-0 → PH-0 | valid | — | Home explains how to start a project; nothing is created | mapped: No top-level mention on the web |
| `TR-TM-01` | DS-12 → DS-12 | valid | Type a message | While a card waits: composer disabled with the reason; while a run is active: sent to the agent | missing (D4) |

## Refused actions

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-X-01` | SU-03 → SU-03 | prohibited | — | Hidden, or disabled with the reason; the server refuses | missing (D7) |
| `TR-X-02` | SU-00 → SU-00 | prohibited | — | — | server-only: No shared menu cards on the web: each person has their own screen |
| `TR-X-03` | SU-11 → SU-11 | prohibited | Second click on Create | Create disabled while creating; the server refuses a duplicate | mapped: Server-side idempotency still needed |
| `TR-X-04` | SU-07 → SU-07 | prohibited | Next | Inline error: nobody may approve the first step | missing (D6) |
| `TR-X-05` | SU-08 → SU-08 | prohibited | — | Locked tick with "PM only" | missing (D6) |
| `TR-X-06` | DS-12 → DS-12 | prohibited | — | Approve not offered until checks pass; the server refuses | missing (D2) |
| `TR-X-07` | DS-15 → DS-15 | prohibited | — | Decision buttons not shown (canDecide false); the server refuses | mapped (D6) |
| `TR-X-08` | DS-15 → DS-15 | prohibited | Double-click a decision | Buttons disabled while sending; no idempotency key | partial (D8) |
| `TR-X-09` | DS-06 → DS-06 | prohibited | — | — | server-only: Designer endpoint check, server to server |
| `TR-X-10` | DS-06 → DS-06 | prohibited | — | — | server-only: Designer endpoint check, server to server |
| `TR-X-11` | DS-05 → DS-05 | prohibited | Start the design again | Button disabled while a run starts; the server refuses a second run | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-X-12` | DS-18 → DS-18 | prohibited | Request revision | Refused with a reason while a design run is drawing | missing: Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow |
| `TR-X-13` | DS-12 → DS-12 | prohibited | — | — | server-only: Gate chain rule inside Org Brain |
| `TR-X-14` | CL-03 → CL-03 | prohibited | — | Decision buttons not shown for non-PMs (canDecide false) | mapped (D6) |
| `TR-X-15` | RL-01 → RL-01 | prohibited | — | — | server-only: Agent behaviour; nothing for the web to show |
| `TR-X-16` | GT-06 → GT-10 | prohibited | Decision on a closed card | Generic conflict toast | partial (D8) |
| `TR-X-17` | GT-02 → GT-10 | prohibited | — | — | server-only: Cards from before 9 Dec exist only in Slack |
| `TR-X-18` | GT-02 → GT-02 | prohibited | — | Composer disabled while a card waits, with the reason | missing (D4) |
