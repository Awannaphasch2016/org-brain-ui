# Mock Backend Behaviour

The mock (`src/services/mock/*`) is a stateful, browser-side implementation of every service contract, used for development and demos. Each operation performs the state transition a real backend would perform and emits events on the same subscription channels the UI uses. Anything that would touch external systems is simulated and says so in user-facing text. UI components never import mock code.

## Files

| File | Role |
|---|---|
| `index.ts` | `initMockBackend()`: registers the seed, creates services, loads the DB, starts the engine, installs dev helpers |
| `db.ts` | Single JSON document persisted in `localStorage["wewebplus.mock.v1"]`; throttled save (250 ms, flushed on `beforeunload`); cross-tab sync via the `storage` event (`db.reloaded`); in-process event emitter |
| `seed.ts` | Organization, users, roles, role→capability table, GitHub fixtures, the single sample project at Stage 1 |
| `adapters.ts` | Service implementations (validation, permissions, capabilities, attention items, `STAGE_TABS`) |
| `engine.ts`, `engine-types.ts` | Simulation engine: persisted step queue, waits, streaming, handlers |
| `scenario/script.ts` | Per-stage scripts, question specs, review specs |
| `scenario/documents.ts` | Representative folder structure and work-product contents |
| `scenario/code.ts` | Generated application and CI/CD/Terraform files |
| `design-model.ts` | Simulated website model rendered by `public/preview/runtime.html` |

## Seed

- Organization **Siam Digital Studio**; signed-in user **Nida Srisuk** (`u_nida`). Other users: Arthit Wongsa, Ploy Chaiyaporn, Krit Thanakul, Mali Suwan.
- Roles and the mock's **backend-side** capability table (never consulted by the UI):

| Role | Capabilities |
|---|---|
| Project Lead (`role_lead`) | all nine |
| Reviewer (`role_reviewer`) | view, question.answer, stage.review, design.instruct, settings.view |
| Contributor (`role_contributor`) | view, question.answer, document.edit, inputs.manage, design.instruct, settings.view |
| Observer (`role_observer`) | view, settings.view |

- One project, **Riverside Museum Website & CMS** (`prj_riverside`), members Nida (Lead), Arthit (Reviewer), Ploy (Contributor); approval policy `all`; repositories `riverside-museum/riverside-museum-web` and `…-iso-29110-deliverables`; inputs: *Terms of Reference* (TOR PDF, Annex B DOCX — extracted text only), *Brand & Design* (`brand-notes.md`), *Current Site* (`sitemap-current.csv`). It starts at Stage 1 with status `running`.
- Question assignees = members whose role has `question.answer` (all three); eligible reviewers = members with `stage.review` (Nida and Arthit).

## Simulation engine

- One `setInterval` (60 ms) per browser tab; only the **leader tab** runs it (see multi-tab caveat). Each tick: advance input ingestion, then for each project: apply due simulated co-member decisions and answers → stream the current message → process Stage 4 instructions → check the current wait → execute the next step when `nextAt` has passed → derive project status.
- **Persisted, resumable queue.** Per project `EngineState { stage, queue: Step[], wait, nextAt, stream, halted, vars, … }` is JSON and saved with the DB. A refresh resumes exactly where it stopped. Nothing runs while all tabs are closed; on reopen, past-due timers fire immediately.
- **Steps**: `say` (streamed text or instant status), `pause`, `docs` (create/lock documents, "Drafting …", then 1.4 s later `docs.finish` → unlocked, Ready, "Work products ready" with references), `ask` (create a question batch and wait), `review` (create a review and wait), `complete_stage`, `call` (named handler that may enqueue more steps).
- **Streaming**: at least 16 characters per tick (extended to the next space), time-based so a throttled background tab catches up (target ≈ 16 chars per 60 ms since the stream started); `message.delta` per chunk, `message.updated` when complete; steps are spaced by 380 ms.
- **Waits**:
  - `questions`: resumes when all questions are `answered`/`locked`, all their attachments are Ready, and a **3.5 s grace period** has elapsed; then all are set `locked` and the `then` handler runs.
  - `design_editing`: same, plus no instruction queued/processing.
  - `review`: resumes when the review is no longer pending → approved (`complete_stage`, or `handoff.finalize` for the handoff review) or rejected (rejection protocol).
- **Status derivation**: `in_review` while waiting on a review, `waiting_for_human` while waiting on questions, otherwise `running` (`finalizing`/terminal statuses are set explicitly).
- **Simulated co-members.** Other members act only once they are the blocker, after a random **1–3 s**:
  - *Reviews*: after the signed-in user approves, every remaining eligible reviewer (e.g. Arthit) approves. Decisions carry `simulated: true` and the review card labels them "simulated reviewer".
  - *Questions*: a question with `assignRole` goes only to members with that role (Stage 1 "Content sign-off owner" → the contributor, Ploy; falls back to everyone if no member has the role). The card shows "Waiting for … to answer"; once the signed-in user's own questions in the batch are answered, the member answers (`answer.simulated: true`, tagged "Simulated").
- **Other timings**: input ingestion 1.6 s; document save re-processing 0.9 s; credential target configuration 1.5 s; design instruction processing 1.6 s; handoff publish and verify 2.5 s each.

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

### Credentials

- The secret **value is discarded** in `CredentialService.create` / `replaceValue` — never stored, never persisted to `localStorage`. Only name, description, `hasValue: true` and target statuses are kept.
- Targets (GitHub Actions, AWS Secrets Manager) show *Configuring…* then *Configured* after 1.5 s, always labelled "(simulated)".

### Publication and CI

- On handoff approval: status `finalizing`, *Finalizing Handoff* card, a random 40-hex commit SHA, all project documents listed as published, CI verification "pass" with a link to `<application repo>/actions`, then `completed` and the status message **"Mock mode: publication and CI verification were simulated. No GitHub repositories were modified."**

### Ingestion

- Every uploaded/edited input starts *Not Ready* and becomes *Ready* after 1.6 s.
- A file whose name contains **`corrupt`** (case-insensitive) never becomes Ready: it is flagged `escalated` internally and stays *Not Ready*. If it is attached to an answer, the AI keeps waiting (the answer remains editable so the attachment can be removed). The escalation flag is not exposed through `InputNode`, so the UI shows only *Not Ready*.
- Binary files keep metadata only (plus extracted text for seeded files); downloading one returns `<name>.extracted-text.txt`. Text-like files under 400 KB are stored and editable.

### Notifications

Failure and escalation texts state "(Mock mode: no real notification was sent.)" / "(simulated)".

## Scripted walkthrough — Riverside Museum Website & CMS

Every project, including one created with *Create project*, replays this script: the mock does not read the content of a project's inputs. For any project other than the sample, Stage 1's first AI message says so ("Mock mode: this is a scripted sample conversation…") instead of summarizing the inputs, so the museum questions and documents that follow are not mistaken for an analysis of the user's own inputs.

Answers marked ✓ are the AI's recommended answers (*Use suggested answer* fills them in). Each stage ends with a review: open every listed deliverable, then approve (Arthit's simulated approval arrives 1–3 s after yours).

### Stage 1 — Project Intake / TOR
1. AI reads the inputs (references to the input files).
2. Three questions (one batch):
   - *Public website languages* (single choice): ✓ Thai and English / Thai only / English only.
   - *Online ticket sales* (yes/no): ✓ No — "Link to the existing ticketing provider instead." (*Yes* adds a note that payment processing becomes an additional scope item.)
   - *Content migration volume* (free text, **attachments allowed**): ✓ "Approximately 120 exhibition pages and 40 news items…" — try attaching a file, or one named `corrupt.txt` to see the blocked wait.
3. Documents: Statement of Work Interpretation, Initial Scope Summary → review.

### Stage 2 — Planning
- *Client checkpoints* (multi choice): ✓ Requirements approved, Design approved, UAT accepted, Developer handoff.
- *Target handoff* (single choice with descriptions): 8 / ✓ 10 / 12 weeks.
- Documents: Project Plan, Progress Status Record; AI notes the default stack (AWS, ECS on Fargate, ECR, Terraform, GitHub Actions) → review.

### Stage 3 — Requirements
- *CMS publishing workflow*: Editors publish directly / ✓ Editors submit, Publishers approve and publish.
- *Scheduled publishing* (yes/no): ✓ Yes.
- Documents: Requirements Specification (FR-01…FR-08, NFR-01…), Traceability Record → review.

### Stage 4 — Design / Prototype
1. Prototype generated (4 screens: Home, Exhibitions, Visit & Tickets, CMS · Exhibition editor) → design build `design-1`; Software Design document.
2. Open question *Design editing* — "Is design editing complete?". Meanwhile send instructions (see keyword rules below). Each applied instruction publishes a new design build.
3. Answer **Yes** → consistency check. With the untouched prototype it finds three discrepancies (grouped, with side-by-side comparisons):
   - *Exhibition filters* — status only vs FR-02 (status **and date range**).
   - *Hero call-to-action label* — "Buy tickets now" vs FR-05 "Book tickets".
   - *Accessibility statement link* — missing footer link vs NFR-01.
   - Plus up to two items for components a human instruction changed.
   ✓ "Update the prototype to match the specification" for each (for human-changed components the AI recommends updating the specification instead). Choosing *Return to design editing* on any item re-opens editing.
4. "Design consistency check passed" → review.

Tip: before answering Yes, select *Exhibition filters* and send "add a date range filter", and select the *Hero banner* and send `set the button to "Book tickets"`. Those two specification violations disappear, but because both components were changed by a human instruction they are reported instead as "human-changed" items whose recommended resolution is to update the specification. The footer item always appears (the accessibility link cannot be added by instruction), so the check never comes back empty in the sample.

### Stage 5 — Implementation
- Application source generated (Code tab, 12 files). Build 1 verified → Preview shows "Verified build build-1" with "A newer build is being verified"; build 2 replaces it. Documents: Software Component Record, Implementation Verification Results → review. No questions.

### Stage 6 — Testing / QA
- *Exhibitions page performance* (LCP 2.9 s vs < 2.5 s): ✓ Optimize images and re-test (re-test 2.1 s) / Accept and record as a known deviation (review shows a warning and an unresolved issue).
- Documents: Test Cases and Test Procedures, Test Report, Test Evidence Summary → review.

### Stage 7 — UAT
- Scenarios run with evidence: UAT-01…06, 08 pass (UAT-05 passes after an in-run fix of Thai date formatting). UAT-07 (ticketing purchase on a third-party site) is **Not Tested**.
- *UAT-07 cannot be executed*: ✓ Exclude from acceptance scope with the documented reason / Keep as Not Tested (adds an unresolved issue).
- Document: Product Acceptance Record; the review's required deliverables include the seven evidence documents → acceptance review with the scenario table.

### Stage 8 — CI/CD Setup & Verification
- CI/CD and Terraform files generated; requirements `AWS_DEPLOY_ROLE_ARN`, `CMS_DATABASE_URL`, `CMS_SESSION_SECRET` appear in Settings → Credentials.
- *Deployment credentials*: add the three entries (any values), then ✓ "Credentials have been added". The AI suggests that answer only once every required entry exists; until then it makes no suggestion and names the missing entries (updated as credentials are added or removed). If "Credentials have been added" is chosen while entries are missing, the AI lists them and asks again. "Proceed without them…" defers them (warning in the review).
- Documents drafted after the answer reflect the actual credential state (names only, never values): *Software Configuration → Credentials (names only)* lists every required entry as added or not yet added, and *Release Preparation* has a *Deployment credentials* row (Ready / Not ready).
- Documents: Software Configuration, Infrastructure Provisioning Guide, Developer Setup Guide, Release Preparation & Deployment Readiness → review. Verification marks terraform plan/apply and rolling deployment as *not run* (no client infrastructure yet).

### Stage 9 — Developer Handoff
- Developer Handoff Record; any credentials still missing (deferred at Stage 8) are listed in it under *Prerequisite before deployment*, and the AI names them in the conversation. "Nothing has been published yet." → *Final handoff approval* → *Approve handoff & publish* → Finalizing Handoff → Completed (or Fail, see helpers).

### Rejecting a review (any stage)
Reject with a reason. The AI restates it directly (no clarifying question) and posts **Intended correction** + **Correction plan** and asks *Approve correction plan* (yes/no; *No* → *Adjust correction plan* free text → new plan). On approval the stage documents are revised (new version, *Changed* badges). The mock cannot rewrite content: it only appends a "Revision for review round N" section that records the reviewer's feedback and says the content above was not rewritten. Round N+1's *Changes since previous round* therefore says "Revision note added (mock mode does not rewrite the document content…)", never that the correction was made, Stage 4 also publishes a new design build, verification is re-run, and round N+1 is posted with *Changes since previous round*.

## Design-instruction interpretation (mock design agent)

Plain-language instructions are matched by keywords against the attached components (`targets`). Components selected in the preview but not yet attached are attached when the instruction is sent (the composer says so beforehand), so a selection is never silently ignored. The first matching rule wins:

| # | Condition | Change |
|---|---|---|
| 1 | Word "date", and the targets include the filters component or nothing is attached | Add a date-range filter to *Exhibition filters* |
| 2 | Targets + hide / remove / delete | Hide the targets |
| 3 | Targets + quoted text (`"…"`, `'…'`, curly quotes; ≤ 80 chars) | Set the first target's text: the CTA label if the instruction mentions button/cta/label/call or the target is a CTA, else title/text/cta/primary |
| 4 | A colour word: blue, navy, green, teal, red, orange, purple, black, gold, pink, gray/grey | Accent colour of the targets, or the site accent if nothing is attached |
| 5 | Targets + bigger / larger / increase / prominent | Larger size |
| 6 | Targets + smaller / reduce / compact / decrease | Compact size |
| 7 | Targets, nothing else matched | Toggle visual emphasis |
| 8 | No targets + quoted text | Home hero: the CTA label if the instruction mentions button/cta/label/call, else the title |
| — | Nothing matched | AI replies that it could not map the instruction and suggests wording; no new build |

Changed components are marked as revised by a human, which feeds the consistency check.

## Dev-only console helpers

Installed on `window.__wewebplus` only when `NODE_ENV !== "production"` (i.e. `npm run dev`). Never rendered in the UI.

| Helper | Effect |
|---|---|
| `__wewebplus.reset()` | Replace the DB with a fresh seed (single sample project at Stage 1, GitHub disconnected) and notify all tabs |
| `__wewebplus.simulateFailure("prj_riverside")` | Exhausted-recovery failure: status `failed`, system message, questions closed, reviews superseded |
| `__wewebplus.failNextFinalization("prj_riverside")` | Make the next handoff CI verification fail (call before approving the handoff) → Fail card + failure state |
| `__wewebplus.simulateOutage(ms)` | Connection state `unavailable` for `ms` milliseconds → blocking connection screen; most service calls throw `unavailable` meanwhile |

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
