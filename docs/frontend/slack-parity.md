# Org Brain UI and the Slack app: the ISO workflow

This maps every state and transition of the Slack app's ISO workflow to Org Brain UI, for issue #15. The IDs, triggers, actors, guards, effects and failure targets come unchanged from the Slack reference copy in [`docs/reference/iso-slack-state-transitions.md`](../reference/iso-slack-state-transitions.md). This file only adds the web side: which screen or control shows the state, the web interaction that triggers the transition, and how the person learns the outcome.

Generated, with `slack-parity.json` beside it, by `node scripts/parity/build-slack-parity.mjs`. Edit the mapping in that script, not these files.

## Status

| Status | Meaning | States | Transitions |
|---|---|---|---|
| mapped | Org Brain UI has an element with the same logic today (mock). | 129 | 200 |
| partial | An element exists but the logic or feedback differs; see its discrepancy. | 0 | 2 |
| missing | Nothing on the web yet; the reason says why. | 0 | 0 |
| server-only | Enforced inside Org Brain; nothing for the web to show. | 0 | 1 |

Org Brain UI implements Org Brain's ISO workflow (owner, 10 Dec; #15), with Org Brain's ten ISO steps as its stages (ISO-1, #27). The web's stages are the ten ISO steps, keyed as the backend keys them: tor (TOR), plan (Project plan), srs (Requirements (SRS)), arc (Architecture), iss (Feature-issue plan), bld (Build), tst (Testing), uat (User acceptance (UAT)), rel (Release) and cls (Closure).

## Discrepancies

### D1. Three decisions, not two

- **Slack:** Approve; Request revision (reason; the agent revises the same pull request and a new card follows); Reject (reason; the pull request is closed and the project stops at PH-R, with no way back). On the Project plan, Reject draft closes the pull request without stopping the project (ST-PLN-08).
- **Org Brain UI today:** Approve; Request revision (reason required; the AI revises and a new round follows); Reject behind a confirmation dialog (reason required; "Nothing will be merged, and there is no way back"), after which the card and project show Rejected, the stage tracker stops and the conversation ends with "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged." The Project plan card has Reject draft (reason required; the AI drafts the plan again in a new round) in place of Reject. Contract: ApprovalService.requestRevision, reject, rejectDraft; ReviewStatus revision_requested, draft_rejected, rejected; ProjectStatus rejected.
- **Proposal:** Rename the web's Reject to Request revision, keeping its behaviour. Add a separate Reject that ends the project, behind a confirmation dialog that says nothing will be merged and there is no way back. Contract: ApprovalService.requestRevision(reviewId, reason) and reject(reviewId, reason); ReviewStatus gains revision_requested; ProjectStatus gains rejected.
- **Next:** Done (#19).
- **IDs:** `GT-04`, `GT-07`, `GT-08`, `TR-GT-03`, `TR-GT-07`, `TR-GT-08`, `PH-R`, `ST-*-07`, `TR-*-09`, `ST-PLN-08`, `TR-L0-R01…R09`

### D2. What gates Approve

- **Slack:** Approve is disabled while the mandatory checks run ("Checks running x of y") and absent when one fails. A failed check sends the card back to the agent automatically, at most twice. The server refuses a forced Approve, and refuses Approve while open items are due by the gate (TR-X-19).
- **Org Brain UI today:** Approve is gated by the server-computed Review.approveBlockedBy: disabled with "Checks running (x of y)" while checks run; hidden with "A check failed: <name>. The card goes back to the AI to fix it." when one fails (sent back automatically, at most twice per step); disabled with "Open items due by this step: n" and the items listed while open items are due. A forced Approve is refused (not_ready). The document-opened rule was dropped.
- **Proposal:** Gate Approve on the checks and on open items, as Slack does, through a server-computed ReviewerContext.approveBlockedBy (checks_running | checks_failed | open_items, each with details); today's Review.unresolvedIssues becomes the open-items list. Keep the document-opened rule only if the owner wants it on both channels; otherwise drop it, since parity means the same guards.
- **Next:** Done (#20).
- **IDs:** `GT-01`, `GT-03`, `TR-GT-01`, `TR-GT-02`, `TR-X-06`, `TR-X-19`

### D3. Agent runs have no stalled, failed or retry states

- **Slack:** A run with no activity for 10 minutes shows "may have stopped" with Check now; a failed turn shows the error with Try again; a run that can't tell its project stops before doing anything, with Try again.
- **Org Brain UI today:** An agent-run status line under the current step's conversation (RunStatusLine), from AgentRun and the run.updated event, with Slack's wording: "<Step> started."; "<Step> running · stage k of n: <what it is doing>" with a progress bar and the elapsed time; "<Step>: waiting for an answer below."; "<Step> may have stopped: no activity for 10 minutes." with Check now; "<Step> stopped with an error: <error>." with Try again; "<Step> stopped before doing any work: its session could not tell which project and workflow it is for, and the AI does not guess. Nothing was changed." with Try again. Check now and Try again need run.continue; others see the state without the buttons. Check now answers in a toast; Try again logs "<name> pressed Try again. The agent continues." and starts a new run. Contract: RunService.getCurrent / checkNow / retry (Org Brain's runs/check and runs/retry).
- **Proposal:** An AgentRun status line in the conversation, with the same states (starting, running with stage k of n and elapsed time, waiting for an answer, may have stopped, failed, stopped before starting) and Check now / Try again buttons gated by a thread.reply-equivalent capability (run.continue). Contract: AgentRun type, a run.updated event, and RunService.checkNow / retry.
- **Next:** Done (#21) in the mock. Org Brain's project-view run should also carry the session id, progress, last activity and error (web-api.md §2, proposed).
- **IDs:** `AR-04`, `AR-05`, `AR-08`, `TR-AR-05`, `TR-AR-06`, `TR-AR-07`, `TR-AR-08`, `TR-AR-12`, `TR-AR-13`

### D4. No way to reply to the agent

- **Slack:** Members reply in the thread: a typed answer to a question, an instruction after a reply without a card, "continue". While an approval card waits, a typed message is held and the person is told privately to use the card.
- **Org Brain UI today:** A conversation composer at the bottom of the current step (ReplyComposer), for members with run.reply. Enabled while the agent works (the message goes to the running agent, as in Slack: "The agent is working. A message you send now goes to it while it works."), waits for an answer, replied without a card, or may have stopped, failed or stopped before starting; a reply continues the run (Slack's "continue"). While an approval card waits it is off with "This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card." Every reply can carry .md, .txt, .csv or .json files (UTF-8, at most 1 MB each and 5 per reply), shown as removable chips; anything else is refused before upload with a message naming the file and the reason. Sent replies show their files in the timeline. Enter sends, Shift+Enter adds a line; a reply needs text.
- **Proposal:** A conversation composer, gated by run.reply, that is enabled while an agent run is waiting or has replied without a card. While an approval card waits, the composer is disabled with the reason shown, instead of accepting a message and then holding it. That's the same rule, enforced before the person types rather than after.
- **Next:** Done (#22) in the mock. ReplyService.send posts { text, files: { name, text }[] } to /web/projects/:id/replies (web-api.md §4).
- **IDs:** `AR-06`, `TR-AR-04`, `TR-AR-11`, `TR-TM-01`, `TR-X-18`

### D5. Setup is a different process

- **Slack:** Five persisted, shared steps: connections check, workflow choice, brief (text or one .md/.txt file of at most 1 MB), team with per-step approvers limited by role, then name and Create. Org Brain creates one repository. Anyone with project.create can continue someone else's setup.
- **Org Brain UI today:** Org Brain's five steps (#23): connections (Slack, GitHub and Knowledge, with each line's detail and advice, and Check again), the ISO workflow, one TOR (pasted, or one .md/.txt file of at most 1 MB), the team with per-step approval ticks limited by job role, then the name (from the TOR's title) and Create. With the http adapter these are steps of Org Brain's setup object (/web/setups), the same one Slack uses; Try again re-sends Create on the same setup. The web has no list to continue someone else's setup yet (TR-SU-27).
- **Proposal:** Add a "Continue a setup" list from GET /web/setups, so a setup someone started in Slack or another browser can be finished on the web (TR-SU-27).
- **Next:** Done (#23) in the mock: SetupService.checkConnections (GET /web/setup/connections) and POST /web/projects { name, workflow, tor, team[].approverFor, idempotencyKey } (web-api.md §6). The project's Inputs are a read-only TOR view (ISO-4).
- **IDs:** `SU-00`, `SU-01`, `SU-02`, `SU-03`, `SU-04`, `SU-05`, `SU-06`, `SU-07`, `SU-08`, `SU-09`, `SU-10`, `SU-11`, `SU-12`, `SU-13`

### D6. Approvers are per project, not per step

- **Slack:** Each step has named approvers. The organization limits roles per step (Closure: PM only; Requirements (SRS): not Dev). Setup refuses Done while nobody may approve the first step.
- **Org Brain UI today:** Setup ticks the steps each member approves (#23), limited by job role, and those ticks decide each step's eligible reviewers. Settings → Approvals (#24) shows a steps × members grid with the same role-locked ticks and each step's policy (All or Any one); the Project Lead (project.manage) saves it, and no step, done ones included, can be left with nobody (a done step can open again). A waiting card follows the change as in Slack: only approvals from people still named count, and the change never decides it; the next Approve does.
- **Proposal:** Review.eligibleReviewerIds and ReviewerContext.canDecide already let the server decide per step, so the card needs no change. Setup and Settings need a per-step approvers editor with role-locked ticks, and the policy moves per step.
- **Next:** Done (#23, #24) in the mock: ProjectMember.approverFor decides each step's eligible reviewers; Project.stagePolicies holds each step's policy; PUT /web/projects/:id/approvals edits both (web-api.md §6).
- **IDs:** `TR-X-04`, `TR-X-05`, `TR-X-07`, `TR-X-14`

### D7. No project.create permission

- **Slack:** Only roles the organization allows (PM by default) may start or continue a setup.
- **Org Brain UI today:** CurrentSession.capabilities carries project.create (and org.manage). Without project.create, Home replaces Create project with the reason ("Your role can't start projects. Project managers can by default; ask an organization admin if you need to."), the sidebar hides its + button and /projects/new shows "You can't start a project" with Back to projects. The server still refuses ProjectService.create with permission.
- **Proposal:** An organization-level capability list on CurrentSession (project.create, org.manage) so New project is hidden or explained, with the server still refusing.
- **Next:** Done (#25) in the mock. Org Brain's /web/session should send project.create from the organization's allowed roles (PM by default).
- **IDs:** `TR-SU-01`, `TR-SU-03`, `TR-X-01`

### D8. Stale and closed cards

- **Slack:** A press on a card whose pull request moved replaces the card. A press on a decided, replaced or unknown card is refused with "This card is no longer open… Use the newest card". A repeated decision is recorded once.
- **Org Brain UI today:** A decision on a card that is no longer open is refused with conflict reason card_closed (decided or closed) or card_replaced (a newer card replaced it), shown as "This card is no longer open. Use the newest card." with a "Go to the newest card" action (from newestCardId) that scrolls to the card and highlights it. A replaced card shows Superseded and "Replaced by a newer card." with the same link (Review.replacedById). Every decision press sends one idempotency key (Idempotency-Key header and body); a repeated key returns the earlier result, so a double click is recorded once.
- **Proposal:** A conflict reason code (card_closed | card_replaced) with Slack's wording, a link that scrolls to the newest card, and an idempotency key on every decision.
- **Next:** Done (#26).
- **IDs:** `GT-09`, `GT-10`, `TR-GT-09`, `TR-X-16`, `TR-X-17`, `TR-X-08`

### D9. Steps the web has no stage for (see ISO-1)

- **Slack:** Feature-issue plan (GitHub issues, then hosting and database set up), Release (release notes, then the production deployment) and Closure (PM only, closes the project) are steps with their own cards.
- **Org Brain UI today:** The web follows the ten ISO steps. Feature-issue plan: the card lists the feature issues (ISS-001 …) with Validation, Feature issues, Components with an issue, Build order, Hosting and Database facts; after Approve, status lines report the GitHub issues created, the hosting line, the storage line and the Neon database. Release: the card shows the Release Notes, the facts (Delivery, Production deployment, Approved baselines verified, Files in the package, Known limitations) and "Approve starts the production deployment of the approved build."; after Approve, "Production deployment started for <id>: <url> goes live when the build finishes." Closure: only the PM may approve ("Approve and close the project"); approving closes the project, and a completed project says "Nothing is waiting for anyone. The project is complete." CI/CD and Developer Handoff are gone; the scope statement no longer rules out a production release.
- **Proposal:** Follows ISO-1. The shared card and agent-run components render these steps.
- **Next:** Done (#27).
- **IDs:** `PH-ISS`, `PH-REL`, `PH-CLS`, `ST-ISS-*`, `ST-REL-*`, `ST-CLS-*`

### D10. Help is private messages in Slack

- **Slack:** /help answers privately with the step, who may continue or approve, and what happens next.
- **Org Brain UI today:** No help command on the web (owner's decision). Every card that waits for a person says whether you can act and who can: "You can approve this step." or "You cannot approve this step. Who can: <names>." on review cards, "You can answer this question." or "You cannot answer this question. Who can: <names>." on question cards. A completed project says "Nothing is waiting for anyone. The project is complete."
- **Proposal:** No help command on the web. Put the same facts where they apply: a line on every card saying whether you can act and who can; and a "nothing waits for anyone" line on a completed project.
- **Next:** Done (#28).
- **IDs:** `TR-HP-01`, `TR-HP-02`, `TR-HP-03`, `TR-HP-04`, `TR-HP-05`, `TR-HP-06`

### D11. No recording step after Approve

- **Slack:** After Approve, Org Brain merges the step's pull request, then a recording pull request marks the step approved in project.yaml. The next step starts only when that merges. If its check fails within 5 minutes, the step shows "recording blocked" and nothing starts.
- **Org Brain UI today:** After Approve the step stays active while the approval is recorded: the approved card says "Recording the approval… <next step> starts when it is recorded." (Closure: "The project closes when it is recorded.") and the project's status is "Recording the approval". The next step starts only when recording finishes. If recording is blocked, the card says "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here.", a status line says the same, and nothing starts. From Org Brain's project view: step state recording / recording_blocked with blockedReason (StageState.recording).
- **Proposal:** A stage substate recording | recording_blocked on StageView, shown on the approved card ("Recording the baseline…" / "Recording blocked: CI <state>"), with the stage tracker advancing only when recording completes.
- **Next:** Done (#29).
- **IDs:** `ST-*-05`, `ST-*-06`, `TR-*-08`

### D12. No defect-fix loop from Testing back to Build

- **Slack:** Approving Testing while the report has open major or critical code defects records Build and Testing as needs-review and starts a defect-fix build; Testing runs again after it.
- **Org Brain UI today:** The Testing card lists open code defects. With an open major or critical one its button reads "Approve with open defects" and the card says Build and Testing will be recorded as needs review and a defect-fix build starts; once approved it says "Approved with open defects; a fix build runs next." Build becomes current again (tracker "Build · round 2", run status line "Defect-fix build (round 2)") and Testing shows needs review; the defect-fix build posts a new Build card (round 2), then Testing runs again (round 2). Earlier rounds stay in the conversation, read-only. From Org Brain's project view: step state needs_review and round (StageState.needsReview, StageState.round).
- **Proposal:** Allow a completed stage to re-open as a new round (StageView.round, with the earlier rounds kept read-only), and show the loop on the stage tracker (Build → Testing again).
- **Next:** Done (#30).
- **IDs:** `TR-L0-13`, `ST-TST-09`, `TR-TST-12`, `TR-TST-13`, `ST-BLD-09`, `TR-BLD-11`

### ISO-1. Steps

- **Slack:** Ten steps, each an agent run ending in an approval card: TOR, Project plan, Requirements (SRS), Architecture, Feature-issue plan, Build, Testing, UAT, Release, Closure.
- **Org Brain UI today:** The same ten steps, keyed as the backend keys them (tor, plan, srs, arc, iss, bld, tst, uat, rel, cls), each ending in an approval card. The stage tracker's short labels: TOR, Plan, Requirements, Architecture, Issues, Build, Testing, UAT, Release, Closure.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#27).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-2. Design step

- **Slack:** Architecture is a document; a change is Request revision on its card.
- **Org Brain UI today:** Architecture / Design is a document reviewed on its card; Request revision asks for changes. The prototype, preview and design instructions were removed.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#31).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-3. Repositories

- **Slack:** One repository per project, created by Org Brain through its GitHub App.
- **Org Brain UI today:** One repository per project, made by the server at Create (#23). Settings shows it as the project repository; projects made before keep their two.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#23).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-4. Input

- **Slack:** The terms of reference: text or one .md/.txt file.
- **Org Brain UI today:** One TOR given at setup (pasted, or one .md/.txt file of at most 1 MB), kept unchanged as intake/tor-source.md. The Deliverables tab's TOR view shows it read-only with Download; files attached to answers are listed below it. No folder upload, AI organizing or file manager.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#23).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-5. Credentials

- **Slack:** No credentials store; hosting is connected by the organization.
- **Org Brain UI today:** No credentials store; Release uses the organization's hosting connection.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#32).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

### ISO-6. Previews

- **Slack:** A preview deployment per Build, used by the readiness checks and UAT.
- **Org Brain UI today:** One preview deployment per verified Build (build-1, build-2, …). Build, Testing and UAT have a Preview tab that shows the latest verified build, with a selector for earlier builds. Testing and UAT messages cite the build they run against.
- **Proposal:** Follow Org Brain.
- **Next:** Done (#33).
- **IDs:** the ISO workflow's own steps, mapped when its state model is shared

## Lifecycle

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `PH-0` | No project | Home page | — | No projects yet; New project | mapped |
| `PH-1` | Setup | New project wizard (create-project-wizard.tsx) | — | Setup's five steps: connections, workflow, TOR, team and approvals, name and create | mapped |
| `PH-TOR` | TOR | Stage tracker → TOR | — | Active stage highlighted | mapped |
| `PH-PLN` | Project plan | Stage tracker → Project plan | — | Active stage highlighted | mapped |
| `PH-SRS` | Requirements (SRS) | Stage tracker → Requirements (SRS) | — | Active stage highlighted | mapped |
| `PH-ARC` | Architecture | Stage tracker → Architecture | — | Active stage highlighted | mapped |
| `PH-ISS` | Feature-issue plan | Stage tracker → Feature-issue plan | — | Active stage highlighted | mapped |
| `PH-BLD` | Build | Stage tracker → Build | — | Active stage highlighted | mapped |
| `PH-TST` | Testing | Stage tracker → Testing | — | Active stage highlighted | mapped |
| `PH-UAT` | User acceptance (UAT) | Stage tracker → User acceptance (UAT) | — | Active stage highlighted | mapped |
| `PH-REL` | Release | Stage tracker → Release | — | Active stage highlighted | mapped |
| `PH-CLS` | Closure | Stage tracker → Closure | — | Active stage highlighted | mapped |
| `PH-X` | Setup cancelled | New project wizard (create-project-wizard.tsx) | Cancel / leave | Nothing is created | mapped |
| `PH-R` | Rejected at a gate | Project page | — | Status Rejected; banner "This project was rejected. Nothing was merged."; the closing line; the stage tracker stops; project read-only | mapped |
| `PH-5` | Complete | Project page (completed) | — | After Closure is approved: "Closing the project", then "Project closed" with the closure summary, "Closure approved · every step of this project is approved.", status Complete and the banner "Nothing is waiting for anyone. The project is complete." | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-L0-01` | PH-0 → PH-1 | valid | Create project | Setup opens | mapped |
| `TR-L0-02` | PH-1 → PH-TOR | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-03` | PH-TOR → PH-PLN | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-04` | PH-PLN → PH-SRS | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-05` | PH-SRS → PH-ARC | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-06` | PH-ARC → PH-ISS | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-07` | PH-ISS → PH-BLD | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-08` | PH-BLD → PH-TST | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-09` | PH-TST → PH-UAT | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-10` | PH-UAT → PH-REL | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-11` | PH-REL → PH-CLS | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-12` | PH-CLS → PH-5 | valid | Approve on the card | The next stage becomes active | mapped |
| `TR-L0-13` | PH-TST → PH-BLD | valid | Approve with open defects on the Testing card | Build active again for a fix round, then Testing again (round 2) | mapped |
| `TR-L0-14` | PH-1 → PH-X | valid | Cancel / leave | Nothing is created | mapped |
| `TR-L0-R01` | PH-TOR → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R02` | PH-SRS → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R03` | PH-ARC → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R04` | PH-ISS → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R05` | PH-BLD → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R06` | PH-TST → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R07` | PH-UAT → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R08` | PH-REL → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |
| `TR-L0-R09` | PH-CLS → PH-R | valid | Reject on the card | Project Rejected; nothing merged; the project stops | mapped |

## Setup

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `SU-00` | Menu shown | Home page | Create project | Home's Create project starts a setup (the web has no menu card) | mapped |
| `SU-01` | Checking connections | New project wizard (create-project-wizard.tsx) → Connections | — | "Checking the connections…" while GET /web/setup/connections runs | mapped |
| `SU-02` | Connections blocked | New project wizard (create-project-wizard.tsx) → Connections | Check again | The connection that is not ready is marked "Not connected"; "Setup can't continue until both are connected…"; Next is off | mapped |
| `SU-03` | Choosing the workflow | New project wizard (create-project-wizard.tsx) → Workflow | Choose ISO/IEC 29110 workflow | One workflow card; Next is off until it is chosen | mapped |
| `SU-04` | Waiting for the terms of reference | New project wizard (create-project-wizard.tsx) → Terms of reference | Paste the TOR, or Upload a file | Text box and file button (one .md or .txt of at most 1 MB) | mapped |
| `SU-05` | Terms of reference received | New project wizard (create-project-wizard.tsx) → Terms of reference | Clear and give another, or Next | The TOR's title, source (file name or pasted text), size and first lines | mapped |
| `SU-06` | Terms of reference refused | New project wizard (create-project-wizard.tsx) → Terms of reference | Give another | The reason: "Only a .md or .txt file can be used.", "Upload one file only." or "The TOR is over 1 MB." | mapped |
| `SU-07` | Team and approvals | New project wizard (create-project-wizard.tsx) → Team and approvals | Add member, Approvals, Done | Each member with their job role, project role and "Approves n of 10 steps"; the starter can't be removed | mapped |
| `SU-08` | One member's approvals | New project wizard (create-project-wizard.tsx) → Approvals dialog | Tick the steps; Save or Cancel | Ten ticks; those the job role doesn't allow are off with the reason ("PM only", "Not for developers") | mapped |
| `SU-09` | Ready to create | New project wizard (create-project-wizard.tsx) → Name and create | Create project, Change name | Workflow, TOR and team summary; the name suggested from the TOR's title | mapped |
| `SU-10` | Changing the name | New project wizard (create-project-wizard.tsx) → Name and create | Save the name, or Cancel | Name field with its problem (required, over 80 characters, taken) | mapped |
| `SU-11` | Creating the project | New project wizard (create-project-wizard.tsx) → Name and create | — | "Creating the project and its repository…" | mapped |
| `SU-12` | Creation failed | New project wizard (create-project-wizard.tsx) → Name and create | Try again | "The project couldn't be created. Nothing was made; try again." | mapped |
| `SU-13` | Project created | Project page | — | "<name> created"; the project opens at its TOR step, which starts | mapped |
| `PH-0` | No project | Home page | — | No projects yet; New project | mapped |
| `PH-X` | Setup cancelled | New project wizard (create-project-wizard.tsx) | Cancel / leave | Nothing is created | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-SU-01` | PH-0 → SU-01 | valid | Create project (Home) | Setup opens and checks the connections. Only people with project.create see Create project; the server refuses the rest (D7) | mapped |
| `TR-SU-02` | PH-0 → SU-00 | valid | — | Home shows Create project (the web's menu) | mapped |
| `TR-SU-03` | SU-00 → SU-01 | valid | Create project (Home) | Setup opens and checks the connections (project.create required, D7) | mapped |
| `TR-SU-04` | SU-01 → SU-03 | valid | Next | Both connected: Next goes to Workflow | mapped |
| `TR-SU-05` | SU-01 → SU-02 | failure | — | GitHub or hosting not connected: the blocked note with Check again | mapped: Slack also checks Slack and the knowledge connection; the web checks what web setup needs (GitHub and hosting) |
| `TR-SU-06` | SU-02 → SU-01 | valid | Check again | Connections checked again | mapped |
| `TR-SU-07` | SU-03 → SU-03 | valid | Choose the workflow | The card shows the choice | mapped |
| `TR-SU-08` | SU-03 → SU-05 | valid | Next with ISO chosen | "Workflow: ISO. It has 10 approval steps."; the TOR step follows | mapped |
| `TR-SU-09` | SU-04 → SU-05 | valid | Use this text, or upload one .md/.txt file | TOR received: title, source and first lines | mapped |
| `TR-SU-10` | SU-04 → SU-06 | failure | Upload a refused file (not .md/.txt, several, over 1 MB, not UTF-8) | The reason; nothing is kept | mapped |
| `TR-SU-11` | SU-05 → SU-04 | valid | Clear and give another | Back to the empty TOR step | mapped |
| `TR-SU-12` | SU-05 → SU-07 | valid | Next | The TOR is used; the name will come from its title | mapped |
| `TR-SU-13` | SU-07 → SU-08 | valid | Approvals on a member | The member's approvals dialog with role-limited ticks | mapped |
| `TR-SU-14` | SU-08 → SU-08 | valid | Tick or untick a step | Dialog redrawn (nothing kept until Save) | mapped |
| `TR-SU-15` | SU-08 → SU-07 | valid | Save, or Add member | The member listed with "Approves n of 10 steps"; the ticks go to Create as team[].approverFor | mapped |
| `TR-SU-16` | SU-08 → SU-07 | valid | Remove, or Cancel | The member removed (not the starter), or the ticks unchanged | mapped |
| `TR-SU-17` | SU-07 → SU-09 | valid | Done | Without anyone ticked for TOR: "Someone must approve the first step (TOR)…"; otherwise the name is suggested from the TOR (a taken name gets a number) | mapped |
| `TR-SU-18` | SU-09 → SU-10 | valid | Change name | Name field | mapped |
| `TR-SU-19` | SU-10 → SU-09 | valid | Save a valid name, or Cancel | The name shown | mapped |
| `TR-SU-20` | SU-10 → SU-10 | failure | Enter an invalid name | The problem under the field; Save is off | mapped |
| `TR-SU-21` | SU-09 → SU-11 | valid | Create project | Creating; POST /web/projects with one idempotency key for the setup | mapped |
| `TR-SU-22` | SU-11 → SU-13 | valid | — | One private repository made; project.yaml, intake/tor-source.md and the register committed; the project opens at TOR | mapped |
| `TR-SU-23` | SU-11 → SU-12 | failure | — | The failure note; Create becomes Try again | mapped |
| `TR-SU-24` | SU-12 → SU-11 | valid | Try again | Same key, so the server returns the same project, never a second | mapped |
| `TR-SU-25` | SU-02 → PH-X | valid | Cancel setup (every step) | "Setup cancelled. Nothing was created."; Home | mapped |
| `TR-SU-26` | SU-09 → SU-09 | failure | Create project with a name taken meanwhile | "… was taken while you were setting up, so nothing was created. It is now …"; the server's free name is used | mapped |
| `TR-SU-27` | SU-11 → SU-13 | valid | — | — | partial (D5): The web has no list yet to continue a setup started elsewhere (GET /web/setups) |
| `TR-SU-28` | SU-03 → PH-X | valid | Cancel setup (every step) | "Setup cancelled. Nothing was created."; Home | mapped |

## Step: TOR

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-TOR-01` | TOR running | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-TOR-02` | TOR refused (no card) | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-TOR-03` | TOR card | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-TOR-04` | TOR revision requested | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-TOR-05` | TOR approved, recording | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-TOR-06` | TOR recording blocked | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-TOR-07` | TOR rejected | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-TOR-08` | TOR did not start | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → agent-run status line (run-status-line.tsx) | Try again, or a reply in the composer | "Terms of Reference stopped before doing any work: … Nothing was changed." with Try again (POST /runs/retry) | mapped: Slack recovers by a mention in the thread; the web's reply in the composer does the same (#60) |
| `ST-TOR-09` | TOR interview | Stage TOR (/projects/:id/stages/tor) → Conversation timeline → question card (question-card.tsx) | Choose an option or type the answer; Submit | Question cards, grouped; Waiting on You lists them | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-TOR-01` | SU-13 → ST-TOR-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-TOR-02` | ST-TOR-01 → ST-TOR-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-TOR-03` | ST-TOR-02 → ST-TOR-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-TOR-04` | ST-TOR-01 → ST-TOR-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-TOR-05` | ST-TOR-03 → ST-TOR-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-TOR-06` | ST-TOR-04 → ST-TOR-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-TOR-07` | ST-TOR-03 → ST-TOR-05 | valid | Approve | Card Approved | mapped |
| `TR-TOR-08` | ST-TOR-05 → ST-TOR-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-TOR-09` | ST-TOR-03 → ST-TOR-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-TOR-10` | SU-13 → ST-TOR-08 | failure | run.updated event (state failed, reason workflow_unknown) | "Terms of Reference stopped before doing any work: … Nothing was changed." with Try again | mapped |
| `TR-TOR-11` | ST-TOR-08 → ST-TOR-01 | valid | Try again, or a reply in the composer | "Terms of Reference started."; the run starts | mapped |
| `TR-TOR-12` | ST-TOR-01 → ST-TOR-09 | valid | question.updated event | Question card appears | mapped |
| `TR-TOR-13` | ST-TOR-09 → ST-TOR-01 | valid | Choose an option or type the answer; Submit | Card shows the answer; the run continues | mapped |

## Step: Project plan

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-PLN-01` | Project plan running | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-PLN-02` | Project plan refused (no card) | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-PLN-03` | Project plan card | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-PLN-04` | Project plan revision requested | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-PLN-05` | Project plan approved, recording | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-PLN-06` | Project plan recording blocked | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-PLN-07` | Asking for final figures | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → question card (question-card.tsx) | The assigned approver answers | Question card assigned to one person | mapped: See TR-X-20 for answers from someone else |
| `ST-PLN-08` | Plan draft rejected | Stage Project plan (/projects/:id/stages/plan) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Reject draft (reason required) | Card Draft rejected; "The AI will draft the plan again." and a new round | mapped: Slack posts nothing here and doesn't restart the planner (suspected gap on the Slack side); the web does what the decision intends |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-PLN-01` | ST-TOR-05 → ST-PLN-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-PLN-02` | ST-PLN-01 → ST-PLN-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-PLN-03` | ST-PLN-02 → ST-PLN-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-PLN-04` | ST-PLN-01 → ST-PLN-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-PLN-05` | ST-PLN-03 → ST-PLN-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-PLN-06` | ST-PLN-04 → ST-PLN-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-PLN-07` | ST-PLN-03 → ST-PLN-05 | valid | Approve | Card Approved | mapped |
| `TR-PLN-08` | ST-PLN-05 → ST-PLN-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-PLN-10` | ST-PLN-01 → ST-PLN-07 | valid | question.updated event | Question card assigned to the pinned approver | mapped |
| `TR-PLN-11` | ST-PLN-07 → ST-PLN-01 | valid | The assigned approver submits | Card shows the answer; the run continues | mapped |
| `TR-PLN-09` | ST-PLN-03 → ST-PLN-08 | valid | Reject draft (reason required) | Card Draft rejected; a new draft round follows | mapped: Slack doesn't restart the planner (suspected gap); the web does |

## Step: Requirements (SRS)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-SRS-01` | Requirements (SRS) running | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-SRS-02` | Requirements (SRS) refused (no card) | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-SRS-03` | Requirements (SRS) card | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-SRS-04` | Requirements (SRS) revision requested | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-SRS-05` | Requirements (SRS) approved, recording | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-SRS-06` | Requirements (SRS) recording blocked | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-SRS-07` | Requirements (SRS) rejected | Stage Requirements (SRS) (/projects/:id/stages/srs) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-SRS-01` | ST-PLN-05 → ST-SRS-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-SRS-02` | ST-SRS-01 → ST-SRS-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-SRS-03` | ST-SRS-02 → ST-SRS-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-SRS-04` | ST-SRS-01 → ST-SRS-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-SRS-05` | ST-SRS-03 → ST-SRS-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-SRS-06` | ST-SRS-04 → ST-SRS-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-SRS-07` | ST-SRS-03 → ST-SRS-05 | valid | Approve | Card Approved | mapped |
| `TR-SRS-08` | ST-SRS-05 → ST-SRS-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-SRS-09` | ST-SRS-03 → ST-SRS-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |

## Step: Architecture

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-ARC-01` | Architecture running | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-ARC-02` | Architecture refused (no card) | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-ARC-03` | Architecture card | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-ARC-04` | Architecture revision requested | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-ARC-05` | Architecture approved, recording | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-ARC-06` | Architecture recording blocked | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-ARC-07` | Architecture rejected | Stage Architecture (/projects/:id/stages/arc) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-ARC-01` | ST-SRS-05 → ST-ARC-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-ARC-02` | ST-ARC-01 → ST-ARC-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-ARC-03` | ST-ARC-02 → ST-ARC-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-ARC-04` | ST-ARC-01 → ST-ARC-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-ARC-05` | ST-ARC-03 → ST-ARC-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-ARC-06` | ST-ARC-04 → ST-ARC-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-ARC-07` | ST-ARC-03 → ST-ARC-05 | valid | Approve | Card Approved | mapped |
| `TR-ARC-08` | ST-ARC-05 → ST-ARC-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-ARC-09` | ST-ARC-03 → ST-ARC-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |

## Step: Feature-issue plan

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-ISS-01` | Feature-issue plan running | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-ISS-02` | Feature-issue plan refused (no card) | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-ISS-03` | Feature-issue plan card | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-ISS-04` | Feature-issue plan revision requested | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-ISS-05` | Feature-issue plan approved, recording | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-ISS-06` | Feature-issue plan recording blocked | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-ISS-07` | Feature-issue plan rejected | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-ISS-08` | Build set-up after approval | Stage Feature-issue plan (/projects/:id/stages/iss) → Conversation timeline → status message (message-item.tsx) | — | Status lines after Approve: "GitHub issues created in <repo>: ISS-001 to ISS-006", "Hosting for `<id>`: UAT: Vercel preview deployments; release: Vercel production.", "Storage: Neon Postgres.", "A Neon database was created in <region>, with a production branch for production and a preview branch for the previews." | mapped: The mock doesn't simulate the failure line ("The build's GitHub issues were not created: …"); a real failure arrives as a status message |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-ISS-01` | ST-ARC-05 → ST-ISS-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-ISS-02` | ST-ISS-01 → ST-ISS-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-ISS-03` | ST-ISS-02 → ST-ISS-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-ISS-04` | ST-ISS-01 → ST-ISS-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-ISS-05` | ST-ISS-03 → ST-ISS-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-ISS-06` | ST-ISS-04 → ST-ISS-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-ISS-07` | ST-ISS-03 → ST-ISS-05 | valid | Approve | Card Approved | mapped |
| `TR-ISS-08` | ST-ISS-05 → ST-ISS-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-ISS-09` | ST-ISS-03 → ST-ISS-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-ISS-10` | ST-ISS-05 → ST-ISS-08 | valid | Approve on the Feature-issue plan card | Status lines: GitHub issues created, hosting, storage and the Neon database; then Build starts | mapped |

## Step: Build

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-BLD-01` | Build running | Stage Build (/projects/:id/stages/bld) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-BLD-02` | Build refused (no card) | Stage Build (/projects/:id/stages/bld) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-BLD-03` | Build card | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-BLD-04` | Build revision requested | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-BLD-05` | Build approved, recording | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-BLD-06` | Build recording blocked | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-BLD-07` | Build rejected | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-BLD-08` | Fallback review | Stage Build (/projects/:id/stages/bld) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Decide on the card | "No independent review ran on this build: the checks below are the agent's own." on the card (Review.independentReview = false) | mapped: #60 |
| `ST-BLD-09` | Defect-fix build | Stage Build (/projects/:id/stages/bld) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | "Defect-fix build (round 2)" on the run status line; tracker "Build · round 2" | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-BLD-01` | ST-ISS-08 → ST-BLD-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-BLD-02` | ST-BLD-01 → ST-BLD-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-BLD-03` | ST-BLD-02 → ST-BLD-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-BLD-04` | ST-BLD-01 → ST-BLD-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-BLD-05` | ST-BLD-03 → ST-BLD-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-BLD-06` | ST-BLD-04 → ST-BLD-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-BLD-07` | ST-BLD-03 → ST-BLD-05 | valid | Approve | Card Approved | mapped |
| `TR-BLD-08` | ST-BLD-05 → ST-BLD-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-BLD-09` | ST-BLD-03 → ST-BLD-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-BLD-10` | ST-BLD-03 → ST-BLD-08 | valid | review.updated event | Card shows "No independent review ran on this build: the checks below are the agent's own." | mapped |
| `TR-BLD-11` | ST-BLD-09 → ST-BLD-03 | valid | review.updated event | Build card, round 2, with the fix listed under changes since the last round | mapped |

## Step: Testing

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-TST-01` | Testing running | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-TST-02` | Testing refused (no card) | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-TST-03` | Testing card | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-TST-04` | Testing revision requested | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-TST-05` | Testing approved, recording | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-TST-06` | Testing recording blocked | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-TST-07` | Testing rejected | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-TST-08` | Waiting for browser verification | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | "Testing running · stage 3 of 4: Waiting for browser verification, minute N of up to 30" on the run status line (progress.label) | mapped: Org Brain sends the wait in progress.label (#60) |
| `ST-TST-09` | Approved with code defects | Stage Testing (/projects/:id/stages/tst) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Approved with open defects; a fix build runs next." on the card; Testing shows needs review on the tracker | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-TST-01` | ST-BLD-05 → ST-TST-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-TST-02` | ST-TST-01 → ST-TST-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-TST-03` | ST-TST-02 → ST-TST-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-TST-04` | ST-TST-01 → ST-TST-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-TST-05` | ST-TST-03 → ST-TST-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-TST-06` | ST-TST-04 → ST-TST-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-TST-07` | ST-TST-03 → ST-TST-05 | valid | Approve | Card Approved | mapped |
| `TR-TST-08` | ST-TST-05 → ST-TST-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-TST-09` | ST-TST-03 → ST-TST-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-TST-10` | ST-TST-01 → ST-TST-08 | valid | run.updated event | Run status line "… Waiting for browser verification, minute N of up to 30" (progress.label) | mapped |
| `TR-TST-11` | ST-TST-08 → ST-TST-03 | valid | review.updated event | Testing card appears with the verification result; a check still running shows "Checks running (x of y)" | mapped |
| `TR-TST-12` | ST-TST-03 → ST-TST-09 | valid | Approve with open defects | "Approved with open defects; a fix build runs next." | mapped |
| `TR-TST-13` | ST-TST-09 → ST-BLD-09 | valid | stage.updated event | Build active again ("Build · round 2"), Testing needs review | mapped |

## Step: User acceptance (UAT)

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-UAT-01` | User acceptance (UAT) running | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-UAT-02` | User acceptance (UAT) refused (no card) | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-UAT-03` | User acceptance (UAT) card | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-UAT-04` | User acceptance (UAT) revision requested | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-UAT-05` | User acceptance (UAT) approved, recording | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-UAT-06` | User acceptance (UAT) recording blocked | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-UAT-07` | User acceptance (UAT) rejected | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-UAT-08` | Asking for the walkthrough link and sign-in | Stage User acceptance (UAT) (/projects/:id/stages/uat) → Conversation timeline → question card (question-card.tsx) | Type the walkthrough link and how to sign in (the method, and where the team keeps the account) | Question card (free text) "Walkthrough link and how to sign in", which says "Don't type a password, token or any other secret." (as in Slack since org-brain #424) | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-UAT-01` | ST-TST-05 → ST-UAT-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-UAT-02` | ST-UAT-01 → ST-UAT-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-UAT-03` | ST-UAT-02 → ST-UAT-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-UAT-04` | ST-UAT-01 → ST-UAT-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-UAT-05` | ST-UAT-03 → ST-UAT-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-UAT-06` | ST-UAT-04 → ST-UAT-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-UAT-07` | ST-UAT-03 → ST-UAT-05 | valid | Approve | Card Approved | mapped |
| `TR-UAT-08` | ST-UAT-05 → ST-UAT-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-UAT-09` | ST-UAT-03 → ST-UAT-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-UAT-10` | ST-UAT-01 → ST-UAT-08 | valid | question.updated event | Question card asking for the walkthrough link and sign-in | mapped |
| `TR-UAT-11` | ST-UAT-08 → ST-UAT-01 | valid | Submit the answer | Card shows the answer; the run continues | mapped |

## Step: Release

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-REL-01` | Release running | Stage Release (/projects/:id/stages/rel) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-REL-02` | Release refused (no card) | Stage Release (/projects/:id/stages/rel) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-REL-03` | Release card | Stage Release (/projects/:id/stages/rel) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-REL-04` | Release revision requested | Stage Release (/projects/:id/stages/rel) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-REL-05` | Release approved, recording | Stage Release (/projects/:id/stages/rel) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-REL-06` | Release recording blocked | Stage Release (/projects/:id/stages/rel) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-REL-07` | Release rejected | Stage Release (/projects/:id/stages/rel) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-REL-08` | Production deployment | Stage Release (/projects/:id/stages/rel) → Conversation timeline → status message (message-item.tsx) | — | Status line after Approve: "Production deployment started for <id>: https://iso-<id>.vercel.app goes live when the build finishes."; the Closure card and the completed project show the production link | mapped: The mock simulates the started deployment only; the no-project, not-connected and failed lines arrive as status messages |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-REL-01` | ST-UAT-05 → ST-REL-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-REL-02` | ST-REL-01 → ST-REL-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-REL-03` | ST-REL-02 → ST-REL-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-REL-04` | ST-REL-01 → ST-REL-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-REL-05` | ST-REL-03 → ST-REL-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-REL-06` | ST-REL-04 → ST-REL-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-REL-07` | ST-REL-03 → ST-REL-05 | valid | Approve | Card Approved | mapped |
| `TR-REL-08` | ST-REL-05 → ST-REL-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-REL-09` | ST-REL-03 → ST-REL-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-REL-10` | ST-REL-05 → ST-REL-08 | valid | Approve on the Release card | "Production deployment started for <id>: <url> goes live when the build finishes."; then Closure starts | mapped |

## Step: Closure

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `ST-CLS-01` | Closure running | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → agent-run status line (run-status-line.tsx) | — | Stage active; the agent-run status line ("<Step> running · stage k of n: …", bar and elapsed time) and the streaming reply | mapped |
| `ST-CLS-02` | Closure refused (no card) | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → status message (message-item.tsx) and Conversation composer (reply-composer.tsx) | Reply in the composer with what is missing | The agent's reply explaining why no card was opened; the composer is on | mapped |
| `ST-CLS-03` | Closure card | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2) | mapped |
| `ST-CLS-04` | Closure revision requested | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1) | mapped |
| `ST-CLS-05` | Closure approved, recording | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Approved with "Recording the approval… <next> starts when it is recorded."; the step stays active | mapped |
| `ST-CLS-06` | Closure recording blocked | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | "Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here." on the approved card, and a status line | mapped |
| `ST-CLS-07` | Closure rejected | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Card Rejected; "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged."; the project stops | mapped |
| `ST-CLS-08` | Asking for the production link | Stage Closure (/projects/:id/stages/cls) → Conversation timeline → question card (question-card.tsx) | Type the production link; Submit | Question card asking for the production link | mapped: The mock records the link at Release, so its closure agent doesn't ask; a real question shows on the shared question card |
| `PH-5` | Complete | Project page (completed) | — | After Closure is approved: "Closing the project", then "Project closed" with the closure summary, "Closure approved · every step of this project is approved.", status Complete and the banner "Nothing is waiting for anyone. The project is complete." | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-CLS-01` | ST-REL-05 → ST-CLS-01 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |
| `TR-CLS-02` | ST-CLS-01 → ST-CLS-02 | failure | message.created event | The agent's reply; no status line; the composer is on | mapped |
| `TR-CLS-03` | ST-CLS-02 → ST-CLS-01 | valid | Reply to the agent, with files | A new run starts; the agent answers | mapped |
| `TR-CLS-04` | ST-CLS-01 → ST-CLS-03 | valid | review.updated event | Review card appears; Waiting on You lists it for reviewers | mapped |
| `TR-CLS-05` | ST-CLS-03 → ST-CLS-04 | valid | Request revision with a reason | Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01) | mapped |
| `TR-CLS-06` | ST-CLS-04 → ST-CLS-03 | valid | review.updated event | A new round card, with changes since the last round highlighted | mapped |
| `TR-CLS-07` | ST-CLS-03 → ST-CLS-05 | valid | Approve | Card Approved | mapped |
| `TR-CLS-08` | ST-CLS-05 → ST-CLS-06 | failure | stage.updated event | "Recording blocked: <reason>" on the card; nothing starts | mapped |
| `TR-CLS-09` | ST-CLS-03 → ST-CLS-07 | valid | Reject with a reason, after confirming | Project stops; nothing merged | mapped |
| `TR-CLS-10` | ST-CLS-01 → ST-CLS-08 | valid | question.updated event | Question card asking for the production link | mapped: The mock records the link at Release and doesn't ask |
| `TR-CLS-11` | ST-CLS-08 → ST-CLS-01 | valid | Submit the answer | Card shows the answer; the run continues | mapped |
| `TR-CLS-12` | ST-CLS-05 → PH-5 | valid | stage.updated event | Once the approval is recorded, the stage becomes active and its run starts | mapped |

## Shared: an approval card

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `GT-01` | Card: checks running | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Approve disabled with "Checks running (x of y)"; a spinner per running check | mapped |
| `GT-02` | Card: ready | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject buttons | Card with enabled Approve (three decisions since D1, #19) | mapped |
| `GT-03` | Card: checks failed | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Approve hidden; "A check failed: <name>. The card goes back to the AI to fix it." | mapped |
| `GT-04` | Card: writing a reason | Reason dialog (review-card.tsx DecisionDialog) | Request revision or Reject dialog with a required reason; Cancel | Inline error "A reason is required." when the reason is empty | mapped |
| `GT-05` | Card: approvals partial | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Approve, Request revision, Reject | "Approvals: n of m · all must approve" when the step's rule is All and it has two or more approvers; each approver's line shows Approved or Pending. Only current approvers count (CD-045) | mapped |
| `GT-06` | Card: approved | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Status badge Approved; reviewer list shows who approved; buttons removed | mapped |
| `GT-07` | Card: revision requested | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Status badge Revision requested with the reason; a new round follows | mapped |
| `GT-08` | Card: rejected | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | Status badge Rejected with the reason and "The pull request was closed; nothing was merged."; no buttons | mapped |
| `GT-09` | Card: replaced (stale) | Conversation timeline → review card (src/components/conversation/review-card.tsx) | — | New card below with "This card replaces an earlier one: people added commits after it."; the old card shows Superseded and "Replaced by a newer card." with "Go to the newest card" | mapped |
| `GT-10` | Card no longer open | Toast (sonner) | Any decision on a closed card | "This card is no longer open. Use the newest card." with "Go to the newest card" (scrolls to it and highlights it); nothing recorded | mapped |
| `ST-REV-01` | Revision not delivered | Conversation timeline → review card (src/components/conversation/review-card.tsx) | Reply in the composer | Card Revision requested with "The revision request was recorded, but it did not reach the agent. Reply below to send it again."; a status line says the same; the composer hint says a reply sends it again | mapped: A card state, not a step (#60) |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-GT-01` | GT-01 → GT-02 | valid | review.updated event | Checks pass; Approve becomes enabled | mapped |
| `TR-GT-02` | GT-01 → GT-03 | failure | review.updated event | Approve hidden with "A check failed: <name>"; the card goes back to the AI automatically, at most twice | mapped |
| `TR-GT-03` | GT-02 → GT-04 | valid | Click Request revision or Reject | Reason dialog opens (Reject: the confirmation dialog) | mapped |
| `TR-GT-04` | GT-04 → GT-02 | valid | Cancel | Dialog closes; buttons unchanged | mapped |
| `TR-GT-05` | GT-02 → GT-06 | valid | Click Approve | Card shows Approved; the next stage starts and the stage tracker moves | mapped |
| `TR-GT-06` | GT-02 → GT-05 | valid | Click Approve (policy all, not last) | Your decision shown; others pending | mapped |
| `TR-GT-07` | GT-04 → GT-07 | valid | Submit the reason (Request revision) | Card Revision requested with the reason; a new round follows | mapped |
| `TR-GT-08` | GT-04 → GT-08 | valid | Submit the reason (Reject and stop project) | Card and project Rejected; nothing merged | mapped |
| `TR-GT-09` | GT-02 → GT-09 | valid | Click on a card whose pull request moved | Refused (card_replaced): "This card is no longer open. Use the newest card." with "Go to the newest card"; the new card replaces it; nothing decided | mapped |

## Shared: an agent run

| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |
|---|---|---|---|---|---|
| `AR-01` | Agent starting | Conversation timeline → agent-run status line (run-status-line.tsx) | — | "<Step> started." | mapped |
| `AR-02` | Agent running | Conversation timeline → agent-run status line (run-status-line.tsx) | — | "<Step> running · stage k of n: …" with a progress bar and the elapsed time | mapped |
| `AR-03` | Agent asked a question | Conversation timeline → question card (question-card.tsx) | Choose an option or type the answer, then Submit | Card shows Answered; Waiting on You lists it until answered | mapped |
| `AR-04` | Agent may have stopped | Conversation timeline → agent-run status line (run-status-line.tsx) | Check now, or a reply in the composer | "<Step> may have stopped: no activity for 10 minutes." with the last activity and Check now; a reply continues the run | mapped |
| `AR-05` | Agent failed | Conversation timeline → agent-run status line (run-status-line.tsx) | Try again, or a reply in the composer | "<Step> stopped with an error: <error>." with Try again; the project status is unchanged; a reply starts a new run | mapped |
| `AR-06` | Agent replied, no card | Conversation composer (reply-composer.tsx) | Reply in the composer with an instruction (or "continue"), with files | The agent's reply in the timeline, no status line; the composer reads "The agent replied without a card. Send an instruction, or "continue", to go on." | mapped |
| `AR-07` | Agent posted its card | Conversation timeline → review card (src/components/conversation/review-card.tsx) | The card's buttons | Review card appears; Waiting on You lists it for its reviewers | mapped |
| `AR-08` | Agent stopped: project or workflow unknown | Conversation timeline → agent-run status line (run-status-line.tsx) | Try again, or a reply in the composer | "<Step> stopped before doing any work: … Nothing was changed." with Try again; a reply starts a new run | mapped |

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-AR-01` | AR-01 → AR-02 | valid | run.updated event | The line changes from started to running in place | mapped |
| `TR-AR-02` | AR-02 → AR-03 | valid | question.updated event | Question card appears; Waiting on You count rises | mapped |
| `TR-AR-03` | AR-03 → AR-02 | valid | Choose an option, Submit | Card shows the answer; the run continues | mapped |
| `TR-AR-04` | AR-03 → AR-02 | valid | Type in the card's answer field (free text or note), Submit | Card shows the answer | mapped: The web takes typed answers in the card. A reply in the composer while a question waits reaches the agent too; it answers and asks for the card's answer |
| `TR-AR-05` | AR-02 → AR-04 | failure | run.updated event | "<Step> may have stopped: no activity for 10 minutes." with Check now | mapped |
| `TR-AR-06` | AR-04 → AR-02 | valid | Check now (run.continue) | Toast with what the check found; the line is back to running | mapped |
| `TR-AR-07` | AR-02 → AR-05 | failure | run.updated event | "<Step> stopped with an error: <error>." with Try again | mapped |
| `TR-AR-08` | AR-05 → AR-02 | valid | Try again (run.continue) | "<name> pressed Try again. The agent continues." in the conversation; a new run: "<Step> started.", then running | mapped |
| `TR-AR-09` | AR-02 → AR-06 | valid | message.created event | The agent's reply in the timeline | mapped |
| `TR-AR-10` | AR-02 → AR-07 | valid | review.updated event | Review card appears | mapped |
| `TR-AR-11` | AR-06 → AR-02 | valid | Send an instruction (Enter or Send), with files | The reply with its file chips in the timeline; a new run starts and the agent answers | mapped |
| `TR-AR-12` | AR-02 → AR-08 | failure | run.updated event | "<Step> stopped before doing any work: …" with Try again | mapped |
| `TR-AR-13` | AR-08 → AR-02 | valid | Try again (run.continue) | "<name> pressed Try again. The agent continues."; a new run starts and continues | mapped |

## Help and typed messages

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-HP-01` | PH-0 → PH-0 | valid | Open the app | Projects, your role in each and what waits for you | mapped: No /help on the web (D10): the facts are on the screens |
| `TR-HP-02` | SU-03 → SU-03 | valid | — | The step is shown in the wizard; only the person who started it continues it | mapped: No /help on the web (D10). The wizard stores nothing before Create, so nobody else can continue it (D5) |
| `TR-HP-03` | GT-02 → GT-02 | valid | — | "You can approve this step." or "You cannot approve this step. Who can: <names>." on the card; the stage tracker shows the step | mapped: No /help on the web (D10) |
| `TR-HP-04` | AR-02 → AR-02 | valid | — | The stage tracker shows the step; the agent-run status line under the conversation; question cards say "You can answer this question." or "You cannot answer this question. Who can: <names>." | mapped: No /help on the web (D10) |
| `TR-HP-05` | PH-5 → PH-5 | valid | — | Banner: "Nothing is waiting for anyone. The project is complete." | mapped: No /help on the web (D10) |
| `TR-HP-06` | PH-0 → PH-0 | valid | — | Home explains how to start a project; nothing is created | mapped: No top-level mention on the web |
| `TR-TM-01` | AR-02 → AR-02 | valid | Type a message, Enter | While the agent works: sent to the running agent ("The agent is working. A message you send now goes to it while it works."); while it waits, replied or stopped: sent to the agent; while a card waits: composer off with the reason | mapped: Logging in the decision log is server-side (#60) |

## Refused actions

| Transition | From → to | Kind | Web trigger | Outcome shown | Status |
|---|---|---|---|---|---|
| `TR-X-01` | SU-03 → SU-03 | prohibited | — | Without project.create: Home shows "Your role can't start projects. Project managers can by default; ask an organization admin if you need to." instead of the button; the sidebar hides its + button; /projects/new shows "You can't start a project" with Back to projects; the server refuses create with permission | mapped |
| `TR-X-02` | SU-00 → SU-00 | prohibited | — | — | server-only: No shared menu cards on the web: each person has their own screen |
| `TR-X-03` | SU-11 → SU-11 | prohibited | Second click on Create | Create disabled while creating; the server refuses a duplicate | mapped: Server-side idempotency still needed |
| `TR-X-04` | SU-07 → SU-07 | prohibited | Done / Save approvals | "Someone must approve the first step (TOR)…" in setup; in Settings "Nobody approves {steps}…" and Save off; the server refuses (no_first_step_approver / no_approver) | mapped |
| `TR-X-05` | SU-08 → SU-08 | prohibited | — | Locked tick with "PM only" (Closure) or "Not for developers" (SRS); the server refuses (approver_not_allowed) | mapped |
| `TR-X-06` | GT-02 → GT-02 | prohibited | — | Approve disabled while checks run and hidden when one failed; the server refuses (not_ready) | mapped |
| `TR-X-07` | GT-02 → GT-02 | prohibited | — | Decision buttons not shown (canDecide false); the server refuses | mapped |
| `TR-X-08` | GT-02 → GT-02 | prohibited | Double-click a decision | Buttons disabled while sending; both presses send the same idempotency key, so the decision is recorded once | mapped |
| `TR-X-14` | ST-CLS-03 → ST-CLS-03 | prohibited | — | Decision buttons not shown for non-PMs (canDecide false) | mapped |
| `TR-X-16` | GT-06 → GT-10 | prohibited | Decision on a decided or replaced card | Refused (card_closed / card_replaced): "This card is no longer open. Use the newest card." with "Go to the newest card"; nothing recorded | mapped |
| `TR-X-17` | GT-02 → GT-10 | prohibited | Decision on a card with no Org Brain record | Refused (card_closed): "This card is no longer open. Use the newest card."; nothing recorded | mapped: Cards from before 9 Dec exist only in Slack; the web shows the same refusal if one is reached |
| `TR-X-18` | GT-02 → GT-02 | prohibited | — | Composer off while a card waits: "This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card." The server's backstop is conflict reply_blocked_by_card (409 card_waiting) | mapped |
| `TR-X-19` | ST-TOR-03 → ST-TOR-03 | prohibited | Approve | Approve disabled with "Open items due by this step: n" and the items listed; the server refuses (not_ready) | mapped |
| `TR-X-20` | ST-PLN-07 → ST-PLN-07 | prohibited | — | Only the assigned person can answer (Question.assigneeIds); others can't submit | partial: Slack takes another person's answer as input instead of refusing it. The assignee is the project's Project plan approver (agreed in #15) |
