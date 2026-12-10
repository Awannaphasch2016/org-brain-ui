# Web API: request and response shapes Org Brain UI expects

Draft for #16. Org Brain builds these endpoints; Org Brain UI calls them from its own server (Next.js), never from the browser directly. Every request carries the user's Clerk session token in `Authorization: Bearer <token>`. Org Brain checks it against Clerk's public keys and maps it to its own user (org-brain #428).

The shapes below are the ones the web's service contracts (`src/services/contracts.ts`, `src/domain/types.ts`) need, updated for the owner's decisions of 10 Dec 2026: Org Brain's ten ISO steps, three decisions on a card (D1), Approve gated on checks and open items (D2), agent-run states (D3) and replies with files (D4). Where the backend plan in #16 differs from the earlier draft, the backend plan wins: state is derived, not stored; a decision names its card by pull request and head commit; history comes from `audit_events`.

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

### `GET /web/projects/:id`

```ts
{
  id: string;
  name: string;
  description?: string;
  status: ProjectStatus;          // as above
  stateId: string;                // derived; an ID from the ISO reference, e.g. "ST-SRS-03"
  repository: { fullName: string; url: string };
  members: { userId: string; name: string; jobRole: string }[];
  steps: {
    key: StepKey;
    status: "locked" | "active" | "recording" | "recording_blocked" | "completed" | "needs_review";
    round: number;                // > 1 after Request revision or the defect-fix loop (D12)
    approverIds: string[];        // per step (D6)
    policy: "all" | "any";
    previewUrl?: string;          // from Build onwards (ISO-6)
  }[];
  card?: Card;                    // the open approval card, if any
  agentRun?: AgentRun;            // the latest agent session for the active step
  access: {
    canDecide: boolean;           // on the open card
    canReply: boolean;
    canRetry: boolean;
    whoCanDecide: string[];       // user IDs, for the "who can act" line (D10)
  };
}

interface Card {
  id: string;                     // gate_cards id
  pullRequest: { number: number; url: string; headSha: string };
  step: StepKey;
  round: number;
  status: "open" | "approved" | "revision_requested" | "rejected" | "replaced" | "closed";
  summary: string;
  deliverables: { path: string; title: string; url: string; changedSinceLastRound: boolean }[];
  checks: { name: string; status: "queued" | "running" | "passed" | "failed"; url?: string }[];
  openItems: { id: string; text: string; dueBy: StepKey }[];
  approveBlockedBy?: { reason: "checks_running" | "checks_failed" | "open_items"; detail: string };
  decisions: { userId: string; decision: "approved" | "revision_requested" | "rejected"; reason?: string; channel: "web" | "slack"; decidedAt: string }[];
  createdAt: string;
}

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

## 3. Decisions: `POST /web/projects/:id/decisions`

```ts
// request
{
  cardId: string;
  headSha: string;                // the card's head commit as the web last saw it
  decision: "approve" | "request_revision" | "reject";
  reason?: string;                // required for request_revision and reject
  idempotencyKey: string;         // UUID made by the web, reused on retry
}
// response: 200 with the updated Card
```

Refusals: `409` with `reason` `card_closed` or `card_replaced` (plus `{ newestCardId }` so the web can scroll to it), `checks_running`, `checks_failed` or `open_items`. `403` when the user isn't an approver for this step. A repeated `idempotencyKey` returns the recorded decision with `200`.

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
  | { type: "step.updated"; step: StepKey }
  | { type: "project.updated" };
```

Events say what changed; the web re-reads the resource. They don't need to carry the full object.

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
