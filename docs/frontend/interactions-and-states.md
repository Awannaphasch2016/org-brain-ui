# Interactions and States

## 1. AI–human protocol

- **The AI initiates.** Every conversation item is produced by the factory: text and status messages, question cards, review cards, stage-completion dividers, and the Stage 9 finalization card. Humans respond only through the controls inside those cards.
- **The conversation is read-only** for humans, with one exception: in the active Stage 4 (Design / Prototype) users with `design.instruct` get a composer for design instructions. Elsewhere a hint reads "The AI asks when it needs you. Answer questions and approvals in the cards below."
- **Streaming.** AI text messages arrive with `streaming: true` and grow until `streaming: false`; a caret is shown while streaming and a polite live region announces each finished AI message (first 160 characters). A "AI is working…" / "AI is writing…" indicator shows while the project is `running`/`finalizing` in the viewed stage or a message is streaming.
- **Scrolling.** The panel sticks to the bottom while the reader is at the bottom; otherwise a "New messages" pill appears.

### Message kinds

| `MessageKind` | Author | Rendering |
|---|---|---|
| `text` | ai | Markdown body + reference chips |
| `status` | ai | Compact one-line status with references |
| `status` | system | Highlighted (danger tone) notice — used for cancellation and failure |
| `question` | ai | `QuestionGroup` for `questionIds` (grouped card when >1 question or when `content` carries a group title) |
| `review` | ai | `ReviewCard` for `reviewId` |
| `completion` | ai | Green divider "Stage N completed. …" |
| `instruction` | user | Right-aligned bubble with queue status pill and attached component chips (Stage 4) |
| `finalization` | ai | `FinalizationCard` driven by `message.finalization` |

### References

Reference chips (`Reference.kind`) open the referenced item:

| Kind | `targetId` | Action |
|---|---|---|
| `document` | DocumentId | Full-width document viewer (`?from=` current view) |
| `input` | InputNodeId | Full-width input viewer |
| `preview` | Screen id | Switch to Preview tab and navigate the iframe to that screen |
| `code` | File path | Switch to Code tab and select that file |
| `external` | URL, or the token `settings:credentials` | New tab for URLs; `settings:credentials` → `/projects/:id/settings?section=credentials` |

## 2. Questions

### Types

| `QuestionType` | Input | Answer value |
|---|---|---|
| `free_text` | Textarea | `{ type: "free_text", text }` |
| `yes_no` | Two radio buttons + optional note | `{ type: "yes_no", value, note? }` |
| `single_choice` | Radio list with option descriptions + optional note | `{ type: "single_choice", optionId, note? }` |
| `multi_choice` | Checkbox list + optional note | `{ type: "multi_choice", optionIds, note? }` |

Optional card features: `explanation` and `references` (collapsible "Why am I asked this?"), `recommended` (AI suggestion with *Use suggested answer*), `allowAttachments`, `comparison` (side-by-side prototype vs specification), `groupId`/`groupTitle`.

Client-side validation: free text must be non-blank; choice types need a selection; multi-choice needs ≥1 option. The backend re-validates (`validation` with `fieldErrors.answer`) and the card shows the server message.

### Lifecycle

```
open ──submit──▶ answered ──AI resumes──▶ locked
  │                 │  ▲
  │                 └──┘ edit & resubmit (grace period)
  └──────────── closed (no longer relevant: project cancelled/failed/completed)
```

| Status | Card | Who can act |
|---|---|---|
| `open` | Answer form, "Awaiting answer" pill, draft autosave | Assignees with `question.answer` (not in historical view) |
| `answered` | Submitted answer, "Answered by …", "You can still edit it until the AI resumes", *Edit answer* | Assignees, until the backend locks it |
| `locked` | Answer with lock note "The AI resumed with this answer." | Nobody |
| `closed` | "No longer needs an answer." | Nobody |

Users who are not assignees see "Assigned to other project members."; assignees without the capability see the permission message.

**Grace period.** After all questions of a waiting batch are answered (and their attachments are Ready), the AI waits a short period before resuming; during that time answers stay `answered` and can be edited. When the AI resumes, the backend sets every question in the batch to `locked`. A submit that races the lock fails with `conflict` ("The AI has already resumed with this answer").

**Drafts.** Personal per-user drafts are restored on load (only for `open` questions the user can answer) and auto-saved 600 ms after each change (`QuestionService.saveDraft`); "Draft saved" is shown. A successful submit clears the draft server-side.

**Grouped questions.** When the AI asks several related questions at once they render as one group card with a title (e.g. "Design consistency check — 3 items"); each question is still answered and locked individually, but the AI resumes only when all of them are answered.

### Attachments

- Available when `allowAttachments` is true. Files are uploaded immediately via `ProjectInputService.uploadAnswerAttachment` into the root folder **Human Answer Attachments** (created on first use, system folder, cannot be renamed/moved/deleted).
- Each attachment shows *Not Ready* (spinner) or *Ready*; it can be removed from the answer before submitting.
- The AI does not resume while any attachment of the answered batch is Not Ready; the card says "The AI will continue once attachments finish processing." Because the question stays `answered` during that wait, the user can edit the answer and remove a file that never becomes Ready.

## 3. Reviews and approvals

A stage ends with a review card (`Review.kind = "stage"`); Stage 9 ends with the final handoff approval (`kind = "handoff"`).

Card content: round number and status, summary, *Changes since previous round* (re-review), deliverables to review with *Opened / Not opened yet* and *Changed* markers, UAT scenario table (Stage 7), verification results (pass / warning / fail / info with optional link), unresolved issues, approval policy text, eligible reviewers with each decision (simulated decisions tagged "simulated reviewer"), rejection reasons.

### Rules

| Rule | Enforcement |
|---|---|
| Must open every required deliverable before approving | Opening a document in the viewer calls `ApprovalService.recordDocumentOpened(projectId, documentId)`. The Approve button stays disabled with "Open every deliverable before approving (x of y opened)" until `ReviewerContext.openedDocumentIds` covers `requiredDocumentIds`. The backend rejects early approvals with `validation` (`fieldErrors.documents = "unopened"`). Rejecting does not require opening. |
| Who can decide | `ReviewerContext.canDecide` (backend: reviewer eligible, review pending, user has not decided, capability `stage.review`). Hidden in historical view. |
| Approval policy | `Review.policy` from the project contract: `all` (every eligible reviewer must approve) or `any` (one approval suffices). Any single rejection rejects the round. |
| One decision per reviewer per round | After deciding, "You approved/rejected this review." |

### Rejection → correction protocol

1. Reviewer clicks *Reject* and must enter a reason (dialog explains the next steps).
2. The AI posts that the review was rejected, quoting the reason.
3. The AI restates the reason directly (the mock skips the optional **clarification** question).
4. The AI posts a **restated intended correction and a correction plan**, then asks *Approve correction plan* (yes/no).
5. *No* → AI asks "What should change in the correction plan?" and returns to step 4 with the added input.
6. *Yes* → the AI redoes the work: affected documents become AI-locked/Not Ready, are revised (new version, `changedInRound`), and stage verification is re-run.
7. A new review round is posted with `changesSinceLastRound` and `changedDocumentIds` highlighted. Opened-document tracking starts over for the new round.

Approval of a stage review completes the stage; the next stage starts automatically ("Stage N completed. K work products approved. The next stage has started automatically.").

## 4. Stage 4 — design editing and consistency check

### Design instructions

- Composer is shown only when: viewing Stage 4, Stage 4 is the active stage, not historical, user has `design.instruct`, project not `failed`. It is replaced by "Design is in review…" while a review is pending.
- Users select components in the Preview (click; Ctrl/⌘/Shift-click for multi-select). The selection is kept across screens and appears as chips in the composer; it is what the next instruction is about, with no separate attach step. Removing a chip deselects the component; sending clears the selection. Instructions may also be sent with nothing selected. Ctrl/⌘+Enter sends.
- Each instruction is a user message with `componentRefs` and a queue status:

| `queueStatus` | Pill | Meaning |
|---|---|---|
| `queued` | Queued | Accepted, waiting for the AI (hint "The AI is busy. Your instruction will be queued." while the project is `running`) |
| `processing` | Processing | The AI is applying it |
| `done` | Applied | Finished; the AI replies with what changed and the new design build |
| `not_applied` | Not applied | The stage completed before the backend processed it; it was not applied |

While a design review is pending the composer is disabled (instructions can't be sent).

Instructions are processed one at a time in order. Attached-component chips on a sent instruction re-focus the preview on that component.

### Editing complete → consistency check

- While editing, the AI keeps an open yes/no question "Is design editing complete?". *No* keeps editing (the AI asks again); *Yes* triggers a consistency check of the prototype against the Requirements Specification and Software Design. The AI does not resume while instructions are still queued or processing.
- Discrepancies are posted as one **grouped** set of single-choice questions, each with a **side-by-side comparison**: prototype area (label, excerpt, *Show in preview* → navigates and flashes the component) next to the specification (section, excerpt, *Open specification*).
- Options per item: *Update the prototype to match the specification*, *Update the specification to match the prototype*, *Return to design editing*. For components changed by a human instruction the AI recommends keeping the human's decision (spec update) and states that the change came from the user's instruction — it does not override design decisions without asking.
- Outcome: prototype updates publish a new design build; specification updates append a "Design decisions confirmed by stakeholders" section to the Software Design; *Return to design editing* re-opens editing. Otherwise "Design consistency check passed" and the stage review is posted.

## 5. Preview (Stages 4, 5, 7)

- Isolated iframe (see [service-contracts.md](service-contracts.md#preview-iframe-contract)). Toolbar: screen selector, current path, build label ("Design build design-N" / "Verified build build-N"), refresh, full-width toggle (Esc exits), open in new tab.
- Before the first build: "Preparing first preview" (design: "The design prototype is being generated."; application: "A preview appears once the first build has been verified.").
- **Freshness (Stage 5).** The application preview only ever shows the latest *verified* build. When a newer build is being implemented/verified, `PreviewInfo.newerBuildInProgress` shows "A newer build is being verified" above the frame while the previous verified build stays usable. The iframe reloads only when `PreviewInfo.url` changes (new build) or on explicit refresh, and keeps the current screen.
- Component selection is enabled only for the design target in active Stage 4 with `design.instruct`.

## 6. Stage 7 — UAT

The acceptance review lists every scenario with requirement id, status and evidence links:

| `UatScenarioStatus` | Pill | Notes |
|---|---|---|
| `passed` | Passed | Must have ≥1 evidence document (also a required deliverable of the review) |
| `failed` | Failed | |
| `not_tested` | Not Tested | Shown with `reason`; never counted as passed |

When a scenario cannot be executed (e.g. depends on a third-party system), the AI asks how acceptance should treat it (exclude with documented reason vs keep as Not Tested). If it stays Not Tested it is also listed under unresolved issues. Scenarios that failed and were fixed during the run are reported in the conversation.

## 7. Stage 8 — credentials

- The AI names the required credentials (names only) and links to Settings → Credentials; it states it cannot create them or read their values.
- Settings → Credentials lists *Identified by the factory* requirements with Provided/Missing and an *Add credential* shortcut that pre-fills the name.
- Credential form: name (UPPER_SNAKE_CASE, `^[A-Z][A-Z0-9_]{1,63}$`), optional description, secret value (password field, `autocomplete="new-password"`). The form is unmounted when the dialog closes so the value never lingers in component state.
- Values are **write-only**: the UI shows "•••••••• Value set"; entries can have their value replaced or be deleted, never revealed.
- Per-target status (GitHub Actions, AWS Secrets Manager): `configured | pending | not_configured`; the list polls every 1.2 s while any target is pending.
- The AI then asks for confirmation ("Credentials have been added" / "Proceed without them and list them as handoff prerequisites"). If entries are still missing it lists them and asks again; deferring adds a warning to the stage review.

## 8. Stage 9 — handoff and finalization

- The handoff review (`kind = "handoff"`) is labelled "Final handoff approval"; the button reads *Approve handoff & publish* and notes that approval authorizes publication and the project completes only after publication and CI verification succeed. Nothing is published before that approval (repositories stay unpopulated; this is also stated in Settings → Repositories and the setup wizard).
- After approval the project status becomes `finalizing` and the conversation shows a **Finalizing Handoff** card ("Publishing both repositories and verifying GitHub Actions."). There is no progress dashboard.
- **Completed:** card turns green with links to both repositories, the handed-off commit SHA and the GitHub Actions verification link; project status `completed`; all stages read-only.
- **Fail:** card turns red ("Handoff verification failed after automatic recovery. The factory administrator is responsible for investigating."); project status `failed`.

## 9. Project statuses

| `ProjectStatus` | Badge | Meaning / derived from |
|---|---|---|
| `running` | AI working (spinner) | AI executing, nothing waiting on humans |
| `waiting_for_human` | Waiting for input | Open question batch (including Stage 4 editing) |
| `in_review` | In review | Pending review |
| `finalizing` | Finalizing handoff (spinner) | Handoff approved, publication + CI verification in progress |
| `completed` | Completed | Terminal, read-only |
| `failed` | Failed | Automatic recovery exhausted; administrator responsible |
| `cancelled` | Cancelled | Terminal, read-only, never resumes |

## 10. Failure state

When automatic recovery is exhausted the backend sets `failed`, stops execution, closes open questions (`answered` → `locked`, `open` → `closed`), supersedes pending reviews, and posts a system status: "Execution stopped after automatic recovery was exhausted. The factory administrator is responsible for investigating this project." The workspace shows the failure banner. Capabilities are reduced to `project.view`, `settings.view`, `project.cancel` — the project can still be cancelled.

## 11. Cancellation

Settings → General → *Cancel project…* (capability `project.cancel`, project not completed/cancelled). The confirmation dialog requires typing the exact project name. Effects: execution stops, streaming messages are finalized, open questions closed / pending reviews superseded, status `cancelled`, system message "Project cancelled by <name>. Execution stopped. No repositories will be published. History and files are preserved read-only." Cancellation is irreversible.

## 12. Connection outage

`SystemService.getConnectionState / subscribeConnection` drives `ConnectionGate`. When `unavailable`, a blocking `alertdialog` overlay ("Connection lost … Reconnecting…") covers the app; the app underneath is `inert` and `aria-hidden` but stays mounted, so the last state is restored silently when the connection returns. Individual failed calls raise `unavailable` errors.

## 13. File locking and concurrency

- **AI locks.** `DocumentSummary.lockedByAi` while the AI drafts or revises a document: the tree shows a lock icon and *Not Ready*; the viewer shows "The AI is editing this file…" and no Edit button. Saving a locked document fails with `conflict`.
- **Optimistic concurrency.** Document saves send `baseVersion`; if the document changed meanwhile, the backend returns `conflict` and the viewer shows "This document changed since you opened it. Reload to see the latest version." Successful saves bump the version ("Saved as version N") and briefly set processing to Not Ready.
- **Completed stages.** Documents of completed stages are read-only ("completed-stage documents cannot be edited").
- **Duplicate input names.** Upload without strategy → `conflict` with `conflictId`; the UI asks *Replace existing* or *Keep both (rename new)* and retries with `strategy`. Rename/move/create into an existing name → `conflict`.
- **Ready / Not Ready.** Every uploaded or edited input/document goes through processing (`ProcessingState`); the UI shows the state wherever the file appears.

## 14. Unsaved changes

Document and input editors track dirty state (draft ≠ original) and show "● Unsaved changes"; leaving via link, Back/Forward or tab close asks for confirmation; *Discard changes* confirms too. The create wizard guards any entered setup data ("Leave setup? Your setup changes have not been saved."). Question answers are protected by draft autosave instead of a guard.

## 15. Project creation flow

| Step | Rules |
|---|---|
| Details | Name required; description optional |
| Members | At least one; creator pre-added; role per member from the organization role list |
| Repositories | Connect GitHub (GitHub App authorization). Select or create the application repository (private, empty, accessible) and the ISO repository, which must be named `<application-repo>-iso-29110-deliverables` (offered as a one-click *Create* if missing). Each selection shows validation checks; Next requires both to pass. Nothing is published during setup. |
| Inputs | Drag-and-drop or choose files / a folder (folder structure preserved); optional |
| Review folders | On first entry the AI proposes an organization once (`proposeOrganization`): existing folders are kept, loose top-level files are grouped. Users can create/rename/move/delete; all edits are staged until *Approve & Begin Stage 1*, which calls `ProjectService.create` and opens Stage 1. |
