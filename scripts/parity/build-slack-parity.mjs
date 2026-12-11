// Builds docs/frontend/slack-parity.{json,md}: the Slack app's ISO workflow
// (docs/reference/iso-slack-state-transitions.json) mapped to Org Brain UI.
// Usage: node scripts/parity/build-slack-parity.mjs [iso.json] [outDir]
import fs from "node:fs";
import path from "node:path";

const [, , slackPath = "docs/reference/iso-slack-state-transitions.json", outDir = "docs/frontend"] = process.argv;
const slack = JSON.parse(fs.readFileSync(slackPath, "utf8"));

const DECISION = "Org Brain UI implements Org Brain's ISO workflow (owner, 10 Dec; #15), with Org Brain's ten ISO steps as its stages (ISO-1, #27)";

// ---------------------------------------------------------------------------
// Discrepancies between Org Brain UI today and the Slack logic.
// ---------------------------------------------------------------------------
const discrepancies = [
  { id: "D1", title: "Three decisions, not two", ids: ["GT-04", "GT-07", "GT-08", "TR-GT-03", "TR-GT-07", "TR-GT-08", "PH-R", "ST-*-07", "TR-*-09", "ST-PLN-08", "TR-L0-R01…R09"],
    slack: "Approve; Request revision (reason; the agent revises the same pull request and a new card follows); Reject (reason; the pull request is closed and the project stops at PH-R, with no way back). On the Project plan, Reject draft closes the pull request without stopping the project (ST-PLN-08).",
    web: "Approve; Request revision (reason required; the AI revises and a new round follows); Reject behind a confirmation dialog (reason required; \"Nothing will be merged, and there is no way back\"), after which the card and project show Rejected, the stage tracker stops and the conversation ends with \"Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged.\" The Project plan card has Reject draft (reason required; the AI drafts the plan again in a new round) in place of Reject. Contract: ApprovalService.requestRevision, reject, rejectDraft; ReviewStatus revision_requested, draft_rejected, rejected; ProjectStatus rejected.",
    proposal: "Rename the web's Reject to Request revision, keeping its behaviour. Add a separate Reject that ends the project, behind a confirmation dialog that says nothing will be merged and there is no way back. Contract: ApprovalService.requestRevision(reviewId, reason) and reject(reviewId, reason); ReviewStatus gains revision_requested; ProjectStatus gains rejected.",
    action: "Done (#19)." },
  { id: "D2", title: "What gates Approve", ids: ["GT-01", "GT-03", "TR-GT-01", "TR-GT-02", "TR-X-06", "TR-X-19"],
    slack: "Approve is disabled while the mandatory checks run (\"Checks running x of y\") and absent when one fails. A failed check sends the card back to the agent automatically, at most twice. The server refuses a forced Approve, and refuses Approve while open items are due by the gate (TR-X-19).",
    web: "Approve is gated by the server-computed Review.approveBlockedBy: disabled with \"Checks running (x of y)\" while checks run; hidden with \"A check failed: <name>. The card goes back to the AI to fix it.\" when one fails (sent back automatically, at most twice per step); disabled with \"Open items due by this step: n\" and the items listed while open items are due. A forced Approve is refused (not_ready). The document-opened rule was dropped.",
    proposal: "Gate Approve on the checks and on open items, as Slack does, through a server-computed ReviewerContext.approveBlockedBy (checks_running | checks_failed | open_items, each with details); today's Review.unresolvedIssues becomes the open-items list. Keep the document-opened rule only if the owner wants it on both channels; otherwise drop it, since parity means the same guards.",
    action: "Done (#20)." },
  { id: "D3", title: "Agent runs have no stalled, failed or retry states", ids: ["AR-04", "AR-05", "AR-08", "TR-AR-05", "TR-AR-06", "TR-AR-07", "TR-AR-08", "TR-AR-12", "TR-AR-13"],
    slack: "A run with no activity for 10 minutes shows \"may have stopped\" with Check now; a failed turn shows the error with Try again; a run that can't tell its project stops before doing anything, with Try again.",
    web: "An agent-run status line under the current step's conversation (RunStatusLine), from AgentRun and the run.updated event, with Slack's wording: \"<Step> started.\"; \"<Step> running · stage k of n: <what it is doing>\" with a progress bar and the elapsed time; \"<Step>: waiting for an answer below.\"; \"<Step> may have stopped: no activity for 10 minutes.\" with Check now; \"<Step> stopped with an error: <error>.\" with Try again; \"<Step> stopped before doing any work: its session could not tell which project and workflow it is for, and the AI does not guess. Nothing was changed.\" with Try again. Check now and Try again need run.continue; others see the state without the buttons. Check now answers in a toast; Try again logs \"<name> pressed Try again. The agent continues.\" and starts a new run. Contract: RunService.getCurrent / checkNow / retry (Org Brain's runs/check and runs/retry).",
    proposal: "An AgentRun status line in the conversation, with the same states (starting, running with stage k of n and elapsed time, waiting for an answer, may have stopped, failed, stopped before starting) and Check now / Try again buttons gated by a thread.reply-equivalent capability (run.continue). Contract: AgentRun type, a run.updated event, and RunService.checkNow / retry.",
    action: "Done (#21) in the mock. Org Brain's project-view run should also carry the session id, progress, last activity and error (web-api.md §2, proposed)." },
  { id: "D4", title: "No way to reply to the agent", ids: ["AR-06", "TR-AR-04", "TR-AR-11", "TR-TM-01", "TR-X-18"],
    slack: "Members reply in the thread: a typed answer to a question, an instruction after a reply without a card, \"continue\". While an approval card waits, a typed message is held and the person is told privately to use the card.",
    web: "A conversation composer at the bottom of the current step (ReplyComposer), for members with run.reply. Enabled while the agent works (the message goes to the running agent, as in Slack: \"The agent is working. A message you send now goes to it while it works.\"), waits for an answer, replied without a card, or may have stopped, failed or stopped before starting; a reply continues the run (Slack's \"continue\"). While an approval card waits it is off with \"This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card.\" Every reply can carry .md, .txt, .csv or .json files (UTF-8, at most 1 MB each and 5 per reply), shown as removable chips; anything else is refused before upload with a message naming the file and the reason. Sent replies show their files in the timeline. Enter sends, Shift+Enter adds a line; a reply needs text.",
    proposal: "A conversation composer, gated by run.reply, that is enabled while an agent run is waiting or has replied without a card. While an approval card waits, the composer is disabled with the reason shown, instead of accepting a message and then holding it. That's the same rule, enforced before the person types rather than after.",
    action: "Done (#22) in the mock. ReplyService.send posts { text, files: { name, text }[] } to /web/projects/:id/replies (web-api.md §4)." },
  { id: "D5", title: "Setup is a different process", ids: ["SU-00", "SU-01", "SU-02", "SU-03", "SU-04", "SU-05", "SU-06", "SU-07", "SU-08", "SU-09", "SU-10", "SU-11", "SU-12", "SU-13"],
    slack: "Five persisted, shared steps: connections check, workflow choice, brief (text or one .md/.txt file of at most 1 MB), team with per-step approvers limited by role, then name and Create. Org Brain creates one repository. Anyone with project.create can continue someone else's setup.",
    web: "Org Brain's five steps (#23): connections (Slack, GitHub and Knowledge, with each line's detail and advice, and Check again), the ISO workflow, one TOR (pasted, or one .md/.txt file of at most 1 MB), the team with per-step approval ticks limited by job role, then the name (from the TOR's title) and Create. With the http adapter these are steps of Org Brain's setup object (/web/setups), the same one Slack uses; Try again re-sends Create on the same setup. The web has no list to continue someone else's setup yet (TR-SU-27).",
    proposal: "Add a \"Continue a setup\" list from GET /web/setups, so a setup someone started in Slack or another browser can be finished on the web (TR-SU-27).",
    action: "Done (#23) in the mock: SetupService.checkConnections (GET /web/setup/connections) and POST /web/projects { name, workflow, tor, team[].approverFor, idempotencyKey } (web-api.md §6). The project's Inputs are a read-only TOR view (ISO-4)." },
  { id: "D6", title: "Approvers are per project, not per step", ids: ["TR-X-04", "TR-X-05", "TR-X-07", "TR-X-14"],
    slack: "Each step has named approvers. The organization limits roles per step (Closure: PM only; Requirements (SRS): not Dev). Setup refuses Done while nobody may approve the first step.",
    web: "Setup ticks the steps each member approves (#23), limited by job role, and those ticks decide each step's eligible reviewers. Settings → Approvals (#24) shows a steps × members grid with the same role-locked ticks and each step's policy (All or Any one); the Project Lead (project.manage) saves it, and no step, done ones included, can be left with nobody (a done step can open again). A waiting card follows the change as in Slack: only approvals from people still named count, and the change never decides it; the next Approve does.",
    proposal: "Review.eligibleReviewerIds and ReviewerContext.canDecide already let the server decide per step, so the card needs no change. Setup and Settings need a per-step approvers editor with role-locked ticks, and the policy moves per step.",
    action: "Done (#23, #24) in the mock: ProjectMember.approverFor decides each step's eligible reviewers; Project.stagePolicies holds each step's policy; PUT /web/projects/:id/approvals edits both (web-api.md §6)." },
  { id: "D7", title: "No project.create permission", ids: ["TR-SU-01", "TR-SU-03", "TR-X-01"],
    slack: "Only roles the organization allows (PM by default) may start or continue a setup.",
    web: "CurrentSession.capabilities carries project.create (and org.manage). Without project.create, Home replaces Create project with the reason (\"Your role can't start projects. Project managers can by default; ask an organization admin if you need to.\"), the sidebar hides its + button and /projects/new shows \"You can't start a project\" with Back to projects. The server still refuses ProjectService.create with permission.",
    proposal: "An organization-level capability list on CurrentSession (project.create, org.manage) so New project is hidden or explained, with the server still refusing.",
    action: "Done (#25) in the mock. Org Brain's /web/session should send project.create from the organization's allowed roles (PM by default)." },
  { id: "D8", title: "Stale and closed cards", ids: ["GT-09", "GT-10", "TR-GT-09", "TR-X-16", "TR-X-17", "TR-X-08"],
    slack: "A press on a card whose pull request moved replaces the card. A press on a decided, replaced or unknown card is refused with \"This card is no longer open… Use the newest card\". A repeated decision is recorded once.",
    web: "A decision on a card that is no longer open is refused with conflict reason card_closed (decided or closed) or card_replaced (a newer card replaced it), shown as \"This card is no longer open. Use the newest card.\" with a \"Go to the newest card\" action (from newestCardId) that scrolls to the card and highlights it. A replaced card shows Superseded and \"Replaced by a newer card.\" with the same link (Review.replacedById). Every decision press sends one idempotency key (Idempotency-Key header and body); a repeated key returns the earlier result, so a double click is recorded once.",
    proposal: "A conflict reason code (card_closed | card_replaced) with Slack's wording, a link that scrolls to the newest card, and an idempotency key on every decision.",
    action: "Done (#26)." },
  { id: "D9", title: "Steps the web has no stage for (see ISO-1)", ids: ["PH-ISS", "PH-REL", "PH-CLS", "ST-ISS-*", "ST-REL-*", "ST-CLS-*"],
    slack: "Feature-issue plan (GitHub issues, then hosting and database set up), Release (release notes, then the production deployment) and Closure (PM only, closes the project) are steps with their own cards.",
    web: "The web follows the ten ISO steps. Feature-issue plan: the card lists the feature issues (ISS-001 …) with Validation, Feature issues, Components with an issue, Build order, Hosting and Database facts; after Approve, status lines report the GitHub issues created, the hosting line, the storage line and the Neon database. Release: the card shows the Release Notes, the facts (Delivery, Production deployment, Approved baselines verified, Files in the package, Known limitations) and \"Approve starts the production deployment of the approved build.\"; after Approve, \"Production deployment started for <id>: <url> goes live when the build finishes.\" Closure: only the PM may approve (\"Approve and close the project\"); approving closes the project, and a completed project says \"Nothing is waiting for anyone. The project is complete.\" CI/CD and Developer Handoff are gone; the scope statement no longer rules out a production release.",
    proposal: "Follows ISO-1. The shared card and agent-run components render these steps.",
    action: "Done (#27)." },
  { id: "D10", title: "Help is private messages in Slack", ids: ["TR-HP-01", "TR-HP-02", "TR-HP-03", "TR-HP-04", "TR-HP-05", "TR-HP-06"],
    slack: "/help answers privately with the step, who may continue or approve, and what happens next.",
    web: "No help command on the web (owner's decision). Every card that waits for a person says whether you can act and who can: \"You can approve this step.\" or \"You cannot approve this step. Who can: <names>.\" on review cards, \"You can answer this question.\" or \"You cannot answer this question. Who can: <names>.\" on question cards. A completed project says \"Nothing is waiting for anyone. The project is complete.\"",
    proposal: "No help command on the web. Put the same facts where they apply: a line on every card saying whether you can act and who can; and a \"nothing waits for anyone\" line on a completed project.",
    action: "Done (#28)." },
  { id: "D11", title: "No recording step after Approve", ids: ["ST-*-05", "ST-*-06", "TR-*-08"],
    slack: "After Approve, Org Brain merges the step's pull request, then a recording pull request marks the step approved in project.yaml. The next step starts only when that merges. If its check fails within 5 minutes, the step shows \"recording blocked\" and nothing starts.",
    web: "After Approve the step stays active while the approval is recorded: the approved card says \"Recording the approval… <next step> starts when it is recorded.\" (Closure: \"The project closes when it is recorded.\") and the project's status is \"Recording the approval\". The next step starts only when recording finishes. If recording is blocked, the card says \"Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here.\", a status line says the same, and nothing starts. From Org Brain's project view: step state recording / recording_blocked with blockedReason (StageState.recording).",
    proposal: "A stage substate recording | recording_blocked on StageView, shown on the approved card (\"Recording the baseline…\" / \"Recording blocked: CI <state>\"), with the stage tracker advancing only when recording completes.",
    action: "Done (#29)." },
  { id: "D12", title: "No defect-fix loop from Testing back to Build", ids: ["TR-L0-13", "ST-TST-09", "TR-TST-12", "TR-TST-13", "ST-BLD-09", "TR-BLD-11"],
    slack: "Approving Testing while the report has open major or critical code defects records Build and Testing as needs-review and starts a defect-fix build; Testing runs again after it.",
    web: "The Testing card lists open code defects. With an open major or critical one its button reads \"Approve with open defects\" and the card says Build and Testing will be recorded as needs review and a defect-fix build starts; once approved it says \"Approved with open defects; a fix build runs next.\" Build becomes current again (tracker \"Build · round 2\", run status line \"Defect-fix build (round 2)\") and Testing shows needs review; the defect-fix build posts a new Build card (round 2), then Testing runs again (round 2). Earlier rounds stay in the conversation, read-only. From Org Brain's project view: step state needs_review and round (StageState.needsReview, StageState.round).",
    proposal: "Allow a completed stage to re-open as a new round (StageView.round, with the earlier rounds kept read-only), and show the loop on the stage tracker (Build → Testing again).",
    action: "Done (#30)." },
  ...[
    ["ISO-1", "Steps", "Ten steps, each an agent run ending in an approval card: TOR, Project plan, Requirements (SRS), Architecture, Feature-issue plan, Build, Testing, UAT, Release, Closure.", "The same ten steps, keyed as the backend keys them (tor, plan, srs, arc, iss, bld, tst, uat, rel, cls), each ending in an approval card. The stage tracker's short labels: TOR, Plan, Requirements, Architecture, Issues, Build, Testing, UAT, Release, Closure.", "Done (#27)."],
    ["ISO-2", "Design step", "Architecture is a document; a change is Request revision on its card.", "Architecture / Design is a document reviewed on its card; Request revision asks for changes. The prototype, preview and design instructions were removed.", "Done (#31)."],
    ["ISO-3", "Repositories", "One repository per project, created by Org Brain through its GitHub App.", "One repository per project, made by the server at Create (#23). Settings shows it as the project repository; projects made before keep their two.", "Done (#23)."],
    ["ISO-4", "Input", "The terms of reference: text or one .md/.txt file.", "One TOR given at setup (pasted, or one .md/.txt file of at most 1 MB), kept unchanged as intake/tor-source.md. The Deliverables tab's TOR view shows it read-only with Download; files attached to answers are listed below it. No folder upload, AI organizing or file manager.", "Done (#23)."],
    ["ISO-5", "Credentials", "No credentials store; hosting is connected by the organization.", "No credentials store; Release uses the organization's hosting connection.", "Done (#32)."],
    ["ISO-6", "Previews", "A preview deployment per Build, used by the readiness checks and UAT.", "One preview deployment per verified Build (build-1, build-2, …). Build, Testing and UAT have a Preview tab that shows the latest verified build, with a selector for earlier builds. Testing and UAT messages cite the build they run against.", "Done (#33)."],
  ].map(([id, title, slack, web, done]) => ({ id, title, ids: [], slack, web,
    proposal: "Follow Org Brain.", action: done ?? "Owner decided (10 Dec): follow Org Brain." })),
];

// ---------------------------------------------------------------------------
// Mapping per ID. status: mapped | partial | missing | server-only
// ---------------------------------------------------------------------------
const C = {
  review: "Conversation timeline → review card (src/components/conversation/review-card.tsx)",
  question: "Conversation timeline → question card (question-card.tsx)",
  status: "Conversation timeline → status message (message-item.tsx)",
  run: "Conversation timeline → agent-run status line (run-status-line.tsx)",
  composer: "Conversation composer (reply-composer.tsx)",
  toast: "Toast (sonner)",
  wizard: "New project wizard (create-project-wizard.tsx)",
};
const m = {};
const set = (id, status, element, interaction, feedback, discrepancy, reason) =>
  (m[id] = { status, element, interaction, feedback, ...(discrepancy && { discrepancy }), ...(reason && { reason }) });

// Shared: approval card
set("GT-01", "mapped", C.review, "—", "Approve disabled with \"Checks running (x of y)\"; a spinner per running check");
set("GT-02", "mapped", C.review, "Approve, Request revision, Reject buttons", "Card with enabled Approve (three decisions since D1, #19)");
set("GT-03", "mapped", C.review, "—", "Approve hidden; \"A check failed: <name>. The card goes back to the AI to fix it.\"");
set("GT-04", "mapped", "Reason dialog (review-card.tsx DecisionDialog)", "Request revision or Reject dialog with a required reason; Cancel", "Inline error \"A reason is required.\" when the reason is empty");
set("GT-05", "mapped", C.review, "Approve, Request revision, Reject", "\"Approvals: n of m · all must approve\" when the step's rule is All and it has two or more approvers; each approver's line shows Approved or Pending. Only current approvers count (CD-045)");
set("GT-06", "mapped", C.review, "—", "Status badge Approved; reviewer list shows who approved; buttons removed");
set("GT-07", "mapped", C.review, "—", "Status badge Revision requested with the reason; a new round follows");
set("GT-08", "mapped", C.review, "—", "Status badge Rejected with the reason and \"The pull request was closed; nothing was merged.\"; no buttons");
set("GT-09", "mapped", C.review, "—", "New card below with \"This card replaces an earlier one: people added commits after it.\"; the old card shows Superseded and \"Replaced by a newer card.\" with \"Go to the newest card\"");
set("GT-10", "mapped", C.toast, "Any decision on a closed card", "\"This card is no longer open. Use the newest card.\" with \"Go to the newest card\" (scrolls to it and highlights it); nothing recorded");
set("TR-GT-01", "mapped", C.review, "review.updated event", "Checks pass; Approve becomes enabled");
set("TR-GT-02", "mapped", C.review, "review.updated event", "Approve hidden with \"A check failed: <name>\"; the card goes back to the AI automatically, at most twice");
set("TR-GT-03", "mapped", C.review, "Click Request revision or Reject", "Reason dialog opens (Reject: the confirmation dialog)");
set("TR-GT-04", "mapped", "Reason dialog", "Cancel", "Dialog closes; buttons unchanged");
set("TR-GT-05", "mapped", C.review, "Click Approve", "Card shows Approved; the next stage starts and the stage tracker moves");
set("TR-GT-06", "mapped", C.review, "Click Approve (policy all, not last)", "Your decision shown; others pending");
set("TR-GT-07", "mapped", "Reason dialog", "Submit the reason (Request revision)", "Card Revision requested with the reason; a new round follows");
set("TR-GT-08", "mapped", "Reject confirmation dialog", "Submit the reason (Reject and stop project)", "Card and project Rejected; nothing merged");
set("TR-GT-09", "mapped", C.review, "Click on a card whose pull request moved", "Refused (card_replaced): \"This card is no longer open. Use the newest card.\" with \"Go to the newest card\"; the new card replaces it; nothing decided");

// Shared: agent run
set("AR-01", "mapped", C.run, "—", "\"<Step> started.\"");
set("AR-02", "mapped", C.run, "—", "\"<Step> running · stage k of n: …\" with a progress bar and the elapsed time");
set("AR-03", "mapped", C.question, "Choose an option or type the answer, then Submit", "Card shows Answered; Waiting on You lists it until answered");
set("AR-04", "mapped", C.run, "Check now, or a reply in the composer", "\"<Step> may have stopped: no activity for 10 minutes.\" with the last activity and Check now; a reply continues the run");
set("AR-05", "mapped", C.run, "Try again, or a reply in the composer", "\"<Step> stopped with an error: <error>.\" with Try again; the project status is unchanged; a reply starts a new run");
set("AR-06", "mapped", C.composer, "Reply in the composer with an instruction (or \"continue\"), with files", "The agent's reply in the timeline, no status line; the composer reads \"The agent replied without a card. Send an instruction, or \"continue\", to go on.\"");
set("AR-07", "mapped", C.review, "The card's buttons", "Review card appears; Waiting on You lists it for its reviewers");
set("AR-08", "mapped", C.run, "Try again, or a reply in the composer", "\"<Step> stopped before doing any work: … Nothing was changed.\" with Try again; a reply starts a new run");
set("TR-AR-01", "mapped", C.run, "run.updated event", "The line changes from started to running in place");
set("TR-AR-02", "mapped", C.question, "question.updated event", "Question card appears; Waiting on You count rises");
set("TR-AR-03", "mapped", C.question, "Choose an option, Submit", "Card shows the answer; the run continues");
set("TR-AR-04", "mapped", C.question, "Type in the card's answer field (free text or note), Submit", "Card shows the answer", undefined, "The web takes typed answers in the card. A reply in the composer while a question waits reaches the agent too; it answers and asks for the card's answer");
set("TR-AR-05", "mapped", C.run, "run.updated event", "\"<Step> may have stopped: no activity for 10 minutes.\" with Check now");
set("TR-AR-06", "mapped", C.run, "Check now (run.continue)", "Toast with what the check found; the line is back to running");
set("TR-AR-07", "mapped", C.run, "run.updated event", "\"<Step> stopped with an error: <error>.\" with Try again");
set("TR-AR-08", "mapped", C.run, "Try again (run.continue)", "\"<name> pressed Try again. The agent continues.\" in the conversation; a new run: \"<Step> started.\", then running");
set("TR-AR-09", "mapped", C.status, "message.created event", "The agent's reply in the timeline");
set("TR-AR-10", "mapped", C.review, "review.updated event", "Review card appears");
set("TR-AR-11", "mapped", C.composer, "Send an instruction (Enter or Send), with files", "The reply with its file chips in the timeline; a new run starts and the agent answers");
set("TR-AR-12", "mapped", C.run, "run.updated event", "\"<Step> stopped before doing any work: …\" with Try again");
set("TR-AR-13", "mapped", C.run, "Try again (run.continue)", "\"<name> pressed Try again. The agent continues.\"; a new run starts and continues");

// Setup
// Setup (D5, #23): the wizard follows Org Brain's five steps.
const SU = {
  "SU-00": ["Home page", "Create project", "Home's Create project starts a setup (the web has no menu card)"],
  "SU-01": [C.wizard + " → Connections", "—", "\"Checking the connections…\" while GET /web/setup/connections runs"],
  "SU-02": [C.wizard + " → Connections", "Check again", "The connection that is not ready is marked \"Not connected\"; \"Setup can't continue until both are connected…\"; Next is off"],
  "SU-03": [C.wizard + " → Workflow", "Choose ISO/IEC 29110 workflow", "One workflow card; Next is off until it is chosen"],
  "SU-04": [C.wizard + " → Terms of reference", "Paste the TOR, or Upload a file", "Text box and file button (one .md or .txt of at most 1 MB)"],
  "SU-05": [C.wizard + " → Terms of reference", "Clear and give another, or Next", "The TOR's title, source (file name or pasted text), size and first lines"],
  "SU-06": [C.wizard + " → Terms of reference", "Give another", "The reason: \"Only a .md or .txt file can be used.\", \"Upload one file only.\" or \"The TOR is over 1 MB.\""],
  "SU-07": [C.wizard + " → Team and approvals", "Add member, Approvals, Done", "Each member with their job role, project role and \"Approves n of 10 steps\"; the starter can't be removed"],
  "SU-08": [C.wizard + " → Approvals dialog", "Tick the steps; Save or Cancel", "Ten ticks; those the job role doesn't allow are off with the reason (\"PM only\", \"Not for developers\")"],
  "SU-09": [C.wizard + " → Name and create", "Create project, Change name", "Workflow, TOR and team summary; the name suggested from the TOR's title"],
  "SU-10": [C.wizard + " → Name and create", "Save the name, or Cancel", "Name field with its problem (required, over 80 characters, taken)"],
  "SU-11": [C.wizard + " → Name and create", "—", "\"Creating the project and its repository…\""],
  "SU-12": [C.wizard + " → Name and create", "Try again", "\"The project couldn't be created. Nothing was made; try again.\""],
  "SU-13": ["Project page", "—", "\"<name> created\"; the project opens at its TOR step, which starts"],
};
for (const [id, [where, action, shows]] of Object.entries(SU)) set(id, "mapped", where, action, shows);
const TRSU = {
  "TR-SU-01": [C.wizard, "Create project (Home)", "Setup opens and checks the connections. Only people with project.create see Create project; the server refuses the rest (D7)"],
  "TR-SU-02": ["Home page", "—", "Home shows Create project (the web's menu)"],
  "TR-SU-03": [C.wizard, "Create project (Home)", "Setup opens and checks the connections (project.create required, D7)"],
  "TR-SU-04": [C.wizard, "Next", "Both connected: Next goes to Workflow"],
  "TR-SU-05": [C.wizard, "—", "GitHub or hosting not connected: the blocked note with Check again", undefined, "Slack also checks Slack and the knowledge connection; the web checks what web setup needs (GitHub and hosting)"],
  "TR-SU-06": [C.wizard, "Check again", "Connections checked again"],
  "TR-SU-07": [C.wizard, "Choose the workflow", "The card shows the choice"],
  "TR-SU-08": [C.wizard, "Next with ISO chosen", "\"Workflow: ISO. It has 10 approval steps.\"; the TOR step follows"],
  "TR-SU-09": [C.wizard, "Use this text, or upload one .md/.txt file", "TOR received: title, source and first lines"],
  "TR-SU-10": [C.wizard, "Upload a refused file (not .md/.txt, several, over 1 MB, not UTF-8)", "The reason; nothing is kept"],
  "TR-SU-11": [C.wizard, "Clear and give another", "Back to the empty TOR step"],
  "TR-SU-12": [C.wizard, "Next", "The TOR is used; the name will come from its title"],
  "TR-SU-13": [C.wizard, "Approvals on a member", "The member's approvals dialog with role-limited ticks"],
  "TR-SU-14": [C.wizard, "Tick or untick a step", "Dialog redrawn (nothing kept until Save)"],
  "TR-SU-15": [C.wizard, "Save, or Add member", "The member listed with \"Approves n of 10 steps\"; the ticks go to Create as team[].approverFor"],
  "TR-SU-16": [C.wizard, "Remove, or Cancel", "The member removed (not the starter), or the ticks unchanged"],
  "TR-SU-17": [C.wizard, "Done", "Without anyone ticked for TOR: \"Someone must approve the first step (TOR)…\"; otherwise the name is suggested from the TOR (a taken name gets a number)"],
  "TR-SU-18": [C.wizard, "Change name", "Name field"],
  "TR-SU-19": [C.wizard, "Save a valid name, or Cancel", "The name shown"],
  "TR-SU-20": [C.wizard, "Enter an invalid name", "The problem under the field; Save is off"],
  "TR-SU-21": [C.wizard, "Create project", "Creating; POST /web/projects with one idempotency key for the setup"],
  "TR-SU-22": [C.wizard, "—", "One private repository made; project.yaml, intake/tor-source.md and the register committed; the project opens at TOR"],
  "TR-SU-23": [C.wizard, "—", "The failure note; Create becomes Try again"],
  "TR-SU-24": [C.wizard, "Try again", "Same key, so the server returns the same project, never a second"],
  "TR-SU-26": [C.wizard, "Create project with a name taken meanwhile", "\"… was taken while you were setting up, so nothing was created. It is now …\"; the server's free name is used"],
  "TR-SU-27": [C.wizard, "—", "—", "D5", "The web has no list yet to continue a setup started elsewhere (GET /web/setups)"],
  "TR-SU-25": [C.wizard, "Cancel setup (every step)", "\"Setup cancelled. Nothing was created.\"; Home"],
  "TR-SU-28": [C.wizard, "Cancel setup (every step)", "\"Setup cancelled. Nothing was created.\"; Home"],
};
for (const [id, [where, action, shows, tag, note]] of Object.entries(TRSU)) set(id, tag ? "partial" : "mapped", where, action, shows, tag, note);

// Help and typed messages
set("TR-HP-01", "mapped", "Home page and Waiting on You", "Open the app", "Projects, your role in each and what waits for you", undefined, "No /help on the web (D10): the facts are on the screens");
set("TR-HP-02", "mapped", C.wizard, "—", "The step is shown in the wizard; only the person who started it continues it", undefined, "No /help on the web (D10). The wizard stores nothing before Create, so nobody else can continue it (D5)");
set("TR-HP-03", "mapped", C.review, "—", "\"You can approve this step.\" or \"You cannot approve this step. Who can: <names>.\" on the card; the stage tracker shows the step", undefined, "No /help on the web (D10)");
set("TR-HP-04", "mapped", "Conversation timeline and stage tracker", "—", "The stage tracker shows the step; the agent-run status line under the conversation; question cards say \"You can answer this question.\" or \"You cannot answer this question. Who can: <names>.\"", undefined, "No /help on the web (D10)");
set("TR-HP-05", "mapped", "Project page (completed)", "—", "Banner: \"Nothing is waiting for anyone. The project is complete.\"", undefined, "No /help on the web (D10)");
set("TR-HP-06", "mapped", "Home page", "—", "Home explains how to start a project; nothing is created", undefined, "No top-level mention on the web");
set("TR-TM-01", "mapped", C.composer, "Type a message, Enter", "While the agent works: sent to the running agent (\"The agent is working. A message you send now goes to it while it works.\"); while it waits, replied or stopped: sent to the agent; while a card waits: composer off with the reason", undefined, "Logging in the decision log is server-side (#60)");

// Refused actions
set("TR-X-01", "mapped", "Create project button (Home, sidebar) and /projects/new", "—", "Without project.create: Home shows \"Your role can't start projects. Project managers can by default; ask an organization admin if you need to.\" instead of the button; the sidebar hides its + button; /projects/new shows \"You can't start a project\" with Back to projects; the server refuses create with permission");
set("TR-X-02", "server-only", "—", "—", "—", undefined, "No shared menu cards on the web: each person has their own screen");
set("TR-X-03", "mapped", C.wizard, "Second click on Create", "Create disabled while creating; the server refuses a duplicate", undefined, "Server-side idempotency still needed");
set("TR-X-04", "mapped", C.wizard + " (Team step) and Settings → Approvals", "Done / Save approvals", "\"Someone must approve the first step (TOR)…\" in setup; in Settings \"Nobody approves {steps}…\" and Save off; the server refuses (no_first_step_approver / no_approver)");
set("TR-X-05", "mapped", C.wizard + " (Team step) and Settings → Approvals", "—", "Locked tick with \"PM only\" (Closure) or \"Not for developers\" (SRS); the server refuses (approver_not_allowed)");
set("TR-X-06", "mapped", C.review, "—", "Approve disabled while checks run and hidden when one failed; the server refuses (not_ready)");
set("TR-X-07", "mapped", C.review, "—", "Decision buttons not shown (canDecide false); the server refuses");
set("TR-X-08", "mapped", C.review, "Double-click a decision", "Buttons disabled while sending; both presses send the same idempotency key, so the decision is recorded once");
set("TR-X-14", "mapped", C.review, "—", "Decision buttons not shown for non-PMs (canDecide false)");
set("TR-X-16", "mapped", C.toast, "Decision on a decided or replaced card", "Refused (card_closed / card_replaced): \"This card is no longer open. Use the newest card.\" with \"Go to the newest card\"; nothing recorded");
set("TR-X-17", "mapped", C.toast, "Decision on a card with no Org Brain record", "Refused (card_closed): \"This card is no longer open. Use the newest card.\"; nothing recorded", undefined, "Cards from before 9 Dec exist only in Slack; the web shows the same refusal if one is reached");
set("TR-X-19", "mapped", C.review, "Approve", "Approve disabled with \"Open items due by this step: n\" and the items listed; the server refuses (not_ready)");
set("TR-X-20", "partial", C.question, "—", "Only the assigned person can answer (Question.assigneeIds); others can't submit", undefined, "Slack takes another person's answer as input instead of refusing it. The assignee is the project's Project plan approver (agreed in #15)");
set("TR-X-18", "mapped", C.composer, "—", "Composer off while a card waits: \"This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card.\" The server's backstop is conflict reply_blocked_by_card (409 card_waiting)");

// ISO steps
const STEPS = {
  TOR: { stage: "tor", label: "TOR" },
  PLN: { stage: "plan", label: "Project plan" },
  SRS: { stage: "srs", label: "Requirements (SRS)" },
  ARC: { stage: "arc", label: "Architecture" },
  ISS: { stage: "iss", label: "Feature-issue plan" },
  BLD: { stage: "bld", label: "Build" },
  TST: { stage: "tst", label: "Testing" },
  UAT: { stage: "uat", label: "User acceptance (UAT)" },
  REL: { stage: "rel", label: "Release" },
  CLS: { stage: "cls", label: "Closure" },
};
const noStage = () => "No web stage for this step (ISO-1, D9)";
const where = (code) => (STEPS[code] ? `Stage ${STEPS[code].label} (/projects/:id/stages/${STEPS[code].stage})` : "—");
const stepRe = /^ST-([A-Z]+)-(\d\d)$/;
const core = {
  "01": ["mapped", C.run, "—", "Stage active; the agent-run status line (\"<Step> running · stage k of n: …\", bar and elapsed time) and the streaming reply"],
  "02": ["mapped", `${C.status} and ${C.composer}`, "Reply in the composer with what is missing", "The agent's reply explaining why no card was opened; the composer is on"],
  "03": ["mapped", C.review, "Approve, Request revision, Reject", "Review card with the deliverable and verification; Approve disabled while checks run, hidden when one fails, disabled while open items are due (D2)"],
  "04": ["mapped", C.review, "—", "Card Revision requested with the reason; the agent restates it with a correction plan, then a new round card follows with changes since the last round (D1)"],
  "05": ["mapped", C.review, "—", "Card Approved with \"Recording the approval… <next> starts when it is recorded.\"; the step stays active"],
  "06": ["mapped", C.review, "—", "\"Recording blocked: <reason>. Nothing starts until the approval is recorded; there is no retry from here.\" on the approved card, and a status line"],
  "07": ["mapped", C.review, "—", "Card Rejected; \"Rejected by <name>: “<reason>”. The pull request was closed; nothing was merged.\"; the project stops"],
};
for (const s of slack.states) {
  const mm = s.id.match(stepRe);
  if (!mm) continue;
  const [, code, n] = mm;
  if (!STEPS[code]) { set(s.id, "missing", "—", "—", "—", "D9", noStage()); continue; }
  const c = core[n];
  if (c && !(code === "PLN" && n === "07")) set(s.id, c[0], `${where(code)} → ${c[1]}`, c[2], c[3], c[4], STEPS[code].note);
}
set("ST-TOR-08", "mapped", `${where("TOR")} → ${C.run}`, "Try again, or a reply in the composer", "\"Terms of Reference stopped before doing any work: … Nothing was changed.\" with Try again (POST /runs/retry)", undefined, "Slack recovers by a mention in the thread; the web's reply in the composer does the same (#60)");
set("ST-REV-01", "mapped", C.review, "Reply in the composer", "Card Revision requested with \"The revision request was recorded, but it did not reach the agent. Reply below to send it again.\"; a status line says the same; the composer hint says a reply sends it again", undefined, "A card state, not a step (#60)");
set("ST-TOR-09", "mapped", `${where("TOR")} → ${C.question}`, "Choose an option or type the answer; Submit", "Question cards, grouped; Waiting on You lists them");
set("ST-PLN-07", "mapped", `${where("PLN")} → ${C.question}`, "The assigned approver answers", "Question card assigned to one person", undefined, "See TR-X-20 for answers from someone else");
set("ST-PLN-08", "mapped", `${where("PLN")} → ${C.review}`, "Reject draft (reason required)", "Card Draft rejected; \"The AI will draft the plan again.\" and a new round", undefined, "Slack posts nothing here and doesn't restart the planner (suspected gap on the Slack side); the web does what the decision intends");
set("ST-BLD-08", "mapped", `${where("BLD")} → ${C.review}`, "Decide on the card", "\"No independent review ran on this build: the checks below are the agent's own.\" on the card (Review.independentReview = false)", undefined, "#60");
set("ST-BLD-09", "mapped", `${where("BLD")} → ${C.run}`, "—", "\"Defect-fix build (round 2)\" on the run status line; tracker \"Build · round 2\"");
set("ST-TST-08", "mapped", `${where("TST")} → ${C.run}`, "—", "\"Testing running · stage 3 of 4: Waiting for browser verification, minute N of up to 30\" on the run status line (progress.label)", undefined, "Org Brain sends the wait in progress.label (#60)");
set("ST-TST-09", "mapped", `${where("TST")} → ${C.review}`, "—", "\"Approved with open defects; a fix build runs next.\" on the card; Testing shows needs review on the tracker");
set("ST-UAT-08", "mapped", `${where("UAT")} → ${C.question}`, "Type the walkthrough link and how to sign in (the method, and where the team keeps the account)", "Question card (free text) \"Walkthrough link and how to sign in\", which says \"Don't type a password, token or any other secret.\" (as in Slack since org-brain #424)");
set("ST-ISS-08", "mapped", `${where("ISS")} → ${C.status}`, "—", "Status lines after Approve: \"GitHub issues created in <repo>: ISS-001 to ISS-006\", \"Hosting for `<id>`: UAT: Vercel preview deployments; release: Vercel production.\", \"Storage: Neon Postgres.\", \"A Neon database was created in <region>, with a production branch for production and a preview branch for the previews.\"", undefined, "The mock doesn't simulate the failure line (\"The build's GitHub issues were not created: …\"); a real failure arrives as a status message");
set("ST-REL-08", "mapped", `${where("REL")} → ${C.status}`, "—", "Status line after Approve: \"Production deployment started for <id>: https://iso-<id>.vercel.app goes live when the build finishes.\"; the Closure card and the completed project show the production link", undefined, "The mock simulates the started deployment only; the no-project, not-connected and failed lines arrive as status messages");
set("ST-CLS-08", "mapped", `${where("CLS")} → ${C.question}`, "Type the production link; Submit", "Question card asking for the production link", undefined, "The mock records the link at Release, so its closure agent doesn't ask; a real question shows on the shared question card");

for (const t of slack.transitions) {
  if (m[t.id]) continue;
  const a = t.from.match(stepRe), b = t.to.match(stepRe);
  const code = a && b && a[1] !== b[1] ? b[1] : (a || b || [])[1];
  if (!code) continue;
  if (!STEPS[code]) { set(t.id, "missing", "—", "—", "—", "D9", noStage()); continue; }
  const k = a && b && a[1] === b[1] ? `${a[2]}>${b[2]}` : null;
  const W = where(code);
  const map = {
    "01>02": ["mapped", C.status, "message.created event", "The agent's reply; no status line; the composer is on"],
    "02>01": ["mapped", C.composer, "Reply to the agent, with files", "A new run starts; the agent answers"],
    "01>03": ["mapped", C.review, "review.updated event", "Review card appears; Waiting on You lists it for reviewers"],
    "03>04": ["mapped", C.review, "Request revision with a reason", "Card Revision requested with the reason; the revision goes to the agent (if it can't, ST-REV-01)"],
    "04>03": ["mapped", C.review, "review.updated event", "A new round card, with changes since the last round highlighted"],
    "03>05": ["mapped", C.review, "Approve", "Card Approved"],
    "05>06": ["mapped", C.review, "stage.updated event", "\"Recording blocked: <reason>\" on the card; nothing starts"],
    "03>07": ["mapped", "Reject confirmation dialog", "Reject with a reason, after confirming", "Project stops; nothing merged"],
  }[k];
  if (map) set(t.id, map[0], `${W} → ${map[1]}`, map[2], map[3], map[4], STEPS[code].note);
  else if ((a && a[2] === "05") || /^(SU-13|ST-ISS-08)$/.test(t.from))
    set(t.id, "mapped", `${W} → stage tracker`, "stage.updated event", "Once the approval is recorded, the stage becomes active and its run starts");
}
set("TR-TOR-10", "mapped", C.run, "run.updated event (state failed, reason workflow_unknown)", "\"Terms of Reference stopped before doing any work: … Nothing was changed.\" with Try again");
set("TR-TOR-11", "mapped", C.run, "Try again, or a reply in the composer", "\"Terms of Reference started.\"; the run starts");
set("TR-TOR-12", "mapped", C.question, "question.updated event", "Question card appears");
set("TR-TOR-13", "mapped", C.question, "Choose an option or type the answer; Submit", "Card shows the answer; the run continues");
set("TR-PLN-09", "mapped", "Reject draft dialog", "Reject draft (reason required)", "Card Draft rejected; a new draft round follows", undefined, "Slack doesn't restart the planner (suspected gap); the web does");
set("TR-PLN-10", "mapped", C.question, "question.updated event", "Question card assigned to the pinned approver");
set("TR-PLN-11", "mapped", C.question, "The assigned approver submits", "Card shows the answer; the run continues");
set("TR-BLD-10", "mapped", C.review, "review.updated event", "Card shows \"No independent review ran on this build: the checks below are the agent's own.\"");
set("TR-BLD-11", "mapped", C.review, "review.updated event", "Build card, round 2, with the fix listed under changes since the last round");
set("TR-TST-10", "mapped", C.run, "run.updated event", "Run status line \"… Waiting for browser verification, minute N of up to 30\" (progress.label)");
set("TR-TST-11", "mapped", C.review, "review.updated event", "Testing card appears with the verification result; a check still running shows \"Checks running (x of y)\"");
set("TR-TST-12", "mapped", C.review, "Approve with open defects", "\"Approved with open defects; a fix build runs next.\"");
set("TR-TST-13", "mapped", "Stage tracker", "stage.updated event", "Build active again (\"Build · round 2\"), Testing needs review");
set("TR-ISS-10", "mapped", `${where("ISS")} → ${C.status}`, "Approve on the Feature-issue plan card", "Status lines: GitHub issues created, hosting, storage and the Neon database; then Build starts");
set("TR-REL-10", "mapped", `${where("REL")} → ${C.status}`, "Approve on the Release card", "\"Production deployment started for <id>: <url> goes live when the build finishes.\"; then Closure starts");
set("TR-CLS-10", "mapped", C.question, "question.updated event", "Question card asking for the production link", undefined, "The mock records the link at Release and doesn't ask");
set("TR-CLS-11", "mapped", C.question, "Submit the answer", "Card shows the answer; the run continues");
set("TR-UAT-10", "mapped", C.question, "question.updated event", "Question card asking for the walkthrough link and sign-in");
set("TR-UAT-11", "mapped", C.question, "Submit the answer", "Card shows the answer; the run continues");

// Lifecycle
set("PH-0", "mapped", "Home page", "—", "No projects yet; New project");
set("PH-1", "mapped", C.wizard, "—", "Setup's five steps: connections, workflow, TOR, team and approvals, name and create");
for (const [code, ph] of Object.entries({ TOR: "PH-TOR", PLN: "PH-PLN", SRS: "PH-SRS", ARC: "PH-ARC", ISS: "PH-ISS", BLD: "PH-BLD", TST: "PH-TST", UAT: "PH-UAT", REL: "PH-REL", CLS: "PH-CLS" }))
  if (STEPS[code]) set(ph, STEPS[code].note ? "partial" : "mapped", `Stage tracker → ${STEPS[code].label}`, "—", "Active stage highlighted", STEPS[code].note ? "ISO-2" : undefined, STEPS[code].note);
  else set(ph, "missing", "Stage tracker", "—", "—", "D9", noStage());
set("PH-X", "mapped", C.wizard, "Cancel / leave", "Nothing is created");
set("PH-R", "mapped", "Project page", "—", "Status Rejected; banner \"This project was rejected. Nothing was merged.\"; the closing line; the stage tracker stops; project read-only");
set("PH-5", "mapped", "Project page (completed)", "—", "After Closure is approved: \"Closing the project\", then \"Project closed\" with the closure summary, \"Closure approved · every step of this project is approved.\", status Complete and the banner \"Nothing is waiting for anyone. The project is complete.\"");
for (const t of slack.transitions.filter((t) => t.id.startsWith("TR-L0-"))) {
  if (m[t.id]) continue;
  const to = m[t.to], from = m[t.from];
  if (/^TR-L0-R/.test(t.id)) {
    if (from && from.status !== "missing") set(t.id, "mapped", "Reject confirmation dialog", "Reject on the card", "Project Rejected; nothing merged; the project stops");
    else set(t.id, "missing", "Reject confirmation dialog", "Reject on the card", "Project stops", "D9", noStage());
  }
  else if (t.to === "PH-1") set(t.id, "mapped", C.wizard, "Create project", "Setup opens");
  else if (t.to === "PH-X") set(t.id, "mapped", C.wizard, "Cancel / leave", "Nothing is created");
  else if (t.id === "TR-L0-13") set(t.id, "mapped", "Stage tracker", "Approve with open defects on the Testing card", "Build active again for a fix round, then Testing again (round 2)");
  else if (to && from && to.status !== "missing" && from.status !== "missing") set(t.id, "mapped", "Stage tracker", "Approve on the card", "The next stage becomes active");
  else set(t.id, "missing", "Stage tracker", "—", "—", "D9", "One end of this transition has no web stage (ISO-1)");
}

// Everything else is missing.
for (const x of [...slack.states, ...slack.transitions])
  if (!m[x.id]) set(x.id, "missing", "—", "—", "—", undefined, "Not mapped yet");

// "mapped" describes the web today. A row whose match depends on a
// discrepancy the web hasn't implemented yet stays partial until it lands.
for (const r of Object.values(m))
  if (r.status === "mapped" && r.discrepancy) {
    r.status = "partial";
    r.reason ??= `Matches once ${r.discrepancy} is implemented`;
  }

// ---------------------------------------------------------------------------
const states = slack.states.map((s) => ({ id: s.id, name: s.name, workflows: s.workflows, web: m[s.id] }));
const transitions = slack.transitions.map((t) => ({
  id: t.id, from: t.from, to: t.to, kind: t.kind, trigger: t.trigger, actor: t.actor,
  ...(t.guards && { guards: t.guards }), ...(t.effects && { effects: t.effects }), ...(t.fail && { fail: t.fail }),
  web: m[t.id],
}));
const count = (list) => list.reduce((a, x) => ((a[x.web.status] = (a[x.web.status] || 0) + 1), a), {});
const out = {
  meta: {
    title: "Org Brain UI and the Slack app: the ISO workflow",
    source: "docs/reference/iso-slack-state-transitions.json (org-brain 6c31db7, via #17)",
    issue: "#15",
    statuses: {
      mapped: "Org Brain UI has an element with the same logic today (mock).",
      partial: "An element exists but the logic or feedback differs; see its discrepancy.",
      missing: "Nothing on the web yet; the reason says why.",
      "server-only": "Enforced inside Org Brain; nothing for the web to show.",
    },
    counts: { states: count(states), transitions: count(transitions) },
  },
  discrepancies,
  states,
  transitions,
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "slack-parity.json"), JSON.stringify(out, null, 2) + "\n");

// Markdown
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const lines = [];
lines.push(`# ${out.meta.title}`, "");
lines.push(
  "This maps every state and transition of the Slack app's ISO workflow to Org Brain UI, for issue #15. The IDs, triggers, actors, guards, effects and failure targets come unchanged from the Slack reference copy in [`docs/reference/iso-slack-state-transitions.md`](../reference/iso-slack-state-transitions.md). This file only adds the web side: which screen or control shows the state, the web interaction that triggers the transition, and how the person learns the outcome.",
  "",
  "Generated, with `slack-parity.json` beside it, by `node scripts/parity/build-slack-parity.mjs`. Edit the mapping in that script, not these files.",
  "",
  "## Status",
  "",
  "| Status | Meaning | States | Transitions |",
  "|---|---|---|---|",
);
for (const [k, v] of Object.entries(out.meta.statuses))
  lines.push(`| ${k} | ${v} | ${out.meta.counts.states[k] || 0} | ${out.meta.counts.transitions[k] || 0} |`);
lines.push(
  "",
  `${DECISION}. The web's stages are the ten ISO steps, keyed as the backend keys them: tor (TOR), plan (Project plan), srs (Requirements (SRS)), arc (Architecture), iss (Feature-issue plan), bld (Build), tst (Testing), uat (User acceptance (UAT)), rel (Release) and cls (Closure).`,
  "",
  "## Discrepancies",
  "",
);
for (const d of discrepancies) {
  lines.push(`### ${d.id}. ${d.title}`, "");
  lines.push(`- **Slack:** ${d.slack}`, `- **Org Brain UI today:** ${d.web}`, `- **Proposal:** ${d.proposal}`, `- **Next:** ${d.action}`, ...(d.ids.length ? [`- **IDs:** ${d.ids.map((i) => `\`${i}\``).join(", ")}`] : ["- **IDs:** the ISO workflow's own steps, mapped when its state model is shared"]), "");
}
for (const g of slack.groups) {
  lines.push(`## ${g.title}`, "");
  if (g.states.length) {
    lines.push("| State | Slack meaning | Org Brain UI element | Web action | What the person sees | Status |", "|---|---|---|---|---|---|");
    const seen = {};
    for (const id of g.states) {
      seen[id] = (seen[id] || 0) + 1;
      const s = states.filter((x) => x.id === id)[seen[id] - 1] || states.find((x) => x.id === id);
      const w = s.web;
      lines.push(`| \`${id}\` | ${esc(s.name)} | ${esc(w.element)} | ${esc(w.interaction)} | ${esc(w.feedback)} | ${w.status}${w.discrepancy ? ` (${w.discrepancy})` : ""}${w.reason ? `: ${esc(w.reason)}` : ""} |`);
    }
    lines.push("");
  }
  lines.push("| Transition | From → to | Kind | Web trigger | Outcome shown | Status |", "|---|---|---|---|---|---|");
  for (const id of g.transitions) {
    const t = transitions.find((x) => x.id === id);
    const w = t.web;
    lines.push(`| \`${id}\` | ${t.from} → ${t.to} | ${t.kind} | ${esc(w.interaction)} | ${esc(w.feedback)} | ${w.status}${w.discrepancy ? ` (${w.discrepancy})` : ""}${w.reason ? `: ${esc(w.reason)}` : ""} |`);
  }
  lines.push("");
}
fs.writeFileSync(path.join(outDir, "slack-parity.md"), lines.join("\n"));

// Checks
const missingIds = [...slack.states, ...slack.transitions].filter((x) => !m[x.id]).map((x) => x.id);
const extra = Object.keys(m).filter((id) => ![...slack.states, ...slack.transitions].some((x) => x.id === id));
console.log({ states: states.length, transitions: transitions.length, unmapped: missingIds, extra, counts: out.meta.counts });
