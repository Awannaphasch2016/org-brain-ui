# Web API: request and response shapes Org Brain UI expects

Draft for #16. Org Brain builds these endpoints; Org Brain UI calls them from its own server (Next.js), never from the browser directly. Every request carries the user's Clerk session token in `Authorization: Bearer <token>`. Org Brain checks it against Clerk's public keys and maps it to its own user (org-brain #428).

The shapes below are the ones the web's service contracts (`src/services/contracts.ts`, `src/domain/types.ts`) need, updated for the owner's decisions of 10 Dec 2026: Org Brain's ten ISO steps, three decisions on a card (D1), Approve gated on checks and open items (D2), agent-run states (D3) and replies with files (D4). Where the backend plan in #16 differs from the earlier draft, the backend plan wins: state is derived, not stored; a decision names its card by pull request and head commit; history comes from `audit_events`; the live stream reads `run_messages` by `seq`. Sections 2 and 3 now show the shapes as built in org-brain (#37, #38).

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
    preview?: { url: string };    // Build, Testing and UAT only, once a preview exists (ISO-6)
  }[];
}
```

There is no stored state ID. Slack's state-transition IDs (`ST-SRS-03` …) are mapped on the web from step key + state where needed (`docs/frontend/slack-parity.json`).

Asked on #37, not yet in the shape: the open card's checks, open items and deliverables (D2's gate and the "Approve is off because …" line), and the latest agent run (D3).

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

| Answer | When | Web |
|---|---|---|
| `200 { decision, status, cardId, replay }` | recorded (`replay: true` on a retry with the same key) | re-read the project |
| `202 { …, waitingFor: string[] }` | "all approvers" step, others still to approve | "Your approval is recorded. Waiting for …" |
| `400 validation` | no reason for revise/reject, or no key | keep the field open |
| `403 permission` | not a named approver of this step | the D10 line: who can decide |
| `409 card_closed` / `card_replaced` + `newestCardId` | decided, replaced, or the pull request moved | D8: grey out, link to the newest card |
| `409 not_ready` + `message` | checks not passed or open items due | show the message; Approve stays off |

A web decision is signed by the Org Brain user (`web:<organizationId>:<userId>`; owner's decision, 10 Dec 2026). The answer comes once the decision is recorded; merge and recording continue after it, so the web shows `recording` from the project view. A web decision also closes the Slack card for the same step.

## 4. Replies and Try again

### `POST /web/projects/:id/replies` (multipart/form-data)

```ts
// fields
text: string;                     // may be empty when files are attached
questionId?: string;              // when answering a question card
optionIds?: string[];             // for choice questions
idempotencyKey: string;
files[]: File;                    // up to 5; .md .txt .csv .json; UTF-8; 1 MB each
// response: 201 with the created message
```

Refusals: `409 reply_blocked_by_card` while an approval card waits (the web disables the composer and says why, so this is a backstop). `400` with `reason` `file_type`, `file_size` or `file_count` and `fieldErrors` naming the file. The web checks the same rule before upload.

### `POST /web/projects/:id/agent-run/check` and `POST /web/projects/:id/agent-run/retry`

```ts
// request
{ sessionId: string; idempotencyKey: string }
// response: 200 with the updated AgentRun
```

## 5. Events: `GET /web/projects/:id/events` (server-sent events)

Each event is one JSON object on a `data:` line with an `id:` line. The web reconnects with `Last-Event-ID` whenever the stream closes, as you described. A closed stream is not an error.

```ts
type WebEvent =
  | { type: "message.created"; messageId: string }
  | { type: "question.updated"; questionId: string }
  | { type: "card.updated"; cardId: string }
  | { type: "agent_run.updated"; sessionId: string }
  | { type: "step"; step: StepKey; state: StepState }   // derived state, so the tab updates without a re-read
  | { type: "project.updated" };
```

Event `id` is `run_messages.seq`, which only increases; the stream resumes from `Last-Event-ID` (org-brain #431). Each new message is an event. Other events say what changed; the web re-reads the resource with `ETag`, and after a reconnect it re-reads the project once.

## 6. Setup and Create

```ts
// GET /web/setup/connections
{ github: "connected" | "missing"; hosting: "connected" | "missing" }

// POST /web/projects
{
  name: string;
  workflow: "iso";
  tor: { text: string } | { file: File };   // multipart when a file: one .md/.txt, 1 MB
  team: { userId: string; approverFor: StepKey[] }[];
  idempotencyKey: string;
}
// response: 201 with the project as in GET /web/projects/:id
```

Refusals: `403` without `project.create`; `400` with `reason: "no_first_step_approver"` when nobody may approve TOR (Slack's rule).

## 7. Invitations

```ts
// POST /web/invitations                      (org.manage)
{ jobRole: "PM" | "SA" | "AE" | "Dev"; email?: string }
// response: { id: string; url: string; expiresAt: string }

// POST /web/invitations/:id/accept           (called after Clerk sign-in from the link)
// response: the session as in GET /web/me
```
