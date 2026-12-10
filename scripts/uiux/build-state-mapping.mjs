// Builds docs/frontend/slack-parity.{json,md} from the Slack reference
// model and the hand-written web mapping below.
// Usage: node scripts/uiux/build-state-mapping.mjs [slack.json] [outDir]
import fs from "node:fs";
import path from "node:path";

const [, , slackPath = "docs/reference/uiux-slack-state-transitions.json", outDir = "docs/frontend"] = process.argv;
const slack = JSON.parse(fs.readFileSync(slackPath, "utf8"));

const PENDING = "Not implemented: specific to the UI/UX workflows; Org Brain UI implements the ISO workflow";
const ISO_PENDING = "Mapped once Org Brain shares the ISO workflow's state model";
const DECISION = "Org Brain UI implements the ISO workflow, not UI/UX v1 or v2 (owner, 10 Dec; #15). The UI/UX-specific groups are listed so every ID appears, but are not implemented. The ISO workflow's own steps are mapped when Org Brain shares the ISO state model";

// ---------------------------------------------------------------------------
// Discrepancies between Org Brain UI today and the Slack logic.
// ---------------------------------------------------------------------------
const discrepancies = [
  { id: "D1", title: "Three decisions, not two", ids: ["GT-04", "GT-07", "GT-08", "TR-GT-03", "TR-GT-07", "TR-GT-08", "PH-R"],
    slack: "Approve; Request revision (reason; the agent revises the same pull request and a new card follows); Reject (reason; the pull request is closed and the project stops at PH-R, with no way back).",
    web: "Approve and Reject only. The web's Reject (reason required) means \"send back\": the AI revises and a new review round starts. There is no terminal reject and no PH-R state.",
    proposal: "Rename the web's Reject to Request revision, keeping its behaviour. Add a separate Reject that ends the project, behind a confirmation dialog that says nothing will be merged and there is no way back. Contract: ApprovalService.requestRevision(reviewId, reason) and reject(reviewId, reason); ReviewStatus gains revision_requested; ProjectStatus gains rejected.",
    action: "Raise as its own UI/UX issue (UI, contract and Figma change)." },
  { id: "D2", title: "What gates Approve", ids: ["GT-01", "GT-03", "TR-GT-01", "TR-GT-02", "TR-X-06"],
    slack: "Approve is disabled while the mandatory checks run (\"Checks running x of y\") and absent when one fails. A failed check sends the card back to the agent automatically, at most twice. The server refuses a forced Approve.",
    web: "Verification results are shown, but they don't gate Approve. Approve is gated on something Slack doesn't have: every required document has been opened.",
    proposal: "Gate Approve on the checks, as Slack does, through a server-computed ReviewerContext.approveBlockedBy (checks_running | checks_failed | documents_unopened). Keep the document-opened rule only if the owner wants it on both channels; otherwise drop it, since parity means the same guards.",
    action: "Ask the owner (keep or drop the document-opened rule); the contract change follows." },
  { id: "D3", title: "Agent runs have no stalled, failed or retry states", ids: ["AR-04", "AR-05", "AR-08", "TR-AR-05", "TR-AR-06", "TR-AR-07", "TR-AR-08", "TR-AR-12", "TR-AR-13"],
    slack: "A run with no activity for 10 minutes shows \"may have stopped\" with Check now; a failed turn shows the error with Try again; a run that can't tell its project stops before doing anything, with Try again.",
    web: "Only a project-wide status (running or failed). No per-run status, no Check now, no Try again.",
    proposal: "An AgentRun status line in the conversation, with the same states (starting, running with stage k of n and elapsed time, waiting for an answer, may have stopped, failed, stopped before starting) and Check now / Try again buttons gated by a thread.reply-equivalent capability (run.continue). Contract: AgentRun type, a run.updated event, and RunService.checkNow / retry.",
    action: "Fix in the UI once the contract is agreed in #16; the mock can simulate it before then." },
  { id: "D4", title: "No way to reply to the agent", ids: ["AR-06", "TR-AR-04", "TR-AR-11", "TR-TM-01", "TR-X-18"],
    slack: "Members reply in the thread: a typed answer to a question, an instruction after a reply without a card, \"continue\". While an approval card waits, a typed message is held and the person is told privately to use the card.",
    web: "Members can only answer structured question cards. The only free-text composer is the Stage 4 design-instruction composer.",
    proposal: "A conversation composer, gated by run.reply, that is enabled while an agent run is waiting or has replied without a card. While an approval card waits, the composer is disabled with the reason shown, instead of accepting a message and then holding it. That's the same rule, enforced before the person types rather than after.",
    action: "Fix in the UI once the contract is agreed in #16." },
  { id: "D5", title: "Setup is a different process", ids: ["SU-00", "SU-01", "SU-02", "SU-03", "SU-04", "SU-05", "SU-06", "SU-07", "SU-08", "SU-09", "SU-10", "SU-11", "SU-12", "SU-13"],
    slack: "Five persisted, shared steps: connections check, workflow choice, brief (text or one .md/.txt file of at most 1 MB), team with per-step approvers limited by role, then name and Create. Org Brain creates one repository. Anyone with project.create can continue someone else's setup.",
    web: "A five-step wizard that only exists in one browser until Create: details, members with a role, two repositories chosen by the person (application and ISO deliverables), an input file tree, then AI organization of the files. No connections check, no workflow choice, no per-step approvers.",
    proposal: "Rebuild the web wizard on Slack's steps once the owner decides the model: Connections (read-only check), Workflow, Brief, Team and approvals, Create. Keep it client-side until Create unless the owner wants a setup that several people continue (TR-SU-27). In that case setups need the persisted project_setups row through the API.",
    action: "Waits for the owner's decision; raised in #15." },
  { id: "D6", title: "Approvers are per project, not per step", ids: ["SU-07", "SU-08", "TR-SU-15", "TR-X-04", "TR-X-05", "TR-X-07", "TR-X-14"],
    slack: "Each step has named approvers. The organization limits roles per step (Closure: PM only; Requirements (SRS): not Dev). Setup refuses Done while nobody may approve the first step.",
    web: "One approval policy (all or any) per project, and a project-wide stage.review capability.",
    proposal: "Review.eligibleReviewerIds and ReviewerContext.canDecide already let the server decide per step, so the card needs no change. Setup and Settings need a per-step approvers editor with role-locked ticks, and the policy moves per step.",
    action: "Contract change; follows D5." },
  { id: "D7", title: "No project.create permission", ids: ["TR-SU-01", "TR-SU-03", "TR-X-01"],
    slack: "Only roles the organization allows (PM by default) may start or continue a setup.",
    web: "Everyone sees New project.",
    proposal: "An organization-level capability list on CurrentSession (project.create, org.manage) so New project is hidden or explained, with the server still refusing.",
    action: "Small contract and UI change; can be done now in the mock." },
  { id: "D8", title: "Stale and closed cards", ids: ["GT-09", "GT-10", "TR-GT-09", "TR-X-16", "TR-X-17", "TR-X-08"],
    slack: "A press on a card whose pull request moved replaces the card. A press on a decided, replaced or unknown card is refused with \"This card is no longer open… Use the newest card\". A repeated decision is recorded once.",
    web: "A superseded review shows as superseded. A decision on a closed review fails with the generic conflict toast \"This conflicts with the current state\". Repeats aren't de-duplicated by key.",
    proposal: "A conflict reason code (card_closed | card_replaced) with Slack's wording, a link that scrolls to the newest card, and an idempotency key on every decision.",
    action: "Fix in the UI with the contract work." },
  { id: "D9", title: "Release and Closure have no web stage (see ISO-1)", ids: ["RL-01", "RL-02", "RL-03", "RL-04", "RL-05", "RL-06", "CL-01", "CL-02", "CL-03", "CL-04", "CL-05", "CL-06"],
    slack: "Release is a design hand-over record (nothing is built or deployed). Closure verifies every earlier baseline, and only a PM approves it.",
    web: "The nine stages end with CI/CD and Developer Handoff, which do something different (credentials, publication). The shared card and agent-run components would render both steps, but no stage exists to hold them.",
    proposal: "Follows the owner's model decision.",
    action: "Waits for the owner's decision." },
  { id: "D10", title: "Help is private messages in Slack", ids: ["TR-HP-01", "TR-HP-02", "TR-HP-03", "TR-HP-04", "TR-HP-05", "TR-HP-06"],
    slack: "/help answers privately with the step, who may continue or approve, and what happens next.",
    web: "No help command. Screens show the stage and the reviewers, but not \"You cannot approve this step. Who can: …\".",
    proposal: "No help command on the web. Put the same facts where they apply: a line on every card saying whether you can act and who can; and a \"nothing waits for anyone\" line on a completed project.",
    action: "Fix in the UI (copy and one line per card)." },
  ...[
    ["ISO-1", "Steps", "Ten steps, each an agent run ending in an approval card: TOR, Project plan, Requirements (SRS), Architecture, Feature-issue plan, Build, Testing, UAT, Release, Closure.", "Nine stages: Intake, Planning, Requirements, Design, Implementation, Testing, UAT, CI/CD, Handoff. Missing: Feature-issue plan, Release, Closure. Web-only: CI/CD."],
    ["ISO-2", "Design step", "Architecture is a document; a change is Request revision on its card.", "Design is a prototype with a preview; people give instructions on selected components."],
    ["ISO-3", "Repositories", "One repository per project, created by Org Brain through its GitHub App.", "Two repositories chosen by the person: the application and `<app>-iso-29110-deliverables`."],
    ["ISO-4", "Input", "The terms of reference: text or one .md/.txt file.", "A folder tree of client files, organized by the AI."],
    ["ISO-5", "Credentials", "No credentials store; hosting is connected by the organization.", "Stage 8 collects deployment credentials."],
    ["ISO-6", "Previews", "A preview deployment per Build, used by the readiness checks and UAT.", "Previews in Design and Implementation."],
  ].map(([id, title, slack, web]) => ({ id, title, ids: [], slack, web,
    proposal: "Follow Org Brain (recommended to the owner in #15).", action: "Waits for the owner's decision." })),
];

// ---------------------------------------------------------------------------
// Mapping per ID. status: mapped | partial | missing | server-only
// ---------------------------------------------------------------------------
const C = {
  review: "Conversation timeline → review card (src/components/conversation/review-card.tsx)",
  question: "Conversation timeline → question card (question-card.tsx)",
  status: "Conversation timeline → status message (message-item.tsx)",
  run: "Conversation timeline → agent-run status line (new)",
  toast: "Toast (sonner)",
  wizard: "New project wizard (create-project-wizard.tsx)",
};
const m = {};
const set = (id, status, element, interaction, feedback, discrepancy, reason) =>
  (m[id] = { status, element, interaction, feedback, ...(discrepancy && { discrepancy }), ...(reason && { reason }) });

// Shared: approval card
set("GT-01", "missing", C.review, "—", "Approve disabled with \"Checks running (x of y)\"", "D2", "Checks don't gate Approve today");
set("GT-02", "mapped", C.review, "Approve, Request revision, Reject buttons", "Card with enabled Approve", "D1");
set("GT-03", "missing", C.review, "—", "\"Checks failed\" in place of Approve", "D2", "Failed checks don't block Approve today");
set("GT-04", "partial", "Reject dialog (review-card.tsx RejectDialog)", "Dialog with a required reason; Cancel", "Inline error when the reason is empty", "D1", "One dialog serves both revision and reject today");
set("GT-05", "partial", C.review, "Approve, Request revision, Reject", "Reviewer list with each decision; policy line \"all reviewers must approve\"", "D1", "No \"Approvals: n of m\" count");
set("GT-06", "mapped", C.review, "—", "Status badge Approved; reviewer list shows who approved; buttons removed");
set("GT-07", "partial", C.review, "—", "Status badge Rejected with the reason; a new round follows", "D1", "Called Rejected on the web");
set("GT-08", "missing", C.review, "—", "Closed card: rejected, nothing merged", "D1", "No terminal reject on the web");
set("GT-09", "partial", C.review, "—", "Superseded badge on the old card; a new round card below", "D8");
set("GT-10", "partial", C.toast, "Any decision on a closed card", "Generic conflict toast", "D8", "Needs Slack's wording and a link to the newest card");
set("TR-GT-01", "missing", C.review, "review.updated event", "Approve becomes enabled", "D2");
set("TR-GT-02", "missing", C.review, "review.updated event", "\"Checks failed\"", "D2");
set("TR-GT-03", "partial", C.review, "Click Request revision or Reject", "Reason dialog opens", "D1");
set("TR-GT-04", "mapped", "Reason dialog", "Cancel", "Dialog closes; buttons unchanged");
set("TR-GT-05", "mapped", C.review, "Click Approve", "Card shows Approved; the next stage starts and the stage tracker moves");
set("TR-GT-06", "mapped", C.review, "Click Approve (policy all, not last)", "Your decision shown; others pending");
set("TR-GT-07", "partial", "Reason dialog", "Submit reason", "Card closed with the reason; a new round follows", "D1");
set("TR-GT-08", "missing", "Reject dialog (new)", "Submit reason after confirming", "Project shows Rejected, nothing merged", "D1");
set("TR-GT-09", "partial", C.review, "Click on a card whose pull request moved", "Card replaced by a new round", "D8");

// Shared: agent run
set("AR-01", "partial", C.status, "—", "\"<Stage> started\" status message", "D3", "No per-run record; the project status carries it");
set("AR-02", "partial", C.status, "—", "Streaming message and the project's Running status", "D3", "No \"stage k of n\" or elapsed time");
set("AR-03", "mapped", C.question, "Choose an option or type the answer, then Submit", "Card shows Answered; Waiting on You lists it until answered");
set("AR-04", "missing", C.run, "Check now", "\"May have stopped\" line", "D3", "No liveness state on the web");
set("AR-05", "partial", C.run, "Try again", "Project status Failed", "D3", "No per-run error or Try again");
set("AR-06", "partial", C.status, "Reply in the composer", "The agent's reply", "D4", "No composer to reply with an instruction");
set("AR-07", "mapped", C.review, "The card's buttons", "Review card appears; Waiting on You lists it for its reviewers");
set("AR-08", "missing", C.run, "Try again", "\"Stopped before doing any work\"", "D3");
set("TR-AR-01", "partial", C.status, "message.delta / run.updated event", "Status updates in place", "D3");
set("TR-AR-02", "mapped", C.question, "question.updated event", "Question card appears; Waiting on You count rises");
set("TR-AR-03", "mapped", C.question, "Choose an option, Submit", "Card shows the answer; the run continues");
set("TR-AR-04", "mapped", C.question, "Type in the card's answer field (free text or note), Submit", "Card shows the answer", undefined, "The web takes typed answers in the card, not in a thread");
set("TR-AR-05", "missing", C.run, "run.updated event", "\"May have stopped\" with Check now", "D3");
set("TR-AR-06", "missing", C.run, "Check now", "Status back to running", "D3");
set("TR-AR-07", "partial", C.run, "run.updated event", "Project status Failed", "D3");
set("TR-AR-08", "missing", C.run, "Try again", "New status line; the run continues", "D3");
set("TR-AR-09", "mapped", C.status, "message.created event", "The agent's reply in the timeline");
set("TR-AR-10", "mapped", C.review, "review.updated event", "Review card appears");
set("TR-AR-11", "missing", "Conversation composer (new)", "Send an instruction", "Message appears; the run continues", "D4");
set("TR-AR-12", "missing", C.run, "run.updated event", "\"Stopped before doing any work\" with Try again", "D3");
set("TR-AR-13", "missing", C.run, "Try again", "Run continues", "D3");

// Setup
for (const s of slack.states.filter((s) => s.id.startsWith("SU-")))
  set(s.id, "missing", C.wizard, "—", "—", "D5", "The web wizard has different steps; rebuild after the model decision");
set("SU-09", "partial", C.wizard + " → Details step", "Name field", "Inline name errors (required, format, duplicate)", "D5");
set("SU-10", "partial", C.wizard + " → Details step", "Edit the name", "Inline name error", "D5");
set("SU-11", "partial", C.wizard, "Create (button disabled while creating)", "Spinner on Create", "D5");
set("SU-12", "partial", C.wizard, "Create again", "Error toast; the wizard keeps its data", "D5");
set("SU-13", "partial", "Project page", "—", "Redirect to the new project; stage 1 starts", "D5");
for (const t of slack.transitions.filter((t) => t.id.startsWith("TR-SU-")))
  set(t.id, "missing", C.wizard, "—", "—", "D5", "Follows the rebuilt setup");
set("TR-SU-20", "partial", C.wizard, "Enter an invalid name", "Inline name error", "D5");
set("TR-SU-21", "partial", C.wizard, "Create", "Create disabled while creating", "D5");
set("TR-SU-23", "partial", C.wizard, "—", "Error toast", "D5");
set("TR-SU-26", "partial", C.wizard, "Create with a taken name", "Inline \"duplicate\" name error (Slack suggests a new name instead)", "D5");
set("TR-SU-28", "mapped", C.wizard, "Cancel / leave the wizard", "Nothing is created (the wizard stores nothing before Create)");
set("TR-SU-25", "mapped", C.wizard, "Cancel / leave the wizard", "Nothing is created");

// Release, Closure
for (const id of ["RL-01", "CL-01"]) set(id, "partial", C.run, "Check now when stalled", "Agent-run status line", "D9", "No Release or Closure stage in the nine-stage model");
for (const id of ["RL-03", "CL-03"]) set(id, "partial", C.review, "Approve, Request revision, Reject", "Review card for the step", "D9", "No Release or Closure stage in the nine-stage model");
for (const id of ["RL-02", "CL-02"]) set(id, "partial", C.status, "Reply in the composer (CL-02)", "The agent's reply naming the reason", "D9");
for (const id of ["RL-04", "CL-04"]) set(id, "partial", C.review, "—", "Card closed with the revision reason", "D1");
for (const id of ["RL-05", "CL-05"]) set(id, "partial", C.review, "—", "Card Approved; next step starts", "D9");
for (const id of ["RL-06", "CL-06"]) set(id, "missing", C.review, "—", "Rejected, nothing merged", "D1");
for (const t of slack.transitions.filter((t) => /^TR-(RL|CL)-/.test(t.id)))
  if (!m[t.id]) set(t.id, "partial", t.to.startsWith("CL-01") || t.to === "PH-5" ? C.status : C.review, "As the shared card and run transitions", "As the shared card and run transitions", "D9");
for (const id of ["TR-RL-11", "TR-CL-11"]) set(id, "missing", "Reject dialog (new)", "Reject with a reason", "Rejected, nothing merged", "D1");

// Help and typed messages
set("TR-HP-01", "partial", "Home page and Waiting on You", "Open the app", "Projects and what waits for you", "D10");
set("TR-HP-02", "missing", C.wizard, "—", "\"Who may continue\" line on the setup step", "D10");
set("TR-HP-03", "partial", C.review, "—", "Reviewer list on the card; missing \"You cannot approve this step. Who can: …\"", "D10");
set("TR-HP-04", "partial", C.run, "—", "Stage tracker shows the step", "D10");
set("TR-HP-05", "missing", "Project page (completed)", "—", "\"Every step is approved; nothing waits for anyone\"", "D10");
set("TR-HP-06", "mapped", "Home page", "—", "Home explains how to start a project; nothing is created", undefined, "No top-level mention on the web");
set("TR-TM-01", "missing", "Conversation composer (new)", "Type a message", "While a card waits: composer disabled with the reason; while a run is active: sent to the agent", "D4");

// Refused actions
set("TR-X-01", "missing", "New project button", "—", "Hidden, or disabled with the reason; the server refuses", "D7");
set("TR-X-02", "server-only", "—", "—", "—", undefined, "No shared menu cards on the web: each person has their own screen");
set("TR-X-03", "mapped", C.wizard, "Second click on Create", "Create disabled while creating; the server refuses a duplicate", undefined, "Server-side idempotency still needed");
set("TR-X-04", "missing", C.wizard + " (Team step)", "Next", "Inline error: nobody may approve the first step", "D6");
set("TR-X-05", "missing", C.wizard + " (Team step)", "—", "Locked tick with \"PM only\"", "D6");
set("TR-X-06", "missing", C.review, "—", "Approve not offered until checks pass; the server refuses", "D2");
set("TR-X-07", "mapped", C.review, "—", "Decision buttons not shown (canDecide false); the server refuses", "D6");
set("TR-X-08", "partial", C.review, "Double-click a decision", "Buttons disabled while sending; no idempotency key", "D8");
set("TR-X-09", "server-only", "—", "—", "—", undefined, "Designer endpoint check, server to server");
set("TR-X-10", "server-only", "—", "—", "—", undefined, "Designer endpoint check, server to server");
set("TR-X-11", "missing", C.run, "Start the design again", "Button disabled while a run starts; the server refuses a second run", undefined, PENDING);
set("TR-X-12", "missing", C.review, "Request revision", "Refused with a reason while a design run is drawing", undefined, PENDING);
set("TR-X-13", "server-only", "—", "—", "—", undefined, "Gate chain rule inside Org Brain");
set("TR-X-14", "mapped", C.review, "—", "Decision buttons not shown for non-PMs (canDecide false)", "D6");
set("TR-X-15", "server-only", "—", "—", "—", undefined, "Agent behaviour; nothing for the web to show");
set("TR-X-16", "partial", C.toast, "Decision on a closed card", "Generic conflict toast", "D8");
set("TR-X-17", "server-only", "—", "—", "—", undefined, "Cards from before 9 Dec exist only in Slack");
set("TR-X-18", "missing", "Conversation composer (new)", "—", "Composer disabled while a card waits, with the reason", "D4");

// Everything workflow-specific waits for the owner's decision.
for (const x of [...slack.states, ...slack.transitions])
  if (!m[x.id]) set(x.id, "missing", "—", "—", "—", undefined, /^(TR-)?(PH|L0)-/.test(x.id) || x.id === "PH-R" ? ISO_PENDING : PENDING);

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
    title: "Org Brain UI and the Slack app: shared workflow logic",
    source: "docs/reference/uiux-slack-state-transitions.json (org-brain 261c2b5, via #17)",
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
  "This maps every state and transition in the Slack app's UI/UX state-transition file to Org Brain UI, for issue #15. The IDs, triggers, actors, guards, effects and failure targets come unchanged from the Slack reference copy in [`docs/reference/uiux-slack-state-transitions.md`](../reference/uiux-slack-state-transitions.md). This file only adds the web side: which screen or control shows the state, the web interaction that triggers the transition, and how the person learns the outcome.",
  "",
  "Generated, with `slack-parity.json` beside it, by `node scripts/uiux/build-state-mapping.mjs`. Edit the mapping in that script, not these files.",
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
  `${DECISION}. The shared groups (setup, approval cards, agent runs, Release, Closure, help, typed messages and refused actions) are used by the ISO workflow too, and are mapped in full.`,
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
    for (const id of g.states) {
      const s = states.find((x) => x.id === id);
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
