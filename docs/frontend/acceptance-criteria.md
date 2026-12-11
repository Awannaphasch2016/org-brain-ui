# Acceptance Criteria

Checklist of the product acceptance criteria as implemented by this frontend. "Verify" notes assume mock mode (`npm run dev`) with a fresh DB (`__wewebplus.reset()`); see [mock-behavior.md](mock-behavior.md) for the scripted run.

## 1. Product structure

- [ ] **Product name is "WeWebPlus"** everywhere (title, top bar, AI author "WeWebPlus AI"). *Verify:* browser tab title and top-bar logo.
- [ ] **Single organization.** *Verify:* account menu shows user + organization only; Members section says membership is managed by the organization administrator.
- [ ] **Invitation links** (`/invite/:token`): signed out shows "Sign in to accept" / "Create an account" and returns to the link after sign-in; signed in shows *Accept invitation* (never on load); success lands on `/` with "You've joined <organization>."; a used/expired/other person's link shows the closed message. *Verify:* Settings → Members → Copy invitation link, open it → Accept joins; the same link again → closed message; `/invite/not-a-real-token` → closed message (#50).
- [ ] **Admin invite actions** in Settings → Members, only with `org.manage`: *Copy invitation link* (optional job role, URL + Copy + "Expires <date>") and, with Slack, *Send sign-in links to Slack members* ("Sent to <n> members.", skipped list). *Verify:* as `u_nida` both show; with `orgAdmins: []` in the mock store neither shows.
- [ ] **Approvals per step** (D6, #24) in Settings → Approvals: a steps × members grid with role-locked ticks (Closure: PM only; SRS: not for developers) and each step's policy (All / Any one). Only the Project Lead (`project.manage`) can save; no step, approved ones included, can be left with nobody, and a waiting card follows the change: its reviewers and policy are read again, only approvals from people still named count, and it is never decided by the change itself (the next Approve by a named approver finishes it; nothing is added to the timeline). Fits at 390 px (the grid scrolls sideways inside its card). *Verify:* untick everyone on TOR → "Nobody approves 1. TOR…" and Save is off; tick Ploy on Build, set UAT to Any one, Save, reload → kept; Closure (PM only, one approver) shows "Any one", locked, because "All" needs two or more approvers. On a waiting card whose step needs All and has two or more approvers, the card reads "Approvals: n of m · all must approve" (GT-05), counting only current approvers.
- [ ] **Home lists the user's projects** with status, current stage, 10-step progress and pending count. *Verify:* `/` shows the sample project card.
- [ ] **Waiting on You** lists questions and approvals across projects, split Unanswered/Answered, with the unanswered count in the top bar. *Verify:* during any question batch, `/waiting` shows the items and the badge count.
- [ ] **Project workspace = conversation + contextual tabs**; tabs per stage match `StageView.tabs`. *Verify:* Stage 1 (TOR) shows only Deliverables; Stage 4 (Architecture) and Stage 5 (Feature-issue plan) show only Deliverables; Stage 6 (Build) Preview + Code + Deliverables.
- [ ] **Org Brain's ten ISO steps in fixed order** (ISO-1): TOR, Project plan, Requirements (SRS), Architecture, Feature-issue plan, Build, Testing, User acceptance (UAT), Release, Closure; URLs use the backend's step keys (`/stages/tor` … `/stages/cls`); completed stages viewable read-only, future stages locked. *Verify:* the tracker shows ten pills labelled TOR, Plan, Requirements, Architecture, Issues, Build, Testing, UAT, Release, Closure; open a completed stage (history banner) and a locked stage URL (locked message).
- [ ] **Stages advance automatically** after approval. *Verify:* approve Stage 1 → completion divider and Stage 2 starts.
- [ ] **Project sidebar** ordered by recent access, searchable, collapsible to an icon rail with tooltips, shows pending indicators. *Verify:* create a second project, switch between them, collapse and hover.
- [ ] **Project setup** (#23): connections check, the ISO workflow, one TOR (text or one .md/.txt file, 1 MB), team with per-step approval ticks limited by job role, then the name (from the TOR) and Create; one repository made by the server. *Verify:* the connections step lists Slack, GitHub and Knowledge with a detail line, and advice on a failed one; `__wewebplus.setSetupConnection("github", false)` blocks setup until Check again after setting it back; a .pdf TOR is refused; Done is refused with nobody ticked for TOR; `failNextCreate()` then Try again makes one project.
- [ ] **Cancellation** is permanent, confirmed by typing the project name, and leaves the project read-only. *Verify:* Settings → General → Cancel project.
- [ ] **Scope**: the production deployment happens at Release, after its approval, and the UI never says it happened before. *Verify:* the Release card says the deployment "Starts when Release is approved"; after Approve, "Production deployment started for … goes live when the build finishes."; in the mock, "Mock mode: nothing was actually deployed."

## 2. Human interaction

- [ ] **AI initiates; no free-form chat** in any stage. *Verify:* the only free-text box is the reply composer (D4) on the current step; no design-instruction composer in Architecture; read-only hint visible.
- [ ] **Agent-run status line** (D3) under the current step's conversation, with Slack's wording: "<Step> started.", "<Step> running · stage k of n: …" with a progress bar and elapsed time, "<Step>: waiting for an answer below.", "<Step> may have stopped: no activity for 10 minutes." with *Check now*, "<Step> stopped with an error: <error>." with *Try again*, and "<Step> stopped before doing any work: …" with *Try again*. *Verify:* with the development helpers (`stallRun`, `failRun`, `stopRunBeforeStart`; mock-behavior.md) show each state; *Check now* answers in a toast and the line returns to running; *Try again* logs "<name> pressed Try again. The agent continues." and the line reads "<Step> started."; a member without `run.continue` (Observer) sees the same lines with "A project member who can continue the agent can press …" and no buttons.
- [ ] **Reply composer** (D4) at the bottom of the current step, for `run.reply` only (an Observer sees none). Enabled while the agent works ("The agent is working. A message you send now goes to it while it works."; the message goes to the running agent, as in Slack), waits for an answer, replied without a card, or may have stopped / failed (a reply continues it: "<name> replied. The agent continues."). Off with "This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card." while a card waits. If a Request revision did not reach the agent (ST-REV-01), the card and the composer say so, and a reply sends it again. Files: `.md .txt .csv .json`, ≤ 1 MB each, ≤ 5 per reply, as removable chips; anything else is refused before upload with a line naming the file and the reason; text is required. Enter sends, Shift+Enter adds a line. *Verify:* at the TOR questions, reply with two files: the reply shows both chips and the agent answers naming them; attach a `.pdf`, a file over 1 MB and a 6th file and read each message; answer the questions and see the composer go off when the card appears; while the agent works, send a message and see the agent answer it.
- [ ] **Question types** free text, yes/no, single choice, multi choice, with optional note, explanation, references, suggested answer. *Verify:* Stages 1–3 questions.
- [ ] **Answer lifecycle** open → answered (editable during grace) → locked; closed when no longer relevant. *Verify:* submit, quickly click *Edit answer* and resubmit; after ~3.5 s the lock note appears.
- [ ] **Drafts** auto-save per user and restore after reload. *Verify:* type a free-text answer, reload, text is restored ("Draft saved").
- [ ] **Attachments** go to the root "Human Answer Attachments" folder and the AI waits until they are Ready. *Verify:* attach a file to *Content migration volume*; check the TOR view's "Files attached to answers"; attach `corrupt.txt` and observe the AI keeps waiting.
- [ ] **Grouped questions** render as one card. *Verify:* Stage 1 (TOR) clarifying questions.
- [ ] **Deep links** from Waiting on You scroll to, focus and flash the exact card. *Verify:* click an item; focus ring + pulse on the card.
- [ ] **Approve is gated on checks and open items, not on opening documents** (D2); policy all/any shown; simulated co-reviewer clearly flagged. *Verify:* a new card shows "Checks running (x of y)" with Approve disabled, then Approve enables without opening any deliverable; no "Open every deliverable" text anywhere.
- [ ] **Three decisions** (D1): Approve, Request revision, Reject; the Project plan card has Reject draft in place of Reject, as in Slack. *Verify:* the Project plan card shows Approve, Request revision, Reject draft; other stages show Approve, Request revision, Reject.
- [ ] **Request revision protocol**: reason → clarification (if needed) → restated correction + plan → plan approval → redo → re-review with highlighted changes. *Verify:* Request revision on Stage 2 with "too short", follow the steps; round 2 shows *Changes since previous round* and *Changed* badges.
- [ ] **Reject draft** (Project plan): optional reason; the project continues and a new round follows with "The AI will draft the plan again."
- [ ] **Reject ends the project**: confirmation dialog with a required reason says nothing will be merged and there is no way back. *Verify:* after Reject, the badge reads *Rejected*, the stage tracker stops, the banner and the closing line "Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged." are shown, no card or question waits, Home shows *Rejected* and Waiting on You has nothing pending for it.
- [ ] **Stage 4 Architecture is a document reviewed on its card**: no preview, no design-instruction composer, no component selection (the reply composer, D4, is there as on every step). *Verify:* Stage 4 shows only Deliverables; the review card lists the Software Design, which opens full-width; *Request revision* asks for changes and Approve moves to Stage 5.
- [ ] **Stage 5 Feature-issue plan** (D9): the card lists the feature issues (ISS-001 … ISS-006 with component and requirements), the *At a glance* facts (Validation, Feature issues, Components with an issue, Build order, Hosting, Database), the hosting and database checks, and "Approve creates the GitHub issues, then sets up hosting and the database." *Verify:* approve it; status lines report the GitHub issues created, the hosting line, the storage line and the Neon database, then Build starts.

## 3. Documents

- [ ] **ISO deliverables and the TOR are separate** views in the Deliverables tab. *Verify:* toggle ISO Deliverables / TOR.
- [ ] **Representative ISO structure** consumed from `getStructure()` and flagged as representative. *Verify:* notice above the tree.
- [ ] **Full-width viewer/editor** with Markdown split preview, versioning, download, Back to the originating view. *Verify:* open a document from a review card, edit, save ("Saved as version N"), Back returns to the same stage/tab.
- [ ] **AI lock and Ready/Not Ready** states visible; locked documents not editable. *Verify:* while "Drafting …" is shown, open the document.
- [ ] **Completed-stage documents are read-only.** *Verify:* open a Stage 1 document during Stage 2.
- [ ] **Optimistic concurrency** conflict message. *Verify:* edit the same document in two tabs and save both.
- [ ] **TOR view** (ISO-4): `intake/tor-source.md` shown read-only with Download and Open; no upload, folders, rename or edit. *Verify:* the file page has no Edit or Replace.
- [ ] **Deleted files** show "File no longer available" from historical references. *Verify:* delete an input referenced in Stage 1 messages, click the reference.
- [ ] **Unsaved-change guards** on editors and the setup wizard (links, Back/Forward, tab close). *Verify:* edit, then click a stage pill → confirm dialog.

## 4. Preview and code

- [ ] **Isolated preview iframe** with typed postMessage contract and origin/source validation. *Verify:* `protocol.ts` / `runtime.html`; messages from other windows are ignored.
- [ ] **Screen navigation, refresh, full width (Esc exits), open in new tab.** *Verify:* Build (Stage 6) preview toolbar.
- [ ] **Build freshness**: only verified builds shown; "A newer build is being verified" while a newer build is in progress; current screen kept on update. *Verify:* watch build-1 → build-2 in Build.
- [ ] **UAT preview** shows the verified application. *Verify:* UAT (Stage 8) Preview tab.
- [ ] **Code is read-only** and references open the exact file. *Verify:* click the "ci.yml" reference in Release (Stage 9).

## 5. Release and Closure

- [ ] **Release** (D9): the card shows the Release Notes, the *At a glance* facts (Delivery, Production deployment, Approved baselines verified, Files in the package, Known limitations) and "Approve starts the production deployment of the approved build." *Verify:* approve it; "Production deployment started for … goes live when the build finishes.", then Closure starts.
- [ ] **Closure is approved by the PM only** (D9). *Verify:* the Closure card ("Closure approval") lists only the PM as reviewer; the PM sees *Approve and close the project* and "Approve closes the project. Only the PM approves Closure."; anyone else sees "You cannot approve this step. Who can: <PM>." and no buttons.
- [ ] **Closing the project → Complete** with the production link, repository links, released commit and CI link; mock states that no repositories were modified. *Verify:* approve Closure; the card reads *Project closed*, the conversation adds "Closure approved · every step of this project is approved.", the status badge reads *Complete*.
- [ ] **Closing → Fail** shows the failure card and failed status. *Verify:* `__wewebplus.failNextFinalization("prj_riverside")` before approving Closure.
- [ ] **Completed project is read-only.** *Verify:* banners, no actionable controls, capabilities reduced; the banner also says "Nothing is waiting for anyone. The project is complete." (D10).
- [ ] **Every waiting card says who can act (D10).** *Verify:* as Nida, a pending review card says "You can approve this step."; as Ploy (contributor), "You cannot approve this step. Who can: Nida Srisuk, Arthit Wongsa."; an open question says "You can answer this question." to an assignee and "You cannot answer this question. Who can: <names>." to others. No /help command.
- [ ] **Closed and replaced cards (D8).** *Verify:* with `raceNextDecision(id, "replaced")` set, Approve is refused with "This card is no longer open: it was decided, or a newer card replaced it. Nothing was recorded. Use the newest card." and *Go to the newest card* scrolls to the new card and highlights it; the old card shows *Superseded* and "Replaced by a newer card."; with `"decided"` the refusal has no link until a newer card exists.
- [ ] **A double click decides once (D8).** *Verify:* double-click Approve; one decision is recorded (one entry in the reviewer list, no closed-card toast).

## 6. Technical architecture

- [ ] **UI depends only on service contracts**; adapters selected by `NEXT_PUBLIC_WEWEBPLUS_ADAPTER`. *Verify:* no component imports `services/mock` or `services/http` (`grep -r "services/mock" src/components` is empty).
- [ ] **Uniform `ServiceError` codes** (validation, permission, not_found, conflict, unavailable). *Verify:* `src/services/errors.ts`; both adapters throw it.
- [ ] **Backend-computed capabilities**; no role-name checks in UI; terminal projects return read-only capabilities. *Verify:* `useProject().can` is the only gate; cancel the project and observe actions disappear.
- [ ] **Live updates via subscriptions** (SSE in http adapter). *Verify:* open the same project in two tabs; answers appear in both.
- [ ] **Mock persistence and resumability**: refresh mid-stream resumes. *Verify:* reload while the AI is writing.
- [ ] **Failure state** and **connection-outage screen**. *Verify:* `__wewebplus.simulateFailure("prj_riverside")`, `__wewebplus.simulateOutage(5000)`.
- [ ] **Build succeeds.** *Verify:* `npm run build`.

## 7. Visual quality

- [ ] Consistent light theme from design tokens in `globals.css`; status colours consistent (badges, sidebar dots, review/verification icons).
- [ ] Loading, empty and error states on every data view (`LoadingState`, `EmptyState`, `ErrorState`).
- [ ] Previous data kept during reloads (no flicker) — `useLive`.
- [ ] Fixed-width workspace panel (600 px, 720 px at 2xl) with optional full-width preview; long names truncate.
*Verify:* walk through all screens at 1280 px and 1920 px widths.

## 8. Localization

- [ ] **English and Thai** with typed dictionaries; Thai must match the English shape (compile-time). *Verify:* switch language in the top bar; `npx tsc --noEmit` fails if a key is missing.
- [ ] Language persists across reloads (`wewebplus.locale`) and sets `<html lang>`.
- [ ] Dates and relative times localized (`th-TH` / `en-GB`). *Verify:* message timestamps' tooltips.
- [ ] Noto Sans Thai font for Thai text.
- Note: AI-generated content (messages, questions, documents) comes from the backend in its own language and is not translated by the UI.

## 9. Accessibility

- [ ] Skip link to `#main`; landmark regions (`header`, `nav`, `main`, `aside`, labelled sections).
- [ ] Keyboard access to everything; visible focus ring (`:focus-visible`); tree views with `role="tree"` and Move actions as keyboard alternative to drag-and-drop.
- [ ] Live regions: finished AI messages announced politely; status messages use `role="status"`; errors use `role="alert"`.
- [ ] Form fields labelled; invalid fields with `aria-invalid` and described errors.
- [ ] Dialogs (Radix) trap focus; connection screen is an `alertdialog` and makes the app `inert`.
- [ ] Wizard moves focus to each step heading; deep-linked cards receive focus.
- [ ] Icon-only buttons have `aria-label`s and tooltips; collapsed sidebar items expose full name, status and pending count.
- [ ] `prefers-reduced-motion` disables animations (spinners, flash).
*Verify:* keyboard-only walkthrough of answering a question, approving a review and editing a document; screen-reader spot check of the conversation.
