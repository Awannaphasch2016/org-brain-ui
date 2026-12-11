# Service Contracts

This is the integration specification for a backend implementer. The UI depends **only** on the interfaces in `src/services/contracts.ts` and the types in `src/domain/types.ts`. Two adapter families implement them: `src/services/mock/*` (browser simulation) and `src/services/http/adapters.ts` (REST + Server-Sent Events). Replacing the mock means making the HTTP adapter's endpoints behave as described here.

## 1. Conventions

- Every method is `async` except subscriptions and `SystemService.getConnectionState` / `LocalizationService`.
- Failures are thrown as `ServiceError` (never returned). Subscriptions return an `Unsubscribe` function.
- All timestamps are ISO-8601 strings (`ISODateString`).
- **Identifiers are opaque strings.** The UI never parses them; it only compares and URL-encodes them (`encodeURIComponent` in links, `decodeURIComponent` in routes). Types: `OrganizationId`, `UserId`, `RoleId`, `ProjectId`, `MessageId`, `QuestionId`, `ReviewId`, `DocumentId`, `InputNodeId`, `PreviewBuildId`. (The mock happens to use prefixes such as `prj_`, `q_`, `rev_`, `in_` and `<projectId>__<key>` for documents; do not rely on that.)
- IDs referenced from one entity must resolve through the corresponding service: `Message.questionIds` → `QuestionService`, `Message.reviewId` → `ApprovalService`, `Review.requiredDocumentIds` → `DocumentService.list`, `Answer.attachmentIds` → `ProjectInputService.list`.

## 2. Errors

```ts
type ServiceErrorCode = "validation" | "unauthenticated" | "permission" | "not_found" | "conflict" | "unavailable";
class ServiceError extends Error {
  code: ServiceErrorCode;
  details?: { fieldErrors?: Record<string, string>; conflictId?: string; reason?: string;
    newestCardId?: string; files?: { name: string; reason: string }[] };
}
```

`details.reason` carries Org Brain's machine-readable refusal (`hasErrorReason(e, "invitation_closed")`).

| Code | Meaning | UI handling |
|---|---|---|
| `validation` | Input rejected. `fieldErrors` maps field → reason token | Inline message (field or card); some cards show `message` verbatim |
| `unauthenticated` | HTTP 401: not signed in, or the sign-in expired (#61) | "You're signed out" state with "Your sign-in has expired or wasn't recognised. Sign in again." and a **Sign in** link back to the page; or toast |
| `permission` | HTTP 403: signed in, but lacks the capability / not a member | "You don't have access…" state, no retry; or toast |
| `not_found` | Target missing or not visible | "Not found" / "File no longer available" |
| `conflict` | Duplicate name (`conflictId` = existing entity), stale document version, AI lock, question already locked | Duplicate dialog, conflict notice, toast |
| `unavailable` | Backend unreachable | Toast for a single call; connection gate for a sustained outage |

`fieldErrors` tokens used by the UI/mock: `name: required|invalid|format|duplicate`, `members: min_one`, `repositories: required|naming`, `answer: required|min_one`, `reason: required`, `value: required`, `text: required` (replies).

`details.reason` carries the backend's machine-readable reason. The UI maps `not_ready` → "Approve isn't available yet: checks are running or failed, or open items are due.", `card_closed` / `card_replaced` → "This card is no longer open: it was decided, or a newer card replaced it. Nothing was recorded. Use the newest card.", `run_changed` → "This run has changed since you looked. The status line shows where it is now.", `reply_blocked_by_card` → "This step is waiting for a decision on its card, so a message here would not reach the agent. Use the buttons on the card.", `file_type` / `file_size` / `file_count` (with `details.files`) → one line per file (see ReplyService), `slack_account_needed` / `no_thread` → "This action isn't available on the web yet."; other errors fall back to the `code` message.

## 3. Capabilities

```ts
type Capability = "project.view" | "project.cancel" | "question.answer" | "stage.review"
  | "document.edit" | "inputs.manage" | "settings.view" | "run.continue" | "run.reply";
interface ProjectAccess { projectId; userId; roleId; capabilities: Capability[] }
```

- **The backend computes capabilities** for (user, project) and returns them from `MembershipService.getAccess`. The UI never checks role names or role ids to authorize anything; it calls `can(capability)` from `ProjectProvider`.
- **Terminal projects are read-only**: for `completed`, `cancelled` and `rejected` return at most `project.view` and `settings.view`. For `failed` return at most `project.view`, `settings.view`, `project.cancel`.
- The backend must still enforce every rule on mutation; the UI hides controls but is not the authority.

| Capability | UI gated by it |
|---|---|
| `project.view` | (implicit; non-members get `permission` errors) |
| `project.cancel` | Settings → Cancel project |
| `question.answer` | Answer form (plus: user ∈ `Question.assigneeIds`, not historical); answer attachments |
| `stage.review` | Backend input to `ReviewerContext.canDecide` (UI uses `canDecide`) |
| `document.edit` | Document *Edit* (plus: stage active, not `lockedByAi`, project not completed/cancelled/rejected) |
| `inputs.manage` | Upload, new folder, rename, move, delete, replace; backend also reflects it in `InputNode.editable` |
| `settings.view` | Settings link in the project header |
| `run.continue` | *Check now* and *Try again* on the agent-run status line (D3): members who may reply in the thread, as Slack's `thread.reply`. Others see the run's state without the buttons |
| `run.reply` | The reply composer at the bottom of the current step's conversation (D4): members who may reply in the thread, as Slack's `thread.reply`. Without it there is no composer |

Other server-computed per-viewer flags: `ReviewerContext.canDecide`, `DocumentSummary.editable`, `InputNode.editable`, `Question.assigneeIds`, `Review.eligibleReviewerIds`, `ProjectSummary.pendingForMe`.

## 4. Services

Notation: `→` return type. HTTP column is the mapping implemented in `src/services/http/adapters.ts` (paths relative to `NEXT_PUBLIC_WEWEBPLUS_API_URL`, `:id` = ProjectId).

### ProjectService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `list()` | `ProjectSummary[]` | `GET /projects` | Projects the user is a member of, with `pendingForMe` = unanswered attention items for this user |
| `get(projectId)` | `Project` | `GET /projects/:id` | `permission` if not a member, `not_found` if unknown |
| `create(input: CreateProjectInput)` | `Project` | `POST /projects` body `CreateProjectInput` | Validates name, ≥1 member, both repositories, ISO repo name = `<app>-iso-29110-deliverables`. Materializes staged inputs (map `tempId`/`parentTempId` to real ids), starts Stage 1 (`status: running`, stage 1 `active`, others `locked`) |
| `cancel(projectId)` | `Project` | `POST /projects/:id/cancel` | Requires `project.cancel`; `validation` if already completed/cancelled/rejected. Irreversible; see interactions §11 |
| `recordAccess(projectId)` | `void` | `POST /projects/:id/access` | Updates `lastAccessedAt` for sidebar ordering |
| `subscribeList(listener)` | `Unsubscribe` | SSE `GET /events/projects` | Any event = "reload `list()`". Fire when a project is created, its status/stage/summary changes, or the user's pending counts change |

### MembershipService

| Method | → | HTTP |
|---|---|---|
| `getSession()` | `CurrentSession { organization: { id, name, hasSlack }, user, capabilities: ("project.create" \| "org.manage")[] }` | `GET /session` |
| `listOrganizationUsers()` | `User[]` | `GET /organization/users` |
| `listRoles()` | `Role[]` | `GET /organization/roles` |
| `listMembers(projectId)` | `ProjectMember[]` | `GET /projects/:id/members` |
| `getAccess(projectId)` | `ProjectAccess` | `GET /projects/:id/access` |

### InvitationService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `accept(token, name?)` | `{ organizationId, userId }` | `POST /web/invitations/accept` | `conflict` with `reason: "invitation_closed"` when used, expired, unknown or for someone else. Mock: a link from `createLink` works once, until it expires; any other token is refused, except `demo-*` (always accepted, for demos) |
| `createLink(orgId, jobRole?)` | `{ url, expiresAt }` | `POST /web/orgs/:orgId/invitations` | `org.manage` only. Mock: `<origin>/invite/mock-<random>`, 7 days, stored so it works once |
| `sendSlackSignInLinks(orgId)` | `{ sent: slackId[], skipped: { slackId, why }[] }` | `POST /web/orgs/:orgId/sign-in-links` | `org.manage` only. Mock: every mock user sent, none skipped |

### StageService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `list(projectId)` | `StageView[]` (10, in order: `tor`, `plan`, `srs`, `arc`, `iss`, `bld`, `tst`, `uat`, `rel`, `cls`) | `GET /projects/:id/stages` | `StageView = StageState & { tabs: WorkspaceTab[] }` |
| `get(projectId, stage)` | `StageView` | `GET /projects/:id/stages/:stage` | |

`WorkspaceTab = "preview" | "code" | "deliverables"`; order = display order, first = default.

### ConversationService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `listMessages(projectId, stage)` | `Message[]` | `GET /projects/:id/stages/:stage/messages` | Chronological. While streaming, return the **partial** `content` with `streaming: true` |
| `subscribe(projectId, listener)` | `Unsubscribe` | SSE `GET /projects/:id/events` | Project-scoped `ConversationEvent` stream (see §5) |

### QuestionService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `get(questionId)` | `Question` | `GET /questions/:qid` | |
| `listForStage(projectId, stage)` | `Question[]` | `GET /projects/:id/stages/:stage/questions` | All questions of the stage (any status) |
| `submitAnswer(questionId, { value, attachmentIds })` | `Question` | `PUT /questions/:qid/answer` | Requires `question.answer` and assignment. `conflict` if `locked`/`closed`; `validation` on type mismatch or empty answer, unknown attachment. Sets `status: answered`, `answer.{answeredBy, answeredAt}`; allowed again while `answered` (edit during grace); clears the user's draft |
| `getDraft(questionId)` | `QuestionDraft \| null` | `GET /questions/:qid/draft` | Per user |
| `saveDraft(questionId, { value?, attachmentIds })` | `void` | `PUT /questions/:qid/draft` | Server sets `savedAt` |
| `clearDraft(questionId)` | `void` | `DELETE /questions/:qid/draft` | |

Server-side lifecycle the UI expects: questions of one batch become `locked` together when the AI resumes, after (a) all are `answered`, (b) all attachments are `processing: "ready"`, (c) a grace period has elapsed. On cancel/failure/completion: `answered` → `locked`, `open` → `closed`.

### ApprovalService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `get(reviewId)` | `Review` | `GET /reviews/:rid` | |
| `listForStage(projectId, stage)` | `Review[]` | `GET /projects/:id/stages/:stage/reviews` | All rounds, ascending `round` |
| `getReviewerContext(reviewId)` | `ReviewerContext` | `GET /reviews/:rid/me` | `{ canDecide, myDecision? }` for the caller |
| `approve(reviewId)` | `Review` | `POST /web/projects/:id/cards/:rid/decision` `{ action: "approve", idempotencyKey }` | `permission` if not eligible; `conflict` reason `not_ready` while `approveBlockedBy` is set; `conflict` reason `card_closed`/`card_replaced` when not pending. Applies policy `all`/`any` |
| `requestRevision(reviewId, reason)` | `Review` | same, `action: "revise"`, `reason` | Reason required. Sets `status: revision_requested`; the AI revises and a new round follows |
| `reject(reviewId, reason)` | `Review` | same, `action: "reject"`, `reason` | Reason required; not on the Project plan card. Terminal: `status: rejected`, the pull request is closed, nothing is merged, the project becomes `rejected` |
| `rejectDraft(reviewId, reason?)` | `Review` | same, `action: "reject-draft"` | Project plan card only (`Review.allowsRejectDraft`), in place of Reject. Sets `status: draft_rejected`; the project continues and the AI drafts the plan again |

Each decision method takes an optional `{ idempotencyKey }` (`DecisionOptions`). The review card sends one key per decision and reuses it for repeated presses of that decision until one fails, so a double click is recorded once; a repeated key returns the earlier result. The HTTP adapter sends the key (or a new one: 32 random `[A-Za-z0-9]` characters) as the `Idempotency-Key` header and as `idempotencyKey` in the body, and reuses it when it retries after a network failure; after the decision it re-reads the review. It learns each review's project id from `get`/`listForStage` (or reads the review first). See `web-api.md` §3.

`ReviewStatus = pending | approved | revision_requested | draft_rejected | rejected | superseded`. A card replaced by a newer one is `superseded` with `Review.replacedById` naming the newer card (D8). `ReviewDecision.decision = approved | revision_requested | draft_rejected | rejected`. `ReviewDecision.simulated` must never be set by a real backend.

Server-computed on every `Review`: `verification` (the mandatory checks; `outcome: running | pass | warning | fail | info`), `openItems: { id, text, dueBy }[]`, `canApprove`, `approveBlockedBy?: { reason: checks_running | checks_failed | open_items; detail }` (`detail`: "x of y" finished, the failed check's name, or the number of items due), `autoFixesLeft` (automatic send-backs left after a failed check, at most 2 per step) and `allowsRejectDraft`. `ProjectStatus` includes the terminal `rejected`.

### RunService (agent runs, D3)

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `getCurrent(projectId)` | `AgentRun \| null` | `GET /web/projects/:id` (its `run`) | The latest agent run of the project's current step |
| `checkNow(runId)` | `RunCheckResult` (`{ message }`) | `POST /web/projects/:id/runs/check` → `200 { checked, message }` | Requires `run.continue`. On a run that may have stopped: starts it again, or finds it still running; `message` says which and is shown as given |
| `retry(runId)` | `void` | `POST /web/projects/:id/runs/retry` → `202 { started }` | Requires `run.continue`. On a `failed` or `stopped_before_start` run: the agent continues in a new run, followed through `run.updated`. `409 not_started` + `message` when it could not start |

Both actions answer `conflict` reason `run_changed` when the run is no longer the step's current run (or, for `retry`, has not stopped). The HTTP adapter learns each run's project from `getCurrent` (Org Brain's routes are per project).

```ts
type AgentRunStatus = "starting" | "running" | "waiting_for_answer" | "may_have_stopped"
  | "failed" | "stopped_before_start" | "finished";
interface AgentRun {
  id: RunId;                       // Org Brain: the agent session id
  projectId: ProjectId;
  step: StageKey;
  status: AgentRunStatus;
  progress?: { current: number; total: number; label: string };   // "stage k of n: <label>"
  startedAt: ISODateString;        // elapsed time is shown from here
  lastActivityAt: ISODateString;   // may_have_stopped: no activity for 10 minutes
  error?: string;                  // failed: shown with Try again
}
```

The adapter maps Org Brain's project-view states (`running`, `stalled`, `waiting`, `failed`, `workflow_unknown`) to `AgentRunStatus`; anything else (`done`, `decision`, `revision`) is `finished`, which shows no line.

### ReplyService (replies to the agent, D4)

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `send(projectId, { text, files })` | `void` | `POST /web/projects/:id/replies` with `{ text, files?: { name, text }[] }` → `202 { started: true }` | Requires `run.reply`. Posts the member's reply, with its files, to the current step's agent; a run that may have stopped, failed or replied without a card continues. The reply arrives as a `Message` (`author.type: "user"`, `kind: "text"`, `files: ReplyFile[]`) through `message.created`; the run through `run.updated` |

```ts
interface ReplyInput { text: string; files: ReplyFileInput[] }          // text required
interface ReplyFileInput { name: string; text: string; size: number }   // read in the browser as UTF-8
interface ReplyFile { name: string; path: string; url?: string; size: number }   // on Message.files
// REPLY_FILE_TYPES = .md .txt .csv .json; REPLY_MAX_FILE_BYTES = 1 MB; REPLY_MAX_FILES = 5
```

Refusals: `conflict` reason `reply_blocked_by_card` while an approval card waits on the step (Org Brain's `409 card_waiting`, mapped by the HTTP adapter; the composer is already off then); `conflict` `not_started` with a message, shown as given; `validation` with `reason` `file_type` / `file_size` / `file_count` and `details.files: { name, reason }[]` (Org Brain's `400` with `files`), or `fieldErrors.text: required`. The composer checks the same file rule before upload (`replyFileProblem`, `src/lib/reply-files.ts`), so the server's file refusals are a backstop.

### DocumentService (ISO work products)

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `getStructure(projectId)` | `DeliverableStructure` | `GET /projects/:id/deliverables/structure` | Folder tree with `documentIds`; `representative: true` while the structure is a placeholder |
| `list(projectId)` | `DocumentSummary[]` | `GET /projects/:id/documents` | |
| `get(projectId, documentId)` | `DocumentContent` | `GET /projects/:id/documents/:did` | Markdown `content` |
| `save(projectId, documentId, { content, baseVersion })` | `DocumentContent` | `PUT /projects/:id/documents/:did` | Requires `document.edit`; `permission` if the stage is not active; `conflict` if `lockedByAi` or `version !== baseVersion`. Increments `version` |
| `download(projectId, documentId)` | `{ filename, blob }` | `GET /projects/:id/documents/:did/download` | Filename from `Content-Disposition` |

### ProjectInputService (original client materials)

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `list(projectId)` | `InputNode[]` (flat, `parentId` links) | `GET /projects/:id/inputs` | Excludes deleted nodes |
| `get(projectId, nodeId)` | `InputFileContent { node, text \| null }` | `GET /projects/:id/inputs/:nid` | `text` = content or extracted text; `null` when not previewable. `not_found` for deleted |
| `createFolder(projectId, parentId, name)` | `InputNode` | `POST /projects/:id/inputs/folders` `{ parentId, name }` | `validation` (empty/invalid chars `\ / : * ? " < > \|`), `conflict` (sibling name) |
| `upload(projectId, parentId, files, strategy?)` | `InputNode[]` | `POST /projects/:id/inputs/files` `{ parentId, files: UploadInputFile[], strategy? }` | Same-name file and no strategy → `conflict` with `conflictId`. `replace` keeps the node id; `rename` stores as `name (1).ext`. New files start `processing: not_ready` |
| `uploadAnswerAttachment(projectId, file)` | `InputNode` | `POST /projects/:id/inputs/answer-attachments` body `UploadInputFile` | Requires `question.answer`. Creates the root system folder "Human Answer Attachments" if missing; auto-renames duplicates |
| `rename(projectId, nodeId, name)` | `InputNode` | `PATCH /projects/:id/inputs/:nid` `{ name }` | System folder → `validation` |
| `move(projectId, nodeId, newParentId)` | `InputNode` | `PATCH /projects/:id/inputs/:nid` `{ parentId }` | No cycles; name conflicts → `conflict` |
| `remove(projectId, nodeId)` | `void` | `DELETE /projects/:id/inputs/:nid` | Recursive for folders; system folder → `validation`. Historical references must keep working (viewer shows "no longer available") |
| `replaceFile(projectId, nodeId, file)` | `InputNode` | `PUT /projects/:id/inputs/:nid/content` body `UploadInputFile` | Keeps name and id; re-processes |
| `saveText(projectId, nodeId, text)` | `InputNode` | `PUT /projects/:id/inputs/:nid/text` `{ text }` | Text files only; re-processes |
| `download(projectId, nodeId)` | `{ filename, blob }` | `GET /projects/:id/inputs/:nid/download` | |
| `proposeOrganization(files: StagedInputNode[])` | `StagedInputNode[]` | `POST /setup/inputs/organize` `{ files }` | Setup only, before a project exists. Keep existing folders and nested files; group loose top-level files into new folders; return the full staged tree |

`UploadInputFile = { name, mimeType, size, text: string \| null }`. **Gap:** the contract carries only text content; binary bytes are not part of the payload (see §9).

### PreviewService

| Method | → | HTTP |
|---|---|---|
| `get(projectId, target: "application")` | `PreviewInfo` | `GET /projects/:id/previews/:target` |

`PreviewInfo`: `status: "preparing" | "ready"`, `buildId`, `url` (iframe src), `origin` (required origin of frame messages), `verifiedAt`, `screens: { id, name, path }[]`, `newerBuildInProgress`. Only verified builds may be returned as `ready` for `application`. **The UI appends `&screen=<id>` (and `&standalone=1`, `&r=<ts>`) to `url`, so `url` must already contain a query string.**

### CodeService

| Method | → | HTTP |
|---|---|---|
| `getTree(projectId)` | `CodeTreeNode[]` | `GET /projects/:id/code/tree` |
| `getFile(projectId, path)` | `CodeFile { path, language, content }` | `GET /projects/:id/code/file?path=<encoded>` |

### GitHubIntegrationService (organization-level)

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `getConnection()` | `GitHubConnection` | `GET /integrations/github` | |
| `connect()` | `GitHubConnection` | `POST /integrations/github/authorize` → `{ authorizeUrl }`; UI opens it in a popup (`window.open`, name `wewebplus-github`); then `GET /integrations/github?await=true` | The `await=true` call must block (long-poll) until authorization completes or fails |
| `listRepositories()` | `GitHubRepository[]` | `GET /integrations/github/repositories` | `permission` if not connected. Includes `empty`, `accessible`, `private` |
| `createRepository(name)` | `GitHubRepository` | `POST /integrations/github/repositories` `{ name, private: true }` | `validation` name `^[A-Za-z0-9._-]{1,100}$`, `conflict` if exists |
| `validateRepository(repositoryId, role, applicationRepositoryName?)` | `RepositoryValidation` | `POST /integrations/github/repositories/validate` `{ repositoryId, role, applicationRepositoryName }` | Checks `accessible`, `private`, `empty`, and for `iso_deliverables` also `naming` |

### HandoffService (Closure)

| Method | → | HTTP |
|---|---|---|
| `get(projectId)` | `HandoffRecord` | `GET /projects/:id/handoff` |

The service keeps its earlier name; it serves what closing the project produced (the Closure summary). `HandoffRecord.state: not_started | finalizing | completed | failed`, both repositories, `commitSha` (the released commit), `releaseId` and `productionUrl` (once Release started the production deployment), `ciVerification`, `publishedAt`, `completedAt`, `publishedDocumentIds`, `approvalCount`, `guides` (`setup` | `release` | `closure` documents).

### AttentionService

| Method | → | HTTP | Semantics |
|---|---|---|---|
| `list()` | `AttentionItem[]` | `GET /me/attention` | Questions assigned to the user (`open` → `unanswered`; answered by the user → `answered`) and reviews (eligible & pending & undecided → `unanswered`; decided by the user → `answered`). Sort by `activityAt` desc. `stage` must be the stage that contains the card |
| `subscribe(listener)` | `Unsubscribe` | SSE `GET /events/attention` | Any event = reload |

### SystemService

| Method | → | Notes |
|---|---|---|
| `getConnectionState()` | `"online" \| "unavailable"` | Synchronous |
| `subscribeConnection(listener)` | `Unsubscribe` | HTTP adapter: after **3 consecutive network failures** it switches to `unavailable` and probes `GET /health` every 5 s; first OK response → `online` |

### LocalizationService

`getLocale()`, `setLocale(locale)`, `supportedLocales()` → `["en", "th"]`. Both adapters persist the choice in `localStorage["wewebplus.locale"]`; there is no backend call.

## 5. Subscriptions and events

```ts
type ConversationEvent =
  | { type: "message.created" | "message.updated"; projectId; messageId }
  | { type: "message.delta"; projectId; messageId; delta }
  | { type: "question.updated"; projectId; questionId }
  | { type: "review.updated"; projectId; reviewId }
  | { type: "stage.updated"; projectId; stage }
  | { type: "project.updated" | "documents.updated" | "inputs.updated" | "preview.updated"
      | "code.updated" | "handoff.updated"; projectId }
  | { type: "run.updated"; projectId; runId };
```

**Events are invalidation signals.** The UI does not patch state from event payloads (it ignores `delta`); it re-runs the relevant `list`/`get` calls, coalescing bursts into one reload per microtask and discarding stale responses. Therefore every read endpoint must reflect the new state by the time the event is delivered.

| Emit when | Event | Re-loaded by |
|---|---|---|
| Message posted / streaming chunk / finished / queue status changed | `message.created` / `message.delta` / `message.updated` | Conversation; finalization card (`message.updated`) |
| Question created, answered, locked, closed | `question.updated` | Conversation, project context |
| Review created, decision, check finished, status change | `review.updated` | Conversation, review card, project context |
| Stage started/completed | `stage.updated` | Project context, conversation, ISO tree, document viewer |
| Project status/summary changed | `project.updated` | Project context, conversation, review card, viewers |
| Document created/revised/locked/processing changed | `documents.updated` | ISO tree, review card, document viewer |
| Input added/changed/processed | `inputs.updated` | Inputs manager, question attachments, input viewer, conversation |
| New preview build or build-in-progress flag | `preview.updated` | Preview tab |
| Generated code changed | `code.updated` | Code explorer |
| Handoff record changed | `handoff.updated` | Finalization card |
| Agent run started, changed state or stage, stopped, resumed | `run.updated` | Agent-run status line |

Project list and attention streams (`/events/projects`, `/events/attention`) carry no required payload; any message triggers a reload.

**SSE format (HTTP adapter).** `EventSource` with `withCredentials: true`; the default `message` event carries one JSON `ConversationEvent` per `data:` line. Of the named SSE events, only Org Brain's `event: run` is handled: it becomes `run.updated` (with an empty `runId`; the status line re-reads the run). Other named events are ignored. The browser's native reconnection is relied upon; a reconnect does not replay missed events, so the backend should send a `project.updated` (or the UI should be extended to reload) after reconnect.

## 6. HTTP adapter conventions

- Base URL: `NEXT_PUBLIC_WEWEBPLUS_API_URL` (default `/api`); all requests `credentials: "include"` (cookie session).
- JSON bodies with `Content-Type: application/json` (FormData is passed through if ever used).
- Success: `204` → `undefined`; otherwise the body **must** be JSON. (A `200` with an empty body fails to parse and surfaces as a generic error — `void` endpoints should return `204`.)
- Error status → code: `400, 422` → `validation`; `401, 403` → `permission`; `404` → `not_found`; `409` → `conflict`; `503` and any other non-2xx → `unavailable`. Error body (optional): `{ error: { code, message, reason?, fieldErrors? } }` (Org Brain, web-api.md) or the older flat `{ message?, fieldErrors?, conflictId? }` — it becomes `ServiceError.details`.
- Every request carries `Authorization: Bearer <Clerk session token>` when a Clerk session exists (`window.Clerk.session.getToken()`).
- Downloads: binary body, filename from `Content-Disposition: …filename="x"`.
- Health probe: `GET /health` → 2xx when reachable.

### Endpoint index

| Method | Path |
|---|---|
| GET | `/session`, `/organization/users`, `/organization/roles`, `/me/attention`, `/health` |
| GET / POST | `/projects` |
| GET | `/projects/:id`, `/projects/:id/members`, `/projects/:id/access`, `/projects/:id/stages`, `/projects/:id/stages/:stage` |
| POST | `/projects/:id/cancel`, `/projects/:id/access` |
| GET | `/projects/:id/stages/:stage/messages`, `/projects/:id/stages/:stage/questions`, `/projects/:id/stages/:stage/reviews` |
| GET | `/questions/:qid` |
| PUT | `/questions/:qid/answer` |
| GET / PUT / DELETE | `/questions/:qid/draft` |
| GET | `/reviews/:rid`, `/reviews/:rid/me` |
| POST | `/web/projects/:id/cards/:rid/decision` |
| GET | `/web/projects/:id` (agent run) |
| POST | `/web/projects/:id/runs/check`, `/web/projects/:id/runs/retry` |
| POST | `/web/projects/:id/replies` (JSON: text and files as UTF-8 text) |
| GET | `/projects/:id/deliverables/structure`, `/projects/:id/documents`, `/projects/:id/documents/:did`, `/projects/:id/documents/:did/download` |
| PUT | `/projects/:id/documents/:did` |
| GET | `/projects/:id/inputs`, `/projects/:id/inputs/:nid`, `/projects/:id/inputs/:nid/download` |
| POST | `/projects/:id/inputs/folders`, `/projects/:id/inputs/files`, `/projects/:id/inputs/answer-attachments`, `/setup/inputs/organize` |
| PATCH / DELETE | `/projects/:id/inputs/:nid` |
| PUT | `/projects/:id/inputs/:nid/content`, `/projects/:id/inputs/:nid/text` |
| GET | `/projects/:id/previews/:target`, `/projects/:id/code/tree`, `/projects/:id/code/file?path=` |
| GET / POST | `/integrations/github` (GET, `?await=true`), `/integrations/github/authorize` (POST), `/integrations/github/repositories` (GET, POST), `/integrations/github/repositories/validate` (POST) |
| GET | `/projects/:id/handoff` |
| SSE | `/events/projects`, `/events/attention`, `/projects/:id/events` |
| POST | `/web/invitations/accept`, `/web/orgs/:orgId/invitations`, `/web/orgs/:orgId/sign-in-links` |

## 7. Domain notes for implementers

- **Stage progression** is entirely backend-driven. Approval of a stage review completes that stage, posts a `completion` message, activates the next stage, and emits `stage.updated` for both stages. Approving the Feature-issue plan first creates the GitHub issues and sets up hosting and the database; approving Release first starts the production deployment (each reported as status messages). Approval of the Closure card (`Review.kind = "closure"`, eligible reviewers: the PM only) starts closing the project instead.
- **Statuses**: derive `running` / `waiting_for_human` (open question batch) / `in_review` (pending review); `finalizing`, `completed`, `failed`, `cancelled`, `rejected` are explicit.
- **Message references** (`Reference`): `document` → DocumentId, `input` → InputNodeId, `preview` → screen id, `code` → file path, `external` → absolute URL.
- **Grouped questions** share `groupId`; the posting `question` message carries all `questionIds` and may carry the group title in `content` (also `Question.groupTitle`).
- **Re-review**: new `Review` with `round + 1`, `changesSinceLastRound`, `changedDocumentIds`; documents changed carry `changedInRound`.
- **UAT**: `Review.uatScenarios`; evidence documents should also be in `requiredDocumentIds`.
- **Finalization**: a `finalization` message whose `finalization` field moves `finalizing → completed | failed`, emitted with `message.updated`; `HandoffRecord` and project status updated in step.

## 8. Preview iframe contract

Defined in `src/components/preview/protocol.ts`; reference runtime `public/preview/runtime.html`.

**Frame setup.** `<iframe src={PreviewInfo.url + "&screen=<id>"} sandbox="allow-scripts allow-same-origin allow-forms" referrerPolicy="no-referrer">`. Real previews must be served from a **separate origin** (the mock is same-origin, which makes the sandbox ineffective). The runtime learns the host origin from its URL (mock: `host=<origin>` query parameter) and must only post to that origin.

**Host → preview** (`source: "wewebplus-host"`, sent with `targetOrigin = PreviewInfo.origin`, or `"*"` if `origin` is absent):

| `type` | Payload | Effect |
|---|---|---|
| `navigate` | `screenId` | Show that screen and reply `navigated` |
| `flash` | `componentId` | Scroll into view and pulse-highlight |

**Preview → host** (`source: "wewebplus-preview"`):

| `type` | Payload | Host effect |
|---|---|---|
| `ready` | `screenId`, `path` | Frame ready; pending focus requests (`navigate`, `flash`) are sent |
| `navigated` | `screenId`, `path` | Update screen selector and location bar |

**Validation (both sides).** The host accepts a message only if `event.source === iframe.contentWindow`, `event.origin === PreviewInfo.origin`, `data.source === "wewebplus-preview"`, `type` is known, and the payload shape is valid; everything else is ignored. The runtime accepts only messages from `window.parent` at the declared host origin with `source === "wewebplus-host"`. The preview is view-only: there is no component selection. Opened standalone (`&standalone=1`) the runtime posts nothing.

Elements in a real preview should expose stable component ids so `flash` (from message references) can find them.

## 9. Replacing mocks with real adapters — checklist

1. Set `NEXT_PUBLIC_WEWEBPLUS_ADAPTER=http` and `NEXT_PUBLIC_WEWEBPLUS_API_URL`. No component changes are needed; `src/services/mock` is then not instantiated.
2. Implement every endpoint in §6 with the JSON shapes from `src/domain/types.ts`; `void` endpoints return `204`.
3. Return errors with the status → code mapping and `{ message, fieldErrors, conflictId }` bodies.
4. Compute `capabilities` per (user, project) server-side and enforce them on every mutation; reduce them for terminal and failed projects.
5. Compute per-viewer fields: `pendingForMe`, `ReviewerContext`, `editable`, attention items.
6. Emit the SSE events in §5 after state is committed; make list endpoints reflect partial streaming content.
7. Implement the question batch lock (answers + attachments Ready + grace period), review policy, checks and open-items gating server-side.
8. Serve previews from an isolated origin implementing §8; return `PreviewInfo.url` with an existing query string and `origin`.
9. Implement GitHub App authorization (`authorize` + long-poll `?await=true`), repository validation, and publication at Closure; never publish before Closure approval, and never deploy to production before Release approval.
10. Provide `GET /health`.
11. Close the gaps the current contract leaves open:
    - **Binary uploads**: `UploadInputFile` has no byte payload; add multipart (`FormData`) or a pre-signed upload step for binaries (the HTTP adapter already passes `FormData` through unchanged).
    - **SSE reconnect**: decide on replay (`Last-Event-ID`) or a resync event.
    - **Escalation visibility**: `InputNode` has no field for "processing failed / escalated"; add one if the UI should show it (an `inputs.escalated` string already exists in the dictionaries).
12. Note that `src/services/index.ts` imports both adapter families statically, so the mock code is still bundled in an `http` build (it is just never initialized). Switch to a dynamic import or a build-time alias if the bundle should exclude it.
