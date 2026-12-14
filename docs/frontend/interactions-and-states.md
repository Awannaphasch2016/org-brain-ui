# Interactions and States

## 1. AI–human protocol

- **The AI initiates.** Every conversation item is produced by the factory: text and status messages, question cards, review cards, stage-completion dividers, and the closing-the-project card after Closure. Humans respond through the controls inside those cards and, on the current step, through the reply composer (D4, below).
- **No free-form chat.** A hint reads "The AI asks when it needs you. Answer questions and approvals in the cards below." Members reply to the agent only when it waits for them, replied without a card, or stopped; never while a card waits.
- **Streaming.** AI text messages arrive with `streaming: true` and grow until `streaming: false`; a caret is shown while streaming and a polite live region announces each finished AI message (first 160 characters). A "AI is working…" / "AI is writing…" indicator shows while the project is `running`/`finalizing` in the viewed stage or a message is streaming, unless the agent-run status line below takes its place.
- **Scrolling.** The panel sticks to the bottom while the reader is at the bottom; otherwise a "New messages" pill appears.

### Agent-run status line (D3)

Under the conversation of the **current** step (never on a past step), the step's latest `AgentRun` (`RunService.getCurrent`, re-read on `run.updated`) is shown as one status line, with Slack's wording (AR-01 to AR-08). While it shows, it replaces "AI is working…". `<Step>` is the step's name.

| `AgentRunStatus` | Tone | Line | Right side | Button (`run.continue` only) |
|---|---|---|---|---|
| `starting` (AR-01) | blue, spinner | "<Step> started." | — | — |
| `running` (AR-02) | blue, spinner, progress bar k/n | "<Step> running · stage k of n: <what it is doing>" | elapsed: "under a minute", "n min" | — |
| `waiting_for_answer` (AR-03) | grey | "<Step>: waiting for an answer below." | — | — |
| `may_have_stopped` (AR-04) | orange, warning icon | "<Step> may have stopped: no activity for 10 minutes." + "Press Check now." | "Last activity n min ago" | **Check now** (outline) |
| `failed` (AR-05) | red, error icon | "<Step> stopped with an error: <error>." + "Press Try again; if it fails the same way, ask an admin to start this step again." | — | **Try again** (primary) |
| `stopped_before_start` (AR-08) | red, error icon | "<Step> stopped before doing any work: its session could not tell which project and workflow it is for, and the AI does not guess. Nothing was changed." + "Press Try again; if it fails the same way, ask an admin to start this step again." | — | **Try again** (primary) |
| `finished` (AR-06, AR-07) | — | no line: the reply or the card follows | — | — |

- **Who can press.** Check now and Try again need `run.continue` (members who may reply in the thread, as Slack's `thread.reply`). Others see the same state without the button; the second sentence reads "A project member who can continue the agent can press Check now." / "… can press Try again." instead.
- **Check now** (TR-AR-06) shows "Checking…" while it runs, then the server's answer as a toast, for example "The agent had stopped. It was started again and continues where it stopped." or "The agent is still running. It was only quiet for a while; nothing was lost." The line goes back to running.
- **Try again** (TR-AR-08, TR-AR-13) shows "Starting…", then a new run starts: the line reads "<Step> started." and the conversation logs "<name> pressed Try again. The agent continues." (as Slack logs "continue (Try again)").
- A press on a run that is no longer the step's current one, or no longer stopped, is refused with `conflict` `run_changed`: toast "This run has changed since you looked. The status line shows where it is now."
- A failed run does not change the project status: the project stays `running` (or waiting) and the run line carries the failure. Project-level failure (§11) is different: automatic recovery is exhausted and the project stops.

### Reply composer (D4)

At the bottom of the **current** step's conversation (never on a past step, never on a finished, cancelled, rejected or failed project), for members with `run.reply` only; others see no composer. Its state comes from the step's cards and run:

| State (`data-reply-state`) | When | Line above the box | Box |
|---|---|---|---|
| `card` | an approval card on this step is `pending` (TR-X-18) | lock icon, orange: "This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card." | off; placeholder "Replies are off while the card waits" |
| `running` | the run is `starting` or `running`, or an AI message is streaming | spinner, grey: "The agent is working. A message you send now goes to it while it works." | on; placeholder "Message the agent while it works…"; the message goes to the running agent, as in Slack (TR-TM-01) |
| `open`, run `waiting_for_answer` or an open question in the step (#113) | the agent asked a question | "The agent is waiting for an answer to its question above. Answer it in the card: a reply here counts as that answer." The "continue" hint is not shown while a question is open. | on; placeholder "Reply to the agent…" |
| `open`, run `may_have_stopped` / `failed` / `stopped_before_start` | the run stopped | "A reply continues the agent's work from where it stopped." | on |
| `open`, otherwise | the agent replied without a card (AR-06), or there is no run | "The agent replied without a card. Send an instruction, or "continue", to go on." | on |

On the right of the line, while open: "Enter to send · Shift+Enter for a new line". Below the box, a toolbar: **Attach files** (paperclip, ghost), the rule "Files: .md, .txt, .csv, .json · up to 1 MB each · 5 per reply", and **Send** (primary; "Sending…" with a spinner while it sends).

- **Keyboard.** Enter sends; Shift+Enter adds a line (Enter while an input method is composing does not send).
- **Text is required.** A reply always has text. Send with files and no text shows "Write a message to send with the files."; with neither, Send stays off.
- **Files** (agreed in #16): `.md`, `.txt`, `.csv`, `.json`, read in the browser as UTF-8; at most 1 MB each and 5 per reply. Attached files show as chips (file icon, name, size such as "55 B" or "2.4 KB", × "Remove <name>"). Anything else is refused before upload, one red line per file, naming it:
  - type: `"<name>" can't be attached: only .md, .txt, .csv and .json files are allowed.`
  - size: `"<name>" can't be attached: it is larger than 1 MB.`
  - count (the 6th and later): `"<name>" can't be attached: a reply can carry at most 5 files.`
  - not UTF-8: `"<name>" can't be attached: it isn't UTF-8 text.`
  - same name twice: `"<name>" is already attached.`
- **After Send** the box and chips clear and the reply appears in the timeline: the member's avatar, "You" (or their name), the time, the text in a bordered box and the file chips (with the stored path `intake/replies/<UTC stamp>-<name>` as the tooltip; a link when the backend gives a `url`).
- **What the agent does.** While a question waits, it answers and keeps waiting for the card's answer. After a reply without a card, a new run starts and the agent answers (TR-AR-11). A run that may have stopped, failed or stopped before starting continues, logged as "<name> replied. The agent continues." (Slack's "continue").
- **Refusals from the server.** `conflict` `reply_blocked_by_card` (Org Brain's `409 card_waiting`) shows the card line above in red under the box; `validation` with `details.files` shows the file lines; `conflict` `not_started` shows its message as given; other errors use the shared error messages.

### Message kinds

| `MessageKind` | Author | Rendering |
|---|---|---|
| `text` | ai | Markdown body + reference chips |
| `text` | user | A member's reply (D4): avatar, "You" or the name, the text (plain, line breaks kept) in a bordered box, and the file chips from `files` |
| `status` | ai | Compact one-line status with references |
| `status` | system | Highlighted (danger tone) notice — used for cancellation, failure and rejection; never folded into the finished-work history |
| `question` | ai | `QuestionGroup` for `questionIds` (grouped card when >1 question or when `content` carries a group title) |
| `review` | ai | `ReviewCard` for `reviewId` |
| `completion` | ai | Green divider "Stage N completed. …" |
| `finalization` | ai | `FinalizationCard` driven by `message.finalization` |

### References

Reference chips (`Reference.kind`) open the referenced item:

| Kind | `targetId` | Action |
|---|---|---|
| `document` | DocumentId | Full-width document viewer (`?from=` current view) |
| `input` | InputNodeId | Full-width input viewer |
| `preview` | Screen id | Switch to Preview tab and navigate the iframe to that screen |
| `code` | File path | Switch to Code tab and select that file |
| `external` | URL | New tab for URLs |

## 2. Questions

### Types

| `QuestionType` | Input | Answer value |
|---|---|---|
| `free_text` | Textarea | `{ type: "free_text", text }` |
| `yes_no` | Two radio buttons + optional note | `{ type: "yes_no", value, note? }` |
| `single_choice` | Radio list with option descriptions + optional note | `{ type: "single_choice", optionId, note? }` |
| `multi_choice` | Checkbox list + optional note | `{ type: "multi_choice", optionIds, note? }` |

Optional card features: `explanation` and `references` (collapsible "Why am I asked this?"), `recommended` (AI suggestion with *Use suggested answer*), `allowAttachments`, `groupId`/`groupTitle`.

Client-side validation: free text must be non-blank; choice types need a selection; multi-choice needs ≥1 option. The backend re-validates (`validation` with `fieldErrors.answer`) and the card shows the server message.

### Lifecycle

```
open ──submit──▶ answered ──AI resumes──▶ locked
  │                 │  ▲
  │                 └──┘ edit & resubmit (grace period)
  └──────────── closed (no longer relevant: project cancelled/failed/rejected/completed)
```

| Status | Card | Who can act |
|---|---|---|
| `open` | Answer form, "Awaiting answer" pill, draft autosave | Assignees with `question.answer` (not in historical view) |
| `answered` | Submitted answer, "Answered by …", "You can still edit it until the AI resumes", *Edit answer* | Assignees, until the backend locks it |
| `locked` | Answer with lock note "The AI resumed with this answer." | Nobody |
| `closed` | "No longer needs an answer." | Nobody |

An `open` question says who can act (D10, in place of Slack's /help): assignees who can answer see "You can answer this question." above the form; everyone else sees "You cannot answer this question. Who can: <assignee names>." Assignees without the capability see the permission message.

**Question while a card waits (#125).** On real data an answer goes to the agent as a reply, and Org Brain refuses replies while an approval card waits on the step (`409 card_waiting`). So an `open` question on a step with a `pending` card shows no form: in its place an orange lock line reads "This step is waiting for a decision on its card, so an answer here would not reach the agent. To give this answer, choose Request revision on the card and write it in the reason.", with the suggested answer, if any, shown read-only so it can be copied into the reason. The status line then does not say "waiting for an answer below", and a refused submit shows the same line in red. Since org-brain #578 Org Brain takes, while a card waits, a reply that is exactly one option of the agent's open question. So a **single-choice question with options** keeps its options and Submit: an orange lock line reads "This step is waiting for a decision on its card, so only one of the options below can be sent. To answer in your own words, choose Request revision on the card and write it in the reason."; the note field and files are hidden, and the answer is sent as the bare option label. Free-text, yes/no and multi-choice questions keep the lock. Figma state 197:5494.

**Grace period.** After all questions of a waiting batch are answered (and their attachments are Ready), the AI waits a short period before resuming; during that time answers stay `answered` and can be edited. When the AI resumes, the backend sets every question in the batch to `locked`. A submit that races the lock fails with `conflict` ("The AI has already resumed with this answer").

**Drafts.** Personal per-user drafts are restored on load (only for `open` questions the user can answer) and auto-saved 600 ms after each change (`QuestionService.saveDraft`); "Draft saved" is shown. A successful submit clears the draft server-side.

**Grouped questions.** When the AI asks several related questions at once they render as one group card (with a title when the message carries one); each question is still answered and locked individually, but the AI resumes only when all of them are answered.

### Attachments

- Available when `allowAttachments` is true. Files are uploaded immediately via `ProjectInputService.uploadAnswerAttachment` into the root folder **Human Answer Attachments** (created on first use, system folder, cannot be renamed/moved/deleted).
- Each attachment shows *Not Ready* (spinner) or *Ready*; it can be removed from the answer before submitting.
- The AI does not resume while any attachment of the answered batch is Not Ready; the card says "The AI will continue once attachments finish processing." Because the question stays `answered` during that wait, the user can edit the answer and remove a file that never becomes Ready.

## 3. Reviews and approvals

A stage ends with a review card (`Review.kind = "stage"`); Stage 10 (Closure) ends with the Closure approval (`kind = "closure"`), which only the PM may approve.

Card content: round number and status, summary, *Changes since previous round* (re-review), deliverables to review (links, with a *Changed* marker), **At a glance** facts (Feature-issue plan, Release, Closure), feature-issue table (Feature-issue plan), UAT scenario table (UAT), **Checks** (running / pass / warning / fail / info with optional link), **Open items** (each with "Due by <stage>"), approval policy text, eligible reviewers with each decision (simulated decisions tagged "simulated reviewer"), the reasons given for Request revision, Reject draft and Reject.

Card status badge: *Pending*, *Approved*, *Revision requested*, *Draft rejected* (Project plan), *Rejected* (terminal), *Superseded*.

### Decisions (as in Org Brain's Slack card, D1)

| Button | When | Dialog | Effect |
|---|---|---|---|
| **Approve** (*Approve and close the project* on the Closure card) | Always shown to a reviewer who can decide, except after a failed check | none | Counts towards the policy; when complete the stage ends and the next starts |
| **Request revision** | Always | "Request revision" — "Explain what needs to change. The AI will propose a correction plan and ask for approval before redoing the work." Reason required. Confirm: *Request revision* | Card → *Revision requested*; the correction protocol below; a new round follows |
| **Reject draft** | Project plan card only (`Review.allowsRejectDraft`), in place of Reject — Slack's plan card has no Reject | "Reject draft" — "The draft is closed and the project continues. The AI will draft the plan again." *Reason (required; the backend refuses an empty one)*. Confirm: *Reject draft* | Card → *Draft rejected*; the AI posts "<name> rejected the draft…. The AI will draft the plan again." and posts a new round without a correction-plan question. The project does not stop |
| **Reject** | Every card except the Project plan card (outlined, red) | "Reject and stop the project?" — "The pull request will be closed and the project stops. Nothing will be merged, and there is no way back." Reason required. Confirm: *Reject and stop project* (destructive) | Card → *Rejected*, with "The pull request was closed; nothing was merged." Project status **Rejected** (terminal, read-only, no further AI work). The conversation ends with a system line "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged." The stage tracker stops at that stage (red pill with ✕, tooltip "Rejected — the project stopped here"); a banner says "This project was rejected. Nothing was merged. It is read-only and cannot resume." |

An empty required reason shows "A reason is required." in the dialog. Request revision, Reject draft and Reject decide the round at once, whatever the policy.

### What gates Approve (D2)

The server computes `Review.canApprove` and `Review.approveBlockedBy { reason, detail }`; the card never derives it. Opening the deliverables is **not** required.

| `approveBlockedBy.reason` | Card |
|---|---|
| `checks_running` | Approve disabled; spinner line "Checks running (x of y)" (`detail` = "x of y" finished). The Checks list shows a spinner per running check. |
| `checks_failed` | Approve hidden; "A check failed: <name>. The card goes back to the AI to fix it." The card then goes back to the AI automatically (status *Revision requested*), at most twice per step. When `autoFixesLeft` is 0: "A check failed: <name>. Automatic fixes are used up; request a revision or reject." |
| `open_items` | Approve disabled; "Open items due by this step: <n>" with the due items listed. |

While any block holds, the approver line above the buttons says why Approve can't be pressed yet (#122): "You can approve this step once the open items below are settled." for `open_items`, "You can approve this step once the checks below have passed." for the checks, never "You can approve this step."

A forced Approve is refused with `conflict` reason `not_ready` ("Approve isn't available yet: checks are running or failed, or open items are due.").

### Rules

| Rule | Enforcement |
|---|---|
| Who can decide | `ReviewerContext.canDecide` (backend: reviewer eligible, review pending, user has not decided, capability `stage.review`). Hidden in historical view. |
| Approval policy | `Review.policy` from the project contract: `all` (every eligible reviewer must approve) or `any` (one approval suffices). |
| One decision per reviewer per round | After approving (policy `all`, others pending), "You approved this step. Still to approve: <names>." |
| Who can act (D10) | A pending card says "You can approve this step." when `canDecide`, otherwise "You cannot approve this step. Who can: <eligible reviewers who have not decided>." With nobody eligible: "You cannot approve this step. Nobody is allowed yet. A PM on the project changes that in Project approvals." There is no /help on the web. |
| Closed card (D8) | A decision on a card that is no longer open fails with `conflict` reason `card_closed` (decided or closed) or `card_replaced` (a newer card replaced it): toast "This card is no longer open: it was decided, or a newer card replaced it. Nothing was recorded. Use the newest card." with the action *Go to the newest card* when `newestCardId` is given. The action scrolls to that card and highlights it (or opens its stage with `?review=<id>`). |
| Replaced card (D8) | A card superseded by a newer one (`Review.replacedById`) shows *Superseded* and "Replaced by a newer card." with *Go to the newest card*. The new card lists "This card replaces an earlier one: people added commits after it." under *Changes since previous round*. |
| Repeated decisions (D8) | Each decision press sends one idempotency key; presses of the same decision on the same card reuse it until one fails. A repeated key returns the earlier result, so a double click is recorded once. |

### Request revision → correction protocol

1. Reviewer clicks *Request revision* and must enter a reason (dialog explains the next steps).
2. The AI posts that a revision was requested, quoting the reason.
3. The AI restates the reason directly (the mock skips the optional **clarification** question).
4. The AI posts a **restated intended correction and a correction plan**, then asks *Approve correction plan* (yes/no).
5. *No* → AI asks "What should change in the correction plan?" and returns to step 4 with the added input.
6. *Yes* → the AI redoes the work: affected documents become AI-locked/Not Ready, are revised (new version, `changedInRound`), and stage verification is re-run.
7. A new review round is posted with `changesSinceLastRound` and `changedDocumentIds` highlighted. Its checks run again before Approve turns on.

Approval of a stage review completes the stage; the next stage starts automatically ("Stage N completed. K work products approved. The next stage has started automatically.").

## 4. Stage 4 — Architecture

Architecture follows Org Brain's ISO workflow: its deliverable is a **document**, the Software Design (architecture, screens, interaction notes), reviewed on the stage's review card like any other stage's documents.

- The AI writes the Software Design, posts its verification, then the stage review card. The document opens from the card, from the message reference or from the Deliverables tab.
- Changes are requested on the card with *Request revision* and a reason; the AI restates the correction, proposes a plan and posts a new round (see §3). There is no free-text composer, no component selection and no prototype.
- The stage has no Preview tab (tabs: Deliverables). Previews start at Build.

## 5. Stage 5 — Feature-issue plan

The AI splits the approved architecture into feature issues (one per component, in build order) and writes the Feature-Issue Plan. Its card shows, besides the document and the checks:

- **At a glance** (`Review.facts`): Validation, Feature issues (6), Components with an issue (4/4), Build order (ISS-001 → … → ISS-006), Hosting (UAT: Vercel preview · Release: Vercel production), Database (Neon Postgres, production and preview branches).
- **Feature issues** (`Review.featureIssues`): one row per issue with its id, title, component and requirement ids.
- Checks include *Hosting connection ready (Vercel)* and *Database connection ready (Neon)*.
- Above the buttons: "Approve creates the GitHub issues, then sets up hosting and the database."

After Approve (Slack ST-ISS-08) the conversation shows status lines: "GitHub issues created in <repo>: ISS-001 to ISS-006 (6).", "Hosting for `<app>`: UAT: Vercel preview deployments; release: Vercel production.", "Storage: Neon Postgres.", "A Neon database was created in Singapore (aws-ap-southeast-1), with a production branch for production and a preview branch for the previews." and, in the mock, that nothing was actually created. Then Build starts.

## 6. Preview (Build, UAT)

- Isolated iframe (see [service-contracts.md](service-contracts.md#preview-iframe-contract)). Toolbar: screen selector, current path, build label ("Verified build build-N"), refresh, full-width toggle (Esc exits), open in new tab.
- Before the first build: "Preparing first preview" ("A preview appears once the first build has been verified.").
- **Freshness (Build).** The application preview only ever shows the latest *verified* build. When a newer build is being implemented/verified, `PreviewInfo.newerBuildInProgress` shows "A newer build is being verified" above the frame while the previous verified build stays usable. The iframe reloads only when `PreviewInfo.url` changes (new build) or on explicit refresh, and keeps the current screen.
- The preview is view-only: components can't be selected. References in messages can still navigate to a screen and flash a component.

## 7. Stage 8 — UAT

The acceptance review lists every scenario with requirement id, status and evidence links:

| `UatScenarioStatus` | Pill | Notes |
|---|---|---|
| `passed` | Passed | Must have ≥1 evidence document (also a required deliverable of the review) |
| `failed` | Failed | |
| `not_tested` | Not Tested | Shown with `reason`; never counted as passed |

When a scenario cannot be executed (e.g. depends on a third-party system), the AI asks how acceptance should treat it (exclude with documented reason vs keep as Not Tested). If it stays Not Tested it is also listed under open items (due by Closure in the mock). Scenarios that failed and were fixed during the run are reported in the conversation.

## 8. Stage 9 — Release, and no credentials

Org Brain UI collects no secrets (owner decision, 10 Dec 2026; #32). The organization connects its hosting once, and Release deploys through that connection.

- The AI verifies the approved baselines against the release commit and writes the Release Notes (with the known limitations), the Software Configuration (hosting and release) and the Developer Setup Guide, then opens the review. Nothing is deployed before Approve.
- The card's **At a glance**: Delivery, Production deployment ("Starts when Release is approved (Vercel)"), Approved baselines verified (8/8), Files in the package, Known limitations. Above the buttons: "Approve starts the production deployment of the approved build."
- After Approve (Slack ST-REL-08): "Production deployment started for `<app>`: https://iso-<app>.vercel.app goes live when the build finishes." The production address is recorded for Closure. Then Closure starts.

## 9. Stage 10 — Closure

- The AI writes the Project Closure Report (approved baselines verified, handed-over items each with an owner, lessons learned citing findings) and opens the Closure card (`kind = "closure"`), titled "Closure approval". Its **At a glance** lists Approved baselines verified (9/9), Production (link), Handed-over items and Lessons learned.
- **PM only.** Only the PM may approve Closure (as in Slack; in the mock, members with the Project Lead role). Everyone else sees "You cannot approve this step. Who can: <PM>." and no buttons. Above the buttons: "Approve closes the project. Only the PM approves Closure."; the button reads *Approve and close the project*. Request revision and Reject work as on every card.
- After approval the project status becomes `finalizing` and the conversation shows a **Closing the project** card ("Recording the closure and publishing the ISO work products."). There is no progress dashboard.
- **Complete:** the card turns green (**Project closed**) with what's done ("All 10 steps approved, with N approvals recorded.", "Released to production. …"), what was delivered and where (Production link, both repositories, the released commit, the ISO documents, the CI check) and the next steps (run the project locally, read the release notes, continue development). The conversation adds "Closure approved · every step of this project is approved."; project status `completed` (badge *Complete*); all stages read-only, with the banners "Every step is approved and the project is closed. It is read-only." and "Nothing is waiting for anyone. The project is complete."
- **Fail:** card turns red ("Closing the project failed after automatic recovery. The factory administrator is responsible for investigating."); project status `failed`.

## 10. Project statuses

| `ProjectStatus` | Badge | Meaning / derived from |
|---|---|---|
| `running` | AI working (spinner) | AI executing, nothing waiting on humans |
| `waiting_for_human` | Waiting for input | Open question batch |
| `in_review` | In review | Pending review |
| `finalizing` | Closing the project (spinner) | Closure approved, recording the closure and publishing the ISO work products |
| `completed` | Complete | Terminal, read-only: every step approved and the project closed |
| `failed` | Failed | Automatic recovery exhausted; administrator responsible |
| `cancelled` | Cancelled | Terminal, read-only, never resumes |
| `rejected` | Rejected (red) | Terminal: a reviewer rejected a step; the pull request was closed and nothing was merged (§3). Read-only, never resumes, nothing waits on anyone |

## 11. Failure state

When automatic recovery is exhausted the backend sets `failed`, stops execution, closes open questions (`answered` → `locked`, `open` → `closed`), supersedes pending reviews, and posts a system status: "Execution stopped after automatic recovery was exhausted. The factory administrator is responsible for investigating this project." The workspace shows the failure banner. Capabilities are reduced to `project.view`, `settings.view`, `project.cancel` — the project can still be cancelled.

## 12. Cancellation

Settings → General → *Cancel project…* (capability `project.cancel`, project not completed/cancelled/rejected). The confirmation dialog requires typing the exact project name. Effects: execution stops, streaming messages are finalized, open questions closed / pending reviews superseded, status `cancelled`, system message "Project cancelled by <name>. Execution stopped. No repositories will be published. History and files are preserved read-only." Cancellation is irreversible.

## 13. Connection outage

`SystemService.getConnectionState / subscribeConnection` drives `ConnectionGate`. When `unavailable`, a blocking `alertdialog` overlay ("Connection lost … Reconnecting…") covers the app; the app underneath is `inert` and `aria-hidden` but stays mounted, so the last state is restored silently when the connection returns. Individual failed calls raise `unavailable` errors.

## 14. File locking and concurrency

- **AI locks.** `DocumentSummary.lockedByAi` while the AI drafts or revises a document: the tree shows a lock icon and *Not Ready*; the viewer shows "The AI is editing this file…" and no Edit button. Saving a locked document fails with `conflict`.
- **Optimistic concurrency.** Document saves send `baseVersion`; if the document changed meanwhile, the backend returns `conflict` and the viewer shows "This document changed since you opened it. Reload to see the latest version." Successful saves bump the version ("Saved as version N") and briefly set processing to Not Ready.
- **Completed stages.** Documents of completed stages are read-only ("completed-stage documents cannot be edited").
- **Duplicate input names.** Upload without strategy → `conflict` with `conflictId`; the UI asks *Replace existing* or *Keep both (rename new)* and retries with `strategy`. Rename/move/create into an existing name → `conflict`.
- **Ready / Not Ready.** Every uploaded or edited input/document goes through processing (`ProcessingState`); the UI shows the state wherever the file appears.

## 15. Unsaved changes

Document and input editors track dirty state (draft ≠ original) and show "● Unsaved changes"; leaving via link, Back/Forward or tab close asks for confirmation; *Discard changes* confirms too. The create wizard guards any entered setup data ("Leave setup? Your setup changes have not been saved."). Question answers are protected by draft autosave instead of a guard.

## 16. Project creation flow

| Step | Rules |
|---|---|
| Details | Name required; description optional |
| Members | At least one; creator pre-added; role per member from the organization role list |
| Repositories | Connect GitHub (GitHub App authorization). Select or create the application repository (private, empty, accessible) and the ISO repository, which must be named `<application-repo>-iso-29110-deliverables` (offered as a one-click *Create* if missing). Each selection shows validation checks; Next requires both to pass. Nothing is published during setup. |
| Inputs | Drag-and-drop or choose files / a folder (folder structure preserved); optional |
| Review folders | On first entry the AI proposes an organization once (`proposeOrganization`): existing folders are kept, loose top-level files are grouped. Users can create/rename/move/delete; all edits are staged until *Approve & Begin Stage 1*, which calls `ProjectService.create` and opens Stage 1. |
