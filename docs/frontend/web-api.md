# Web API: request and response shapes Org Brain UI expects

Draft for #16. Org Brain builds these endpoints; Org Brain UI calls them from its own server (Next.js), never from the browser directly. Every request carries the user's Clerk session token in `Authorization: Bearer <token>`. Org Brain checks it against Clerk's public keys and maps it to its own user (org-brain #428).

The shapes below are the ones the web's service contracts (`src/services/contracts.ts`, `src/domain/types.ts`) need, updated for the owner's decisions of 10 Dec 2026: Org Brain's ten ISO steps, three decisions on a card (D1), Approve gated on checks and open items (D2), agent-run states (D3) and replies with files (D4). Where the backend plan in #16 differs from the earlier draft, the backend plan wins: state is derived, not stored; a decision names its card by pull request and head commit; history comes from `audit_events`; the live stream reads `run_messages` by `seq`. Sections 2 and 3 now show the shapes as built in org-brain (#37, #38).

Base address: `https://wewebplus-software-factory.vercel.app/eve/specification/v1`. Every path below is relative to it, so `GET /web/me` is `…/eve/specification/v1/web/me` (Org Brain agent, 10 Dec 2026; the routes answer there once org-brain #470 is merged).

Conventions:
- JSON, `camelCase` fields, ISO 8601 UTC timestamps.
- IDs are opaque strings. The web never parses them.
- Errors: HTTP status plus `{ "error": { "code", "message", "reason"?, "fieldErrors"? } }`. `code` is one of `validation` (400), `unauthenticated` (401), `permission` (403), `not_found` (404), `conflict` (409), `unavailable` (503). `reason` is a machine-readable code such as `card_closed`, `card_replaced`, `checks_running`, `checks_failed`, `open_items`, `reply_blocked_by_card`, `file_type`, `file_size`, `file_count`.

## 1. Session: `GET /web/me`

```ts
{
  user: { id: string; name: string; email: string; initials: string };
  organizations: { id: string; name: string; jobRole: "PM" | "SA" | "AE" | "Dev" }[];
  activeOrganizationId: string;
  capabilities: ("project.create" | "org.manage")[]; // organization level (D7)
}
```

Without `project.create` the web hides Create project (Home shows the reason, the sidebar hides its + button, `/projects/new` explains it). Send it for the roles the organization allows to start projects (PM by default, as in Slack). `POST /web/projects` must still refuse the rest with `403` (TR-X-01).

A signed-in Clerk user with no Org Brain user record gets `403` with `reason: "not_invited"`. The web shows "Ask your organization for an invitation".

## 2. Projects

### `GET /web/projects`

```ts
{
  projects: {
    id: string;
    name: string;
    description?: string;
    status: "setting_up" | "running" | "waiting_for_human" | "in_review" | "completed" | "rejected" | "failed" | "cancelled";
    currentStep: StepKey;
    pendingForMe: number;          // open cards and questions waiting on this user
    createdAt: string;
    updatedAt: string;
  }[];
  waitingOnYou: {                  // the "Waiting on You" page
    id: string;
    kind: "approval" | "question";
    projectId: string;
    projectName: string;
    step: StepKey;
    summary: string;
    activityAt: string;
  }[];
}

type StepKey = "tor" | "plan" | "srs" | "arc" | "iss" | "bld" | "tst" | "uat" | "rel" | "cls";
```

### `GET /web/projects/:id?org=<id>` (built: org-brain #434, issue #37)

Send `If-None-Match` with the last `ETag`; `304` means nothing changed.

```ts
{
  id: string;
  name: string;
  workflow: "iso";
  repository: string;             // "owner/name"
  status: "running" | "in_review" | "recording" | "completed" | "rejected";
  currentStep: StepKey;
  registerSha: string;
  steps: {
    key: StepKey;
    stage: string;
    title: string;
    group: string;
    // Derived from the register, the gate cards and the latest agent session. Not stored.
    state: "waiting" | "active" | "in_review" | "recording" | "recording_blocked" | "approved" | "needs_review" | "rejected";
    round: number;                // 2, 3, … in the defect-fix loop (D12); earlier rounds are earlier cards, read-only
    blockedReason?: string;       // with recording_blocked (D11); no retry, as in Slack
    document?: { path: string; name: string };
    approvedAt: string | null;
    card?: { id: string; pullRequest: number; headSha: string; postedAt: string };
    approvers: { userId: string; name: string }[];   // per step (D6)
    canDecide: boolean;
    preview?: { url: string; buildId: string; builds: { buildId: string; url: string; verifiedAt: string }[] };  // Build, Testing and UAT only, once a preview exists (ISO-6)
  }[];
}
```

On the web, `recording` and `recording_blocked` map to `StageState.recording` (`{ state: "recording" | "blocked", since, reason }`, with `reason` = `blockedReason`). The step stays active, and its approved card shows "Recording the approval…" or "Recording blocked: <reason>". The card offers no retry. The next step becomes active only when the project view says so (D11, #29).

On the web, `needs_review` maps to `StageState.needsReview` and `round` to `StageState.round` (D12, #30). When Testing is approved with an open major or critical code defect, Build becomes the current step again with `round` 2 and Testing shows `needs_review` until it runs again after the defect-fix build. The Testing card's defects come as `defects: { id, severity: "critical" | "major" | "minor", title }[]` on the card; the web labels Approve "Approve with open defects" when one is major or critical. Earlier rounds stay as earlier cards, read-only.

Each verified Build has its own preview deployment (ISO-6, #33). `preview.url` and `preview.buildId` are the latest verified build, which Testing and UAT run against; `preview.builds` lists every verified build, oldest first. The web's Preview tab shows the latest by default and lets the member open an earlier build, with a note that it is not the one under test. The web asks for one build with `GET /projects/:id/previews/application?build=<buildId>` in its own service contract; a server that offers only `preview.builds` serves that from the list.

There is no stored state ID. Slack's state-transition IDs (`ST-SRS-03` …) are mapped on the web from step key + state where needed (`docs/frontend/slack-parity.json`).

The latest agent run is `run: { state: "running" | "stalled" | "waiting" | "failed" | "done" | "decision" | "revision" | …, step, final, since, canRetry, canCheck }` (org-brain #438). `stalled` is Slack's "may have stopped"; `canCheck` is true then. `failed` sets `canRetry`.

### `GET /web/projects/:id/cards/:cardId?org=<id>` (org-brain #434)

A separate call because checks cost several GitHub reads; the project view stays cheap.

```ts
{
  id: string; stage: string; step: StepKey;
  state: "open" | "decided" | "replaced"; decision: string | null;
  pullRequest: number; headSha: string; postedAt: string;
  summary: string;                // the card's text as Slack posted it
  document: { path: string; title: string; url: string };   // one document per card
  links: { label: string; url: string }[];                  // same links and order as the Slack card
  readiness: { state: "running" | "passed" | "failed"; passed: number; total: number;
               checks: { name: string; label: string; status: "passed" | "running" | "failed"; url?: string }[] } | null;
  openItems: { id: string; text: string; dueBy: StepKey }[];
  canApprove: boolean;            // the server's view at read time; the decision call checks again
  approveBlockedBy: "checks" | "open_items" | null;
}
```

A decided or replaced card has `readiness: null` and no open items.

```ts
interface AgentRun {
  sessionId: string;
  step: StepKey;
  status: "starting" | "running" | "waiting_for_answer" | "may_have_stopped" | "failed" | "stopped_before_start" | "finished";
  progress?: { current: number; total: number; label: string };
  startedAt: string;
  lastActivityAt: string;
  error?: string;                 // shown with Try again
}
```

The web reads the latest run from `run` in `GET /web/projects/:id` and maps Org Brain's states to its `AgentRunStatus` (`src/services/http/adapters.ts`): `running` → `running`, `waiting` → `waiting_for_answer`, `stalled` → `may_have_stopped`, `failed` → `failed`, `workflow_unknown` → `stopped_before_start`; `done`, `decision` and `revision` are `finished` (no status line). **Proposed, for #39 / org-brain #438:** send the AgentRun fields above with `run`, or at least `sessionId` (the run's id), `since`, `progress` ("stage k of n"), `lastActivityAt` and `error`, and name the "stopped before doing any work" state `workflow_unknown`, so the web can show Slack's AR-02, AR-04, AR-05 and AR-08 lines in full. Without them the web shows the state's line without the stage, the elapsed time or the error.

### `GET /web/projects/:id/messages?after=<seq>&limit=200`

Oldest first, from `after` (the last `seq` read), up to `limit` (default 50, at most 200), with `hasMore`. The web follows `hasMore` to the last page, where the newest messages are (#118).

```ts
{
  messages: {
    id: string;
    seq: number;                 // run_messages.seq, only increases
    step: StepKey;
    channel: "web" | "slack";
    author: { kind: "agent" | "user" | "system"; userId?: string; name: string };
    kind: "text" | "status" | "question" | "card" | "reply";
    body: string;                 // Markdown
    createdAt: string;
    questionId?: string;
    cardId?: string;
    files?: { name: string; path: string; url: string; size: number }[];  // replies with files (D4)
  }[];
  hasMore: boolean;
}
```

Questions the agent asks (`ask_question`) come as `kind: "question"` with:

```ts
{
  id: string;
  prompt: string;
  type: "free_text" | "single_choice" | "multi_choice";
  options?: { id: string; label: string; description?: string }[];
  recommendedOptionId?: string;
  assigneeIds: string[];
  status: "open" | "answered" | "closed";
  answer?: { text?: string; optionIds?: string[]; answeredBy: string; answeredAt: string };
}
```

## 3. Decisions: `POST /web/projects/:id/cards/:cardId/decision?org=<id>` (built: org-brain #437, issue #38)

```ts
// request
{
  action: "approve" | "revise" | "reject" | "reject-draft";   // reject-draft on the Project plan card only (ST-PLN-08)
  reason?: string;                // required for revise and reject
  idempotencyKey: string;         // 8–100 of A-Z a-z 0-9 - _; one per press, reused on retry
}
```

The web also sends the key as the `Idempotency-Key` header (D8). A double click on the card sends the same key twice.

| Answer | When | Web |
|---|---|---|
| `200 { decision, status, cardId, replay }` | recorded (`replay: true` on a retry with the same key) | re-read the project |
| `202 { …, waitingFor: string[] }` | "all approvers" step, others still to approve | "Your approval is recorded. Waiting for …" |
| `400 validation` | no reason for revise/reject, or no key | keep the field open |
| `403 permission` | not a named approver of this step | the D10 line: who can decide |
| `409 card_closed` / `card_replaced` + `newestCardId` | decided, replaced, or the pull request moved | D8: grey out, link to the newest card |
| `409 not_ready` + `message` | checks not passed or open items due | show the message; Approve stays off |

A web decision is signed by the Org Brain user (`web:<organizationId>:<userId>`; owner's decision, 10 Dec 2026). The answer comes once the decision is recorded; merge and recording continue after it, so the web shows `recording` from the project view. A web decision also closes the Slack card for the same step.

## 4. Replies, Try again and Check now (org-brain #438, issue #39)

| Route | Body | Answers |
|---|---|---|
| `POST /web/projects/:id/replies?org=<id>` | `{ text, files?: { name, text }[] }` | `202 { started: true }`; `409 card_waiting` (+ `stage`, `pullRequest`); `409 not_started` + `message`; `400` with `files[{ name, reason }]` |
| `POST /web/projects/:id/runs/retry?org=<id>` | none | `202 { started: true }`; `409 not_started` + `message` |
| `POST /web/projects/:id/runs/check?org=<id>` | none | `200 { checked: true, message }` |

- The web calls these as `RunService.retry(runId)` and `RunService.checkNow(runId)`, for the step's current run, only for members with the capability `run.continue` (Slack's `thread.reply`). It shows `message` from Check now as given, and refreshes the run line from the `run` event.
- Files: `.md .txt .csv .json`, UTF-8, at most 1 MB each and 5 per reply. The browser reads each file and sends its text in JSON. They are kept on the project's replies branch, as on Slack.
- The web sends replies as `ReplyService.send(projectId, { text, files })`, only for members with `run.reply`. `text` is required (the composer asks for it when only files are attached). The composer checks the file rule before upload and shows one line per refused file; a `400` with `files[{ name, reason }]` is shown the same way.
- The composer is off while a card waits; `card_waiting` is the server's backstop (the web maps it to `reply_blocked_by_card`). While the agent runs, the composer stays on and `/replies` passes the message to the running agent, as in Slack (TR-TM-01).
- `run.reason: "workflow_unknown"` (with `state: "failed"`) maps to `stopped_before_start` (TR-AR-12); the web reads `startedAt`, and `since` only as a fallback.
- A Build card posted without the independent review carries `independentReview: false` (ST-BLD-08). A Request revision recorded but not delivered to the agent carries `revisionNotDelivered: true` on the card (ST-REV-01); the next reply delivers it and clears the flag. Testing's wait for browser verification arrives in `run.progress.label` (ST-TST-08).
- `202` means the run started. The web follows it through `run` in the project view and the event stream.
- A reply also appears in the Slack thread ("<person> replied on Org Brain UI").
- All three routes, and decisions that start agent work (Approve, Request revision, Reject draft), can answer `409 slack_account_needed` or `409 no_thread`. Under discussion with the owner (#38).

## 5. Events: `GET /web/projects/:id/events?org=<id>` (org-brain #439, issue #41)

Server-sent events. Org Brain UI's server proxies the stream and adds a fresh Clerk token on each reconnect, because the browser's `EventSource` can't send an `Authorization` header.

```
retry: 3000

id: 42
event: message
data: { …same shape as GET /web/projects/:id/messages… }

event: step
data: {"step":"srs","state":"in_review"}

event: run
data: {"state":"stalled","step":"srs","final":false}

: still here
```

- `id` is `run_messages.seq`, which only increases. Reconnect with `Last-Event-ID` (or `?after=<seq>`); nothing is lost or sent twice.
- The stream ends after about 4½ minutes on purpose (Vercel function limit). That is not an error.
- After a `step` event, re-read the card if its checks are shown. After a reconnect, re-read the project once (`ETag`).
- `message` events with `kind: "event"` are not shown in the conversation; `run` and `step` events carry the same facts.

## 6. Setup and Create

The web setup follows Org Brain's five steps (#23): connections, workflow, TOR, team and approvals, then name and Create. The setup is a server object, the same one Slack uses (org-brain #493). The page keeps its five steps; the http adapter sends the calls when the person checks the connections and when they press Create. The mock keeps a one-shot create (`projects.create`) and doesn't model these routes.

Every route below needs `?org=<id>` (`400` without it) and `project.create` (`403` without it). An unknown setup, or one in another organization, is `404`. Errors use `{ error: { code, message, … } }`; there are no `fieldErrors` on these routes, and the adapter maps them as listed under Refusals.

```ts
// The setup object: the answer of POST /web/setups, GET /web/setups/:id and every step below;
// GET /web/setups returns { setups: Setup[] }.
interface Setup {
  id: string;
  status: "open" | "creating" | "done" | "cancelled";
  step: "connections" | "input" | "team" | "create" | "creating" | "failed" | "done";
  workflow: "iso" | null;             // ISO is implied; set once the connections pass
  startedBy: { userId: string; name: string };
  projectTitle: string | null;        // from the TOR's first heading
  projectName: string | null;         // the name chosen at Create
  projectId: string | null;           // the project Create made, once status is "done"
  input: { source: string; characters: number } | null;   // source: the file name, or "Org Brain UI" for pasted text
  steps: { stage: string; title: string }[];               // Org Brain's stage names (mapping below)
  team: { userId: string; name: string; role: string | null; starter: boolean;
          steps: { stage: string; state: string }[] }[];   // the starter is first and can't be removed
  candidates: { userId: string; name: string; role: string | null }[];
  uncovered: string[];                // steps nobody may approve yet
  blocker: string | null;             // why Create can't go on yet, in words
  // POST /web/setups and …/check only:
  connections?: { label: string; ok: boolean; detail: string; advice?: string }[];
  blockedConnections?: string[];      // labels of required connections that failed
}

POST /web/setups?org=<id>                    // start; checks the connections
POST /web/setups/:id/check?org=<id>          // Check again
POST /web/setups/:id/input?org=<id>          // { text } or { file: { name, text } }: the TOR, decoded on the web
POST /web/setups/:id/team?org=<id>           // { userId, stages: string[] | null }; one call per person, null removes them
POST /web/setups/:id/create?org=<id>         // { name } → 202 { creating, setupId }
GET  /web/setups/:id?org=<id>                // poll after 202
GET  /web/setups?org=<id>                    // open setups (for a later "Continue a setup" list, TR-SU-27)
```

Connections. `Slack`, `GitHub` and `Knowledge` are required; any other label is optional. Setup is blocked exactly when `blockedConnections` isn't empty. The page shows each line's `detail`, and its `advice` when the check failed, as the Slack card does. A required failure reads "Not connected"; an optional one "Not connected (optional)" and doesn't block.

Stage names. The web's step keys map to Org Brain's stages: `tor`→`tor`, `plan`→`project-plan`, `srs`→`srs`, `arc`→`architecture`, `iss`→`planning`, `bld`→`implementation`, `tst`→`testing`, `uat`→`uat`, `rel`→`release`, `cls`→`closure`.

Team. `role` is the person's job role in the organization (`pm`, `sa`, `ae`, `dev`, or null), which decides the steps they may approve. There is no per-project role: the web's role picker is not sent, and "Project Lead" means the `project.manage` capability (see Approvers per step).

What the adapter does on Create:

1. Reuses the setup it opened for the connections check (kept in `sessionStorage` until Create finishes), or starts a new one if that setup is closed.
2. Sends the TOR, then each team member's stages, removing anyone dropped since an earlier try.
3. Sends `create` with the name, then polls `GET /web/setups/:id` every 3 seconds, for at most 5 minutes. There is no event for setups.
4. **Success** is `status: "done"` with `projectId`: the page opens `/projects/<projectId>`, whose events take over.
5. **Failure** is `step: "failed"` (the status stays `"creating"`); the reason is posted in the setup's thread. Try again sends `create` again with the same name on the same setup whenever the step is `failed`; the server moves it from `failed` to `creating` in one database step, so a second press or a second tab never makes a second project (SU-12, TR-SU-24, TR-SU-25).

Refusals and what the page shows:

- `input`: `400 validation` with a message (empty; a file that is empty, over 1 MB, the wrong type or binary; pasted text over 1 MB) → the TOR field's error. The web keeps its own UTF-8 and file-type checks. `409` "Check the connections first." while the step is still `connections`.
- `team`: `400` with `error.steps: [{ stage, state }]` for steps the person's job role doesn't allow (Closure is the PM's alone; a Dev doesn't approve SRS, TR-SU-14) → "approver not allowed" on that person. `404` when the userId isn't an organization member. `400` when removing the starter.
- `create`: `409 { reason: "setup_blocked", message }` whenever Create can't go on yet. The adapter calls `POST …/check` to tell why (`GET` doesn't carry `blockedConnections`): a non-empty `blockedConnections` → back to the connections step, checked afresh; otherwise the steps in `uncovered` → the team step, naming them ("Someone must approve the first step" when TOR is among them, TR-SU-17). `409 { reason: "name_taken", plan }` → the name field shows "taken" with `plan.name` as the suggested name, the same as Slack's (TR-SU-26). `409` with a message for a closed setup or a missing TOR.
- Any route on a closed setup: `409` "This setup is closed…".
- A `failed` step, or no answer within 5 minutes → "The project couldn't be made" with Try again (SU-12).

Each step's eligible reviewers come from the team's ticks (D6): a review card's `eligibleReviewerIds` lists the members ticked for that step.

### Approvers per step: `PUT /web/projects/:id/approvals?org=<id>` (D6, #24; built: org-brain #492, B9 #84)

Settings → Approvals edits who approves each step and each step's policy. It needs `project.manage`. Org Brain has no per-project role and no `/access` route: the project view's `capabilities` include `"project.manage"` when the person may edit approvals (Org Brain's `project.manage_access`: an organization admin, or a role that holds it, the PM by default). The web's "Project Lead" means exactly that capability.

`GET /web/projects/:id?org=<id>` adds:

```jsonc
{
  "members": [{ "userId": "u_nida", "name": "Nida Srisuk", "jobRole": "pm", "approverFor": ["tor", "plan", "cls"] }],
  "approvalPolicy": "any",                         // the default, for steps without their own
  "stagePolicies": { "tor": "all" },               // only the steps whose rule is "all"
  "stageApprovers": { "tor": ["u_nida", "u_arthit"], "plan": ["u_nida"], ... }, // who approves each step now
  "capabilities": ["project.manage", ...]
}
```

`"all"` is kept only for a step with two or more approvers; with fewer it is saved as `"any"`, as in Slack. The page shows such a step's rule as "Any one", locked ("All needs two or more approvers").

`stageApprovers` is what the server uses: the members' `approverFor` ticks, else the role rule for older projects.

Request:

```jsonc
{
  "approvers": [{ "userId": "u_nida", "approverFor": ["tor", "plan", "cls"] }, { "userId": "u_ploy", "approverFor": ["bld"] }],
  "policies": { "tor": "all", "uat": "any" }
}
```

Every member is listed; a member left out approves nothing. The response is the project, as from `GET`.

Refusals:
- `403` without `project.manage`, or on a finished project.
- `400` with `fieldErrors.approvers: "approver_not_allowed"` (with `userId` and `step`) when a tick breaks the job-role rule (TR-X-05).
- `400` with `fieldErrors.approvers: "unknown_member"` or `"unknown_step"`, or `fieldErrors.policies: "invalid"`.
- `400` with `reason: "no_approver"` and `stages` when any step, approved ones included, would have nobody to approve it (TR-X-04; org-brain #495: an approved step can open again). The page also checks this before sending.

A card already waiting follows the change, as Slack's card does (`refreshGateCard`):
- its `eligibleReviewerIds` and `policy` are read again;
- recorded decisions are kept, but only approvals from people still named count (CD-045);
- the change never decides the card. If it completes the set, the next Approve by a named approver does; that approver may press again even if they approved before (`getReviewerContext` returns `canDecide: true` with their `myDecision`);
- nothing is added to the step's timeline: as in Slack, the card's approver list is redrawn (the web reads `stageApprovers` and `members` again), and Org Brain writes only its audit log.

A new card's `policy` is `stagePolicies[step]`, else `approvalPolicy`.

## 7. Invitations (org-brain, issue #44)

Org Brain sends invitation and sign-in links that point to `https://org-brain-ui.vercel.app/invite/<token>`. The page (`/invite/[token]`) is reachable signed out; accepting needs a Clerk session and one explicit click (a link preview must not use the link up).

```ts
// POST /web/invitations/accept                (any signed-in user)
{ token: string; name?: string }
// 200 { organizationId: string; userId: string }
// 409 { error: { code: "conflict", reason: "invitation_closed", message } }   used, expired, or for someone else

// POST /web/orgs/:orgId/invitations           (org.manage; 403 otherwise)
{ jobRole?: "PM" | "SA" | "AE" | "Dev" }
// 201 { url: string; expiresAt: string }       an open link for someone new

// POST /web/orgs/:orgId/sign-in-links         (org.manage; 403 otherwise), no body
// 200 { sent: string[]; skipped: { slackId: string; why: string }[] }   every Slack member gets their personal link
```

The web shows `invitation_closed` as "This invitation has been used, has expired, or is for someone else. Ask an admin for a new link." Other errors use the usual error text. After a successful accept the web goes to `/` and re-reads the session.

## 8. Costs (org-brain #465; admin-only Costs area)

The ISO workflow cost dashboard (`/costs`, `/costs/execution`, `/costs/budget`) reads one organisation's model cost. Only organization admins (`org.manage`) see it, because it shows each person's spend; the web hides the nav link and the pages for everyone else, and Org Brain refuses with `403`.

```ts
// GET /web/orgs/:orgId/costs?since=<ISO>&until=<ISO>   (org.manage; 403 otherwise)
// since/until are optional; 400 when they are not ISO dates or since >= until
{
  organization: { id: string; name: string };
  since: string; until: string;
  dataSince: string | null;            // this organisation's first recorded model call
  runs: {                              // one per project: its calls from first to last
    projectKey: string;
    architecture: string;              // "v1-claude-routine" | "v2-eve" | "v1-claude-routine,v2-eve"
    status: "complete" | "in-progress" | "abandoned";   // complete once Closure is approved
    startedAt: string; endedAt: string;
    userId: string | null; userName: string | null;     // who started the project
    calls: number; inputTokens: number; outputTokens: number; cachedTokens: number; durationMs: number;
    costUsd: number; callsWithoutCost: number; failedCalls: number;
    basis: "measured" | "estimated";
  }[];
  steps: {                             // one agent's calls in a run, or one step-runner run
    projectKey: string; architecture: string;
    stage: string;                     // Org Brain's stage id: tor, project-plan, srs, uiux, architecture, planning, implementation, testing, uat, release, closure
    agent: string; revisions: number;  // Revise decisions at the gate on this stage
    startedAt: string; endedAt: string;
    /* the same sums as a run */
  }[];
  users: { userId: string | null; userName: string; runs: number; calls: number; costUsd: number; callsWithoutCost: number; basis: "measured" | "estimated" }[];
  architectures: {                     // cost per complete run, complete runs only
    architecture: string; n: number;
    mean: number; median: number; sd: number; p75: number; p90: number; p95: number; min: number; max: number;
    basis: "measured" | "estimated";
  }[];
  runsNotComplete: number;
  unattributed: /* steps */ [];        // calls that belong to no project
}
```

Model cost only: sandbox and platform costs are not recorded per run, and the pages say so. Real data only: the mock adapter answers with an empty report, so every card shows its empty state rather than sample numbers.

## 9. Running the web on real data (#95)

With the http adapter (Vercel production builds since #100, or `NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http`), every page reads Org Brain's `/web` routes above. Where Org Brain has no route, the adapter builds what the page needs from the routes it has (`src/services/http/web-mapping.ts`):

| Web service | From |
|---|---|
| Session | `GET /web/me?org=` (the chosen organization's capabilities) |
| Project list, Waiting on You | `GET /web/projects` (`projects`, `waitingOnYou`); asked again every 60 s while the tab is visible, and once when it becomes visible again (#134) |
| Project, stages, members, approvers | `GET /web/projects/:id`, `steps[]` |
| Conversation | `GET /web/projects/:id/messages`, every page, kept for a moment; live through `/stream/projects/:id` |
| Questions | the `kind: "question"` messages; an answer is sent as a reply, with the chosen option's **label** as its text (Org Brain, #95) |
| Agent questions, the step runner's too (org-brain #506, #508) | `question: { id, prompt, type, options }`; when Org Brain names no suggestion, the "(Recommended)" option is it; an open question counts as answered once a reply follows it in the same step |
| Replies without a step (#104) | filed under the step of the message before them, else the project's current step; an author id that isn't a known member shows the author's name |
| Open card without a card message (#107) | `steps[k].card.id` shows as the step's review: the step's latest `kind: "card"` message without a `cardId` takes it, else the card gets its own entry at `card.postedAt` |
| Reply authors (#107) | a `kind: "reply"` or `author.kind: "user"` message is always a person's, with `author.name` when there's no member id |
| Option reasons (org-brain #586) | `options[].description`, `verdict` (`recommended`, `good_if`, `not_recommended`) and `warning`, each only when the phase agent gave it: a badge for the verdict (none when the label already says "(Recommended)"), "Good if …" before a `good_if` description, the warning in amber |
| Questions with options (#107) | a question with `options` and no choice `type` is answered by picking an option |
| Questions without options (#113) | a `single_choice` or `multi_choice` question with no `options` is answered in words; the answerer's `answeredByName`, or the reply's `author.name`, shows when the id isn't a member |
| Run `state: "decision"` (org-brain #509) | nothing running and nothing to retry |
| Run ended without a card (#118) | a final `done` run, or a `waiting` run with no open question, hides "AI is working…"; a `waiting` run shows "waiting for an answer below" and the waiting hint only while the step has an open question, else the "replied without a card" hint |
| Blocked card (#122) | a card with `approveBlockedBy` can't be approved, even when `canApprove` is true: Approve is disabled and the block's reason shows |
| Message reads (#122) | a load in flight is shared by every part of the page, however long it takes; a refresh reads again only the newest 200 messages and the ones after them |
| Replaced card (#125) | a decision refused with `409 card_replaced` or `card_closed` re-reads the step, so the newest card replaces the stale one at once; the toast offers "Go to the newest card" when Org Brain names it |
| Reply files (org-brain #513) | `files: [{ name, path }]` on replies shows as file chips; the size shows only when sent |
| Answers to agent questions (#111) | each reply answers the oldest question of its step still waiting; any question status but `answered`/`closed` counts as waiting; a question with no `assigneeIds` is anyone's to answer who has `question.answer` |
| Raw author ids (#111) | a reply whose name is a raw id shows the approver's name for that id, else no name |
| Decisions (#111) | an accepted decision shows on the card at once, until the card read says the same (at most 5 minutes) |
| Rounds (#111) | `steps[k].reviewRound` (org-brain #514); when it's missing, each card a step posts is a round, oldest first |
| Document text (#111) | `document.text` on an open card (org-brain #514) shows on the card under "Read <document>", collapsed, so approvers without GitHub access can read it |
| Current step `waiting` (#113) | the current step is open, not locked: its page shows the reply box and "Send \"continue\" to start it"; the project shows "Waiting for input"; a `waiting` run with no messages counts as not started |
| Cards | `GET /web/projects/:id/cards/:cardId`; the card's document and links show as facts, linking to GitHub |
| Step rules | the project view's `stagePolicies[step]`, else `approvalPolicy`, else "any" |
| Approvals so far | an open card's `approvals: [{ userId, at }]` (org-brain #504), each an `approved` decision: "Approvals: n of m" and each approver's line |
| Organization people | an open setup's `team` and `candidates` (`GET /web/setups`), plus the signed-in person |
| Question drafts | this browser's `localStorage` |
| `steps[].preview` `{ url, buildId, builds }` (org-brain #501) | Preview tab on Build, Testing and UAT: the newest verified build, older builds selectable; Build's open card preview shows until its first build is verified |
| Documents, inputs, code, handoff | no route yet: no other workspace tabs; each card links its document on GitHub |

**Event stream.** The browser's `EventSource` can't send the Clerk token, so `src/app/stream/projects/[id]/route.ts` adds it and passes Org Brain's stream through, with `Last-Event-ID` on reconnect. One stream per open project is shared by every component.

**Organizations.** Someone in two or more organizations chooses one in the account menu (Figma board 32). It is kept in this browser (`wewebplus.org`) and sent as `?org=`. The ISO run uses the one whose Slack, GitHub and Knowledge connections pass (Org Brain, #95: `WeWebPlus`).

**Trying it locally.** `node scripts/dev/fake-org-brain.cjs` plays one run, TOR → Closure, on port 4010. Start the app with `NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http WEWEBPLUS_API_ORIGIN=http://localhost:4010`. With `scripts/dev/local-auth-bypass.py`, also replace the `auth` import in `src/app/stream/projects/[id]/route.ts` with a stub that returns a token, and give the page a loaded `window.Clerk` (the adapter waits for it).

## 10. Platform agents: `GET /web/platform-agents` (org-brain #565)

For the Platform agents page (`/platform-agents`, Figma screens 33, 33b, 33c). A **platform agent** is a named AI worker that builds and runs Org Brain itself (org-brain `GLOSSARY.md`); it is not a delegate agent (`/web/agents`) and not a phase agent. Read-only, and for every signed-in person with an Org Brain user record (owner, 15 Dec 2026). No `?org=`: platform agents work on Org Brain, not on one organization's projects.

```ts
{
  updatedAt: string;
  agents: {
    name: string;
    role: string | null;
    state: "working" | "idle" | "silent" | "no_session";
    task: { id: string; title: string; url: string | null; since: string } | null; // only when working
    note: { text: string; at: string } | null;                                     // its latest progress note
    lastFinished: { title: string; at: string } | null;
    since: string | null;       // idle: since when nothing is claimed; silent, no_session: last heard from
    waiting: number;            // tasks in its queue
    onHold: number;             // tasks it put on hold
  }[];
  needsYou: { id: string; title: string; url: string | null; agent: string; since: string | null; reason: string }[];
  unclaimed: { count: number; oldestAt: string | null };
}
```

- `silent`: the agent has a session that sent no heartbeat for two minutes. Its claimed task is withheld, because a claim says nothing while its agent does not answer.
- `needsYou`: tasks an agent put on hold and marked as waiting for the owner. The banner is absent when the list is empty.
- `403 not_invited` for a signed-in person with no Org Brain user record; `503 unavailable` when the agent bus is not connected.

The page reloads every 30 seconds while the tab is visible, and once when it becomes visible again (#134). With the mock adapter it shows sample agents; `NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES=platformAgents` serves this one service from Org Brain, as `costs` does.

## 11. Spend: `GET /web/spend` (#142)

For the owner-only Spend page (`/spend`; design in Figma file `PZuCRyovy7udRI6p9GzjSb`, copied to the main file). It shows what the platform costs this billing period, by vendor. Shape agreed with Bruno (cost-optimizer) on #142; the read is written in org-brain.

- **Who:** platform owners only. `GET /web/me` adds `"spend.view"` to `capabilities` for them; the top-bar **Spend** link shows only with it. `GET /web/spend` answers `403` to everyone else. The page shows "owners only" to a person without the capability and does not call the read.
- **Units:** US dollars as numbers; dates `YYYY-MM-DD` in the billing calendar.

```ts
{
  updatedAt: string;
  period: { start: string; end: string; today: string };   // billing-period progress, not a range picker
  budget: number;
  total: {
    spent: number;
    forecast: { low: { amount: number; rule: string }; high: { amount: number; rule: string } };
    average10d: number;
    yesterday: number;
    previous10: { date: string; amount: number }[];          // the 10 days before yesterday (sparkline)
  };
  daily: { date: string; total: number; estimated: boolean }[];   // estimated: any vendor's number that day is
  vendors: {
    id: string; name: string; connected: boolean;
    spent?: number; share?: number;
    credit?: { included: number; usedUpOn: string | null } | null;
    daily?: { date: string; total: number; byService?: Record<string, number> }[];  // the opened bar reads byService
    estimated?: boolean;
  }[];
  changes: { date: string; vendorId: string; text: string; amount: number }[];
  sources: { vendorId: string; source: string; estimated: boolean }[];
}
```

- A vendor with `connected: false` shows as "Not connected", with no action.
- The page reloads every 10 minutes while the tab is visible, and once when it becomes visible again. With the mock adapter it shows sample numbers; `NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES=spend` serves this one service from Org Brain.

## 12. Report: `GET /web/report` (org-brain #569)

For the owner-only Report page (`/report`; Figma screen 36, from the design "R2 · Goal-first" in file `DAH5IhsHvgvFHPNayzKgew`). It shows the owner's goals, what needs the owner, and where model spend went.

- **Who:** platform owners only. `GET /web/me` adds `"report.read"` to `capabilities` for them, and the top-bar **Report** link shows only with it. Anyone else gets `403` from the read, and the page shows "You don't have access to this".
- **Optional query:** `?since=&until=` (ISO times). Without them, Org Brain picks the period.

The shape is `ReportView` in `src/domain/types.ts`:
- `needsYou`: the Platform agents list (section 10), or `null` when the agent bus can't be read;
- `platformAgents`: counts per state and the unclaimed queue, or `null`;
- `goals`: `{ takenAt, active[], done[] }`, where each goal has `priority`, `deadline`, `closed`/`total` tasks, `status { kind, text }` and its `open` items;
- `spend`: `totalUsd`, `calls`, `subagentUsd`, `subagentShare`, `byPhaseAgent[]` (own calls and subagents), `drivers[]` and `notCounted[]`.

The page reloads every minute while the tab is visible. With the mock adapter it shows sample figures; `NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES=report` serves this one service from Org Brain.

## Waiting on you: `GET /web/waiting` (first release, step 2)

No `?org`: what waits on the signed-in person in every organization they belong to, longest-waiting first.
`{ items: WaitingItem[] }`, with `WaitingItem` as in `src/domain/types.ts`: `kind` is `approval`
(opens its card), `question` (answered on the page as a reply, `POST /web/projects/:id/replies?org=<item's organization>`)
or `platform_agent_request` (platform owners only; shows its `platformAgent` and `url`). A question is open by the same rules
as `withAgentQuestions` (#111, #159). Until Org Brain serves the route (404), the page says "Not available yet", never an empty list, so
"nothing waiting" is never shown wrongly.

## GET /web/goals and POST /web/goals/:key/evidence/:position/judgment (first release step 4)

Platform owners only (403 otherwise). `GET /web/goals` → `{ goals: Goal[], busConnected }`, with `Goal`, `GoalEvidence`
and `GoalJudgment` as in `src/domain/types.ts`. The Goals page (`/goals`, Figma "Karant.ai and WeWebPlus · all screens",
Goals frames) shows the goals on the left and the selected goal's evidence on the right. Evidence that was produced, or
that is the owner's own judgment, shows Verify and Reject. Judging posts `{ verdict: "verified" | "rejected", note? }` →
`201 { judgment }`; a rejection needs a note (400 otherwise). Until Org Brain serves the route (404), the page says
"Not available yet".
