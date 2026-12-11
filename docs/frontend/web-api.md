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

### `GET /web/projects/:id/messages?before=<id>&limit=50`

```ts
{
  messages: {
    id: string;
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

The web setup follows Org Brain's five steps (#23): connections, workflow, TOR, team and approvals, then name and Create. It lives in the browser until Create, so the server sees two calls.

```ts
// GET /web/setup/connections (SU-01/02). Setup can't continue while either is "missing"; the page offers Check again.
{ github: "connected" | "missing"; hosting: "connected" | "missing" }

// POST /web/projects (SU-11)
{
  name: string;                 // suggested from the TOR's first heading; at most 80 characters
  workflow: "iso";
  tor: { text: string; fileName?: string };  // pasted text, or the text of one .md/.txt file (UTF-8, at most 1 MB)
  team: { userId: string; roleId: string; approverFor: StepKey[] }[];   // includes the person who started setup
  idempotencyKey: string;       // one per setup; Try again sends the same key
}
// 201: the project as in GET /web/projects/:id. Its members carry approverFor; repositories.application and
//      repositories.isoDeliverables are the same, the one repository the server made (project.yaml,
//      intake/tor-source.md with the TOR unchanged, and the open-items register).
// The same idempotencyKey again: 200 with the same project, never a second one (TR-SU-24).
```

Refusals:

- `403` without `project.create`.
- `400` with `reason: "no_first_step_approver"` when nobody's `approverFor` includes `tor` (TR-SU-17).
- `400` with `fieldErrors.team: "approver_not_allowed"` when a tick breaks the job-role rule: Closure is the PM's alone, and a Dev doesn't approve SRS (TR-SU-14). People without a job role are not limited.
- `400` with `fieldErrors.tor` (`required`, `file_size`) or `fieldErrors.name` (`required`, `too_long`).
- `400` with `reason: "connections_missing"` when a connection broke after the check.
- `409` with `reason: "name_taken"` and `suggestedName` when the name was taken meanwhile; nothing is made, and the page shows the suggested name (TR-SU-26).
- `503` (or any server error) when the repository or its files can't be made; the page offers Try again with the same key (SU-12).

Each step's eligible reviewers come from `approverFor` (D6): a review card's `eligibleReviewerIds` lists the members whose `approverFor` includes that step.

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
- `400` with `reason: "no_approver"` and `stages` when a step that isn't completed would have nobody to approve it (TR-X-04). The page also checks this before sending.

A card already waiting follows the change, as Slack's card does (`refreshGateCard`):
- its `eligibleReviewerIds` and `policy` are read again;
- recorded decisions are kept, but only approvals from people still named count (CD-045);
- the change never decides the card. If it completes the set, the next Approve by a named approver does; that approver may press again even if they approved before (`getReviewerContext` returns `canDecide: true` with their `myDecision`);
- the web adds a status line "Approvers changed by <name>" in that step's timeline (Slack only redraws the card).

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
