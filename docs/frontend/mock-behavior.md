# Mock Backend Behaviour

The mock (`src/services/mock/*`) is a stateful, browser-side implementation of every service contract, used for development and demos. Each operation performs the state transition a real backend would perform and emits events on the same subscription channels the UI uses. Anything that would touch external systems is simulated and says so in user-facing text. UI components never import mock code.

## Files

| File | Role |
|---|---|
| `index.ts` | `initMockBackend()`: registers the seed, creates services, loads the DB, starts the engine, installs dev helpers |
| `db.ts` | Single JSON document persisted in `localStorage["wewebplus.mock.v1"]` (schema `version: 9`: the ten ISO step keys, the Closure card kind and the card facts (#27), agent runs (`runs`, D3), and replies with files (`Message.files`, the `run.reply` capability, D4); a stored DB with another version is replaced by a fresh seed); throttled save (250 ms, flushed on `beforeunload`); cross-tab sync via the `storage` event (`db.reloaded`); in-process event emitter |
| `seed.ts` | Organization, users, roles, role→capability table, GitHub fixtures, the single sample project at Stage 1 (TOR) |
| `adapters.ts` | Service implementations (validation, permissions, capabilities, attention items, `STAGE_TABS`) |
| `engine.ts`, `engine-types.ts` | Simulation engine: persisted step queue, waits, streaming, handlers |
| `scenario/script.ts` | Per-stage scripts, question specs, review specs (with the Feature-issue plan, Release and Closure facts), after-approval steps (`APPROVAL_STEPS`) |
| `scenario/documents.ts` | Representative folder structure and work-product contents |
| `scenario/code.ts` | Generated application files and the Release configuration (CI workflow, `vercel.json`, `.env.example`) |
| `design-model.ts` | Simulated website model (follows the Software Design) that the Build stage publishes and `public/preview/runtime.html` renders |

## Seed

- Organization **Siam Digital Studio**; signed-in user **Nida Srisuk** (`u_nida`). Other users: Arthit Wongsa, Ploy Chaiyaporn, Krit Thanakul, Mali Suwan.
- Roles and the mock's **backend-side** capability table (never consulted by the UI):

| Role | Capabilities |
|---|---|
| Project Lead (`role_lead`) | all nine |
| Reviewer (`role_reviewer`) | view, question.answer, stage.review, settings.view, run.continue, run.reply |
| Contributor (`role_contributor`) | view, question.answer, document.edit, inputs.manage, settings.view, run.continue, run.reply |
| Observer (`role_observer`) | view, settings.view |

- One project, **Riverside Museum Website & CMS** (`prj_riverside`), members Nida (Lead), Arthit (Reviewer), Ploy (Contributor); approval policy `all`; repositories `riverside-museum/riverside-museum-web` and `…-iso-29110-deliverables`; its TOR, `intake/tor-source.md` (read-only, ISO-4). It starts at Stage 1 (TOR) with status `running`.
- Question assignees = members whose role has `question.answer` (all three); eligible reviewers = members with `stage.review` (Nida and Arthit). Closure is PM only, as in Slack: its eligible reviewers are only the members with the Project Lead role (`ReviewSpec.approverRole`; Nida), so Arthit sees "You cannot approve this step. Who can: Nida Srisuk."

## Simulation engine

- One `setInterval` (60 ms) per browser tab; only the **leader tab** runs it (see multi-tab caveat). Each tick: advance input ingestion, then for each project: apply due simulated co-member decisions and answers → stream the current message → check the current wait → execute the next step when `nextAt` has passed → derive project status.
- **Persisted, resumable queue.** Per project `EngineState { stage, queue: Step[], wait, nextAt, stream, halted, vars, … }` is JSON and saved with the DB. A refresh resumes exactly where it stopped. Nothing runs while all tabs are closed; on reopen, past-due timers fire immediately.
- **Steps**: `say` (streamed text or instant status), `pause`, `docs` (create/lock documents, "Drafting …", then 1.4 s later `docs.finish` → unlocked, Ready, "Work products ready" with references), `ask` (create a question batch and wait), `review` (create a review and wait), `complete_stage`, `call` (named handler that may enqueue more steps).
- **Streaming**: at least 16 characters per tick (extended to the next space), time-based so a throttled background tab catches up (target ≈ 16 chars per 60 ms since the stream started); `message.delta` per chunk, `message.updated` when complete; steps are spaced by 380 ms.
- **Waits**:
  - `questions`: resumes when all questions are `answered`/`locked`, all their attachments are Ready, and a **3.5 s grace period** has elapsed; then all are set `locked` and the `then` handler runs.
  - `review`: while the card's checks run, finishes them one by one (all within **1.8 s**); then resumes when the review is no longer pending → approved (the step's after-approval steps, if any, then `complete_stage`; `closure.finalize` for the Closure card), revision requested (correction protocol, or the automatic fix after a failed check), draft rejected (a new draft round) or rejected (the adapter already stopped the project).
- **Status derivation**: `in_review` while waiting on a review, `waiting_for_human` while waiting on questions, otherwise `running` (`finalizing`/terminal statuses are set explicitly).
- **Simulated co-members.** Other members act only once they are the blocker, after a random **1–3 s**:
  - *Reviews*: after the signed-in user approves, every remaining eligible reviewer (e.g. Arthit) approves. Decisions carry `simulated: true` and the review card labels them "simulated reviewer".
  - *Questions*: a question with `assignRole` goes only to members with that role (Stage 1 "Content sign-off owner" → the contributor, Ploy; falls back to everyone if no member has the role). The card shows "Waiting for … to answer"; once the signed-in user's own questions in the batch are answered, the member answers (`answer.simulated: true`, tagged "Simulated").
- **Agent runs (D3).** Each step's work is an `AgentRun` (`db.runs`, named by `EngineState.runId`). A run starts when the step starts, and again when the agent goes back to work after a card decision; it shows `starting` for 1.2 s before the agent's first step. Its status follows the engine: `waiting_for_answer` while questions wait, `finished` while a card waits or when the step is done, otherwise `running`. "Stage k of 4" moves on with the agent's steps: 1 *Reading the inputs and earlier steps*, 2 *Drafting the documents* (documents started), 3 *Checking the work* (documents ready), 4 *Preparing the card for review* (the card is next). Every step counts as activity (`lastActivityAt`). Each change emits `run.updated`. The mock never stalls or fails a run by itself; the helpers below force it, and the project then waits (no steps, no simulated co-members) until Check now or Try again:
  - *may have stopped*: `lastActivityAt` is set 10 minutes back. **Check now** starts it again ("The agent had stopped. It was started again and continues where it stopped.") or, after `stallRun(id, true)`, finds it only quiet ("The agent is still running. It was only quiet for a while; nothing was lost."); either way the run goes back to running. On a run in any other state, Check now only reports it.
  - *failed* (error "the agent's session ended unexpectedly (simulated)" unless given) and *stopped before starting*: **Try again** logs "<name> pressed Try again. The agent continues.", starts a new run (shown as `starting` for 2.5 s) and the agent continues from where it stopped.
  - Check now and Try again need `run.continue` and the step's current run (`conflict` `run_changed` otherwise); Try again also needs a failed or stopped-before-starting run.
- **Replies (D4).** `ReplyService.send` needs `run.reply`, text, and files that pass the rule (`.md .txt .csv .json`, 1 MB each, 5 per reply; `validation` with `reason` and `details.files` otherwise). While a card is `pending` on the current step it is refused with `conflict` `reply_blocked_by_card`. Otherwise the reply is posted as the member's `text` message with `files` (`path: intake/replies/<UTC stamp>-<name>`, as Org Brain stores them; no download link), and passed to the agent, which answers with a canned message that lists each file and its line count ("Thanks. I read your reply and the 2 attached files: …. I'll use them in this step's work."):
  - while questions wait: the agent answers at once and adds "I still need your answer to the question above to continue."; the run stays `waiting_for_answer`;
  - after a reply without a card (no queue, no wait): a new run starts (`starting`, then `running`), the agent answers, and the run is `finished` again;
  - on a run that may have stopped: "<name> replied. The agent continues." is logged and the run goes back to `running`; on a failed or stopped-before-starting run the same line is logged and a new run starts (as Try again).
  The mock accepts a reply while the agent runs (the answer comes next in its queue), as Slack does; the composer doesn't offer it then. In a production build, reach the "replied without a card" state by emptying `engine.<projectId>.queue` and clearing `wait` in the stored DB.
- **Other timings**: input ingestion 1.6 s; document save re-processing 0.9 s; closing the project (publish, then verify) 2.5 s each.

## Simulated integrations

### GitHub (organization-level)

- *Connect GitHub* opens a dialog stating that authorization is simulated; *Authorize (simulated)* sets the connection to `riverside-museum` (persisted). No GitHub account is contacted.
- Repository fixtures (owner `riverside-museum`):

| Repository | Private | Empty | Result |
|---|---|---|---|
| `customer-portal` | yes | yes | Passes as application repo |
| `customer-portal-iso-29110-deliverables` | yes | yes | Passes as ISO repo only with application `customer-portal` |
| `marketing-site` | **no** | **no** | Fails *Private* and *Empty* |
| `legacy-intranet` | yes | **no** | Fails *Empty* |
| `riverside-museum-web` | yes | yes | Passes (used by the sample project, but the mock does not mark it as taken) |
| `riverside-museum-web-iso-29110-deliverables` | yes | yes | Passes with application `riverside-museum-web` |

  Any ISO repo whose name is not exactly `<application>-iso-29110-deliverables` fails *Naming*. The application picker lists repos not ending in that suffix; the ISO picker lists only those that do. Created repositories (`createRepository`) are private and empty; names must match `^[A-Za-z0-9._-]{1,100}$` and be unique.

### GitHub issues, hosting and the database (Feature-issue plan)

- On Feature-issue plan approval: status lines "GitHub issues created in <application repo>: ISS-001 to ISS-006 (6).", "Hosting for `<app>`: UAT: Vercel preview deployments; release: Vercel production.", "Storage: Neon Postgres.", "A Neon database was created in Singapore (aws-ap-southeast-1), with a production branch for production and a preview branch for the previews." and **"Mock mode: no GitHub issues, Vercel project or database were actually created."** Then Build starts.

### Production deployment (Release)

- On Release approval: "Production deployment started for `<app>`: https://iso-<app>.vercel.app goes live when the build finishes." (the address is recorded on the closure record as `productionUrl`), then **"Mock mode: nothing was actually deployed."** Then Closure starts.

### Closing the project (Closure)

- On Closure approval (PM only): status `finalizing`, *Closing the project* card, a random 40-hex commit SHA, all project documents listed as published, CI verification "pass" with a link to `<application repo>/actions`, then `completed`, the status messages "Closure approved · every step of this project is approved." and **"Mock mode: publication and CI verification were simulated. No GitHub repositories were modified."**

### Ingestion

- Every uploaded/edited input starts *Not Ready* and becomes *Ready* after 1.6 s.
- A file whose name contains **`corrupt`** (case-insensitive) never becomes Ready: it is flagged `escalated` internally and stays *Not Ready*. If it is attached to an answer, the AI keeps waiting (the answer remains editable so the attachment can be removed). The escalation flag is not exposed through `InputNode`, so the UI shows only *Not Ready*.
- Binary files keep metadata only (plus extracted text for seeded files); downloading one returns `<name>.extracted-text.txt`. Text-like files under 400 KB are stored and editable.

### Notifications

Failure and escalation texts state "(Mock mode: no real notification was sent.)" / "(simulated)".

## Scripted walkthrough — Riverside Museum Website & CMS

Every project, including one created with *Create project*, replays this script: the mock does not read a project's TOR. For any project other than the sample (engine flag `scriptMatchesInputs`, set only in the seed), Stage 1 (TOR)'s first AI message does not summarize the TOR, and a status line says the conversation replays the Riverside Museum sample script.

Answers marked ✓ are the AI's recommended answers (*Use suggested answer* fills them in). Each stage ends with a review: its checks run for about 2 s (Approve is off meanwhile), then approve (Arthit's simulated approval arrives 1–3 s after yours). Opening the deliverables is optional.

### Stage 1 — TOR
1. AI reads the TOR (a reference to `tor-source.md`).
2. Four questions (one batch):
   - *Public website languages* (single choice): ✓ Thai and English / Thai only / English only.
   - *Online ticket sales* (yes/no): ✓ No — "Link to the existing ticketing provider instead." (*Yes* adds a note that payment processing becomes an additional scope item.)
   - *Content migration volume* (free text, **attachments allowed**): ✓ "Approximately 120 exhibition pages and 40 news items…" — try attaching a file, or one named `corrupt.txt` to see the blocked wait.
   - *Content sign-off owner* (free text): assigned to the contributor (Ploy), who answers (simulated).
3. Documents: Statement of Work Interpretation, Initial Scope Summary → review.

### Stage 2 — Project plan
- *Client checkpoints* (multi choice): ✓ Requirements approved, Architecture approved, UAT accepted, Released to production (Build verified is the other option).
- *Target release* (single choice with descriptions): 8 / ✓ 10 / 12 weeks.
- Documents: Project Plan (the ten ISO steps as its lifecycle), Progress Status Record; AI notes the organization's default stack (Vercel, Neon Postgres, GitHub Actions) → review with *Reject draft* in place of Reject.

### Stage 3 — Requirements (SRS)
- *CMS publishing workflow*: Editors publish directly / ✓ Editors submit, Publishers approve and publish.
- *Scheduled publishing* (yes/no): ✓ Yes.
- Documents: Requirements Specification (FR-01…FR-08, NFR-01…NFR-03), Traceability Record → review.

### Stage 4 — Architecture
- No questions. The AI writes the Software Design (architecture on Vercel with Neon Postgres and Vercel Blob; screens Home, Exhibitions, Visit & Tickets, CMS · Exhibition editor; interaction notes), posts its verification (every screen maps to a requirement; consistent with the Requirements Specification) and the stage review. Changes go through *Request revision* on the card (see "Request revision, Reject draft and Reject"). No preview: the Preview tab starts at Build.

### Stage 5 — Feature-issue plan
- No questions. Document: Feature-Issue Plan (ISS-001…ISS-006, one per component, with the build order, hosting and database).
- Card: summary "The Feature-Issue Plan is ready for review: 6 feature issues cover every component of the approved architecture. Once approved, the GitHub issues are created, then hosting and the database are set up."; checks *Plan validation*, *Every component has a feature issue (4/4)*, *Every feature issue traces to requirements (FR-01–FR-08)*, *Hosting connection ready (Vercel)*, *Database connection ready (Neon)*; **At a glance**: Validation Passed · Feature issues 6 · Components with an issue 4/4 · Build order ISS-001 → … → ISS-006 · Hosting UAT: Vercel preview · Release: Vercel production · Database Neon Postgres (production and preview branches); the **Feature issues** table; "Approve creates the GitHub issues, then sets up hosting and the database."
- After approval: GitHub issues, hosting and the database (see Simulated integrations), then Build starts.

### Stage 6 — Build
- Application source generated (Code tab, 12 files). Build 1 verified → Preview shows "Verified build build-1" with "A newer build is being verified"; build 2 replaces it. Documents: Software Component Record, Implementation Verification Results → review. No questions.

### Stage 7 — Testing
- *Exhibitions page performance* (LCP 2.9 s vs < 2.5 s): ✓ Optimize images and re-test (re-test 2.1 s) / Accept and record as a known deviation (review shows a warning and an open item).
- Documents: Test Cases and Test Procedures, Test Report, Test Evidence Summary → review.

### Stage 8 — User acceptance (UAT)
- *Walkthrough link and how to sign in* (free text, ST-UAT-08): the preview link, and how to sign in (the method, and where the team keeps the account). It says not to type a password, token or any other secret; nothing secret is recorded (as in Slack since org-brain #424). Recommended answer: the UAT preview link, an email link to the uat@ test account, kept in the team password vault.
- Scenarios run with evidence: UAT-01…06, 08 pass (UAT-05 passes after an in-run fix of Thai date formatting). UAT-07 (ticketing purchase on a third-party site) is **Not Tested**.
- *UAT-07 cannot be executed*: ✓ Exclude from acceptance scope with the documented reason / Keep as Not Tested (adds an open item).
- Document: Product Acceptance Record; the review's required deliverables include the seven evidence documents → acceptance review with the scenario table.

### Stage 9 — Release
- Release configuration generated (Code tab: CI workflow, `vercel.json`, `.env.example`). The AI says all 8 approved baselines match the release commit, CI passes, and the production deployment starts only when Release is approved, through the organization's hosting connection (no project secrets).
- Documents: Release Notes, Software Configuration — Hosting & Release, Developer Setup Guide → review. Checks: baselines match the release commit (8/8), release notes name every known limitation, no open Critical defects, CI passes on the release commit, hosting connection ready. **At a glance**: Delivery · Production deployment "Starts when Release is approved (Vercel)" · Approved baselines verified 8/8 · Files in the package (the Code tab's file count) · Known limitations (1, or 2 with the accepted NFR-02 deviation). "Approve starts the production deployment of the approved build."
- After approval: the production deployment (see Simulated integrations), then Closure starts.

### Stage 10 — Closure
- Project Closure Report. "Only the PM approves Closure. Approving it closes the project." → *Closure approval* card: checks approved baselines (9/9), every handed-over item has an owner, lessons learned cite findings; **At a glance**: Approved baselines verified 9/9 · Production (link) · Handed-over items 4, each with an owner · Lessons learned 3, each citing a finding. Only Nida (Project Lead, the PM) can decide → *Approve and close the project* → Closing the project → Project closed, **Complete** (or Fail, see helpers).

### Checks and open items
- Each review's verification list is its set of mandatory checks. They start `running` and finish one by one within 1.8 s with their scripted outcome, so "Checks running (x of y)" is visible before Approve turns on.
- No scripted check fails. The development helper `__wewebplus.failNextChecks(projectId)` (dev builds only) makes the first check of the next card fail: the card shows "A check failed: …" for 2.5 s, then goes back to the AI automatically (status line "A check failed: …. The card went back to the AI to fix it (attempt n of 2).") and a new round follows. After two automatic fixes in a stage, a failed check stays on the card and the reviewer decides.
- The mock's open items (the accepted NFR-02 deviation in Testing, UAT-07 Not Tested in UAT) are recorded as due by Closure and are not carried to later cards, so no scripted card is blocked by open items; the card still supports the `open_items` block.

### Request revision, Reject draft and Reject
Request revision with a reason. The AI restates it directly (no clarifying question) and posts **Intended correction** + **Correction plan** and asks *Approve correction plan* (yes/no; *No* → *Adjust correction plan* free text → new plan). On approval the stage documents get a new version (*Changed* badges). The mock cannot rewrite content: it only appends a "Revision for review round N" section recording the reviewer's feedback. Verification is re-run, and round N+1 is posted with *Changes since previous round*, which says "Revision note added (simulated): …", never that the correction was made.

Reject draft (Project plan card only, in place of Reject as in Slack; reason required): the AI posts "<name> rejected the draft…. The AI will draft the plan again." and, without a correction-plan question, revises the plan documents and posts a new round.

Reject (every card but the Project plan card; reason required, after the confirmation dialog): the adapter closes the card as *Rejected*, stops the engine, closes open questions and pending cards, sets the project to `rejected` and posts the system line "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged." The project is read-only from then on.

## Dev-only console helpers

Installed on `window.__wewebplus` only when `NODE_ENV !== "production"` (i.e. `npm run dev`). Never rendered in the UI.

| Helper | Effect |
|---|---|
| `__wewebplus.reset()` | Replace the DB with a fresh seed (single sample project at Stage 1 (TOR), GitHub disconnected) and notify all tabs |
| `__wewebplus.simulateFailure("prj_riverside")` | Exhausted-recovery failure: status `failed`, system message, questions closed, reviews superseded |
| `__wewebplus.failNextFinalization("prj_riverside")` | Make closing the project fail (call before approving Closure) → Fail card + failure state |
| `__wewebplus.simulateOutage(ms)` | Connection state `unavailable` for `ms` milliseconds → blocking connection screen; most service calls throw `unavailable` meanwhile |
| `__wewebplus.replaceCard("prj_riverside")` | As when people add commits after a card was posted (Slack GT-09): the open card becomes *Superseded* with `replacedById`, and a new card for the same step (next round, checks running again, "This card replaces an earlier one: people added commits after it.") replaces it |
| `__wewebplus.stallRun("prj_riverside", quiet?)` | The step's run may have stopped (AR-04): "No activity for 10 minutes" with *Check now*. `quiet = true`: the agent was only quiet, so Check now reports it still running |
| `__wewebplus.failRun("prj_riverside", error?)` | The step's run failed (AR-05): the error with *Try again* |
| `__wewebplus.stopRunBeforeStart("prj_riverside")` | The step's run stopped before doing any work (AR-08) with *Try again* |
| `__wewebplus.raceNextDecision("prj_riverside", kind)` | The next decision pressed on the project's open card arrives just after someone else changed it, and is refused. `"replaced"` (default): the card is replaced first → `conflict` `card_replaced` with `newestCardId`. `"decided"`: another eligible member decides it first (approves with policy `any`, otherwise requests a revision, flagged simulated) → `conflict` `card_closed` (with `newestCardId` only when another card is open). In a production build, set `engine.<projectId>.vars.raceNextDecision` in the stored DB instead |

In a production build, force a run state by setting `engine.<projectId>.vars.forceRun` in the stored DB to `"may_have_stopped"`, `"quiet"`, `"failed"` (optional message in `vars.forceRunError`) or `"stopped_before_start"`; the engine applies it on its next tick.

## Decisions: closed cards and idempotency (D8)

- A decision on a card that is not `pending` is refused with `conflict`: reason `card_replaced` and `newestCardId` (the end of the `replacedById` chain) for a replaced card, otherwise `card_closed` with `newestCardId` set to the project's newest open card, if any.
- Every decision records its idempotency key in `decisionKeys` with the result. A repeated key returns that result instead of deciding again; a key used for another card is refused with `validation`. Refused decisions record nothing.

## Multi-tab behaviour and caveats

- All tabs share the DB through `localStorage`; a write in one tab is picked up by others via the `storage` event.
- Only one tab runs the engine: leader election via `localStorage["wewebplus.mock.leader"]` (`{ id, at }` heartbeat ~1 s; another tab takes over when the heartbeat is older than 3 s).
- Caveats: each tab holds its own in-memory copy and saves the whole document, so near-simultaneous writes from two tabs can overwrite each other (last write wins). Browsers throttle timers in background tabs, so a hidden leader tab slows the simulation. Delayed effects started with `setTimeout` (document re-processing after save) run in the tab that triggered them.

## Resetting

- In a dev build: `__wewebplus.reset()` in the browser console.
- Any build: remove `localStorage["wewebplus.mock.v1"]` (optionally also `wewebplus.mock.leader`, `wewebplus.locale`, `wewebplus.sidebar.collapsed`) and reload. A corrupt or version-mismatched stored DB is also replaced by a fresh seed on load.


## Bilingual scenario content

All simulated factory output — AI messages, questions and options, review summaries and verification lines, ISO documents, deliverable folder names, UAT scenarios and the generated website in the preview — is stored in Thai and English (`src/services/mock/l10n.ts`: `L(th, en)`). The mock adapters resolve it to the selected UI language when returning data, the preview runtime receives `?lang=`, and switching language remounts the app so everything re-renders. User-typed content (answers, instructions, edited documents, project names) is stored as typed. A real backend would generate content in the project's working language instead.

## Demo recording

`run-demo.cmd` / `scripts/demo/run-demo.mjs` (Playwright) plays the whole workflow as the signed-in user, with a visible cursor and captions. See `DEMO.md`.

### Starting projects (D7)

Only users in `projectCreators` have `project.create` (the seed: Nida). Older stored data without the list lets everyone. `__wewebplus.setProjectCreate(false)` takes it from the current user, then reload: Home shows "Your role can't start projects…" instead of Create project, the sidebar hides its + button, `/projects/new` shows "You can't start a project", and `projects.create` is refused with `permission`. `setProjectCreate(true)` gives it back.

### Invitation links (#50)

`invitations.createLink` stores the token it makes. Accepting it works once, until it expires (7 days); a second accept, an unknown token or an expired one is refused with `conflict` / `invitation_closed` ("This invitation has been used, has expired, or is for someone else…"). The page can't tell a bad token before Accept: the contract has no lookup, so the refusal comes on Accept. Tokens starting `demo-` are always accepted, for demos without an admin.

### Setup (D5, #23)

- `setup.checkConnections()` returns three lines, Slack, GitHub and Knowledge, each with `label`, `ok`, `detail` and, when it failed, `advice`, plus `blocked` (the labels that failed). All are connected unless `__wewebplus.setSetupConnection("slack" | "github" | "knowledge", false)` marks one missing (SU-02). Pass `true` to connect it again, then press Check again. The http adapter uses Org Brain's setup routes instead (web-api.md §6); the mock keeps the one-shot create.
- `projects.create` checks, in order: `project.create`, a repeated idempotency key (returns the same project), the connections, the fields, the job-role rule on each tick, that someone approves TOR, and that the name is free (case-insensitive; refused with `suggestedName`, nothing made).
- `__wewebplus.failNextCreate()` makes the next Create fail once with nothing made (SU-12); Try again then succeeds with the same key.
- A created project gets one private repository named from the project (a number is added if taken) and an `intake` folder in its Inputs with the TOR file (`tor-source.md` for pasted text, else the uploaded file's name). Both repository slots point at it.
- Seed job roles: Nida PM, Arthit SA, Ploy Dev, Krit AE, Mali Dev. Older stored data has none, so nobody is limited there.
- When a project's members carry `approverFor`, each review card's eligible reviewers are the members who tick that step; older projects keep the role-based rule.
- Settings → Approvals (D6, #24): `projects.get` returns `stageApprovers` (who approves each step now) and `stagePolicies`. `projects.updateApprovals` needs `project.manage` (Project Lead), refuses a tick the job role doesn't allow and any step, approved ones included, with nobody ticked (`no_approver`, with `stages`; org-brain #495), then writes every member's `approverFor` and the policies; "all" is kept only for a step with two or more approvers, else saved as "any" (as Org Brain does). New cards use them. A waiting card follows the change (`refreshWaitingCards`): its `eligibleReviewerIds` and `policy` are read again, recorded decisions are kept but only those of people still named count, and nothing is added to the timeline (as in Slack, the card's approver list is redrawn). The change never decides the card: if it completes the set, the signed-in approver who already approved may press Approve again (`canDecide`, "Press Approve to finish it"); if they aren't an approver, a named co-member presses it (simulated). Removed co-members' scheduled presses are dropped; added ones respond once the signed-in reviewer has approved.
- The TOR file is stored with `editable: false`: the TOR view and its file page offer Download and Open only, and `saveText` / `replaceFile` refuse it with `permission`. The mock store is version 10; older stored data is replaced by the new seed on load.
