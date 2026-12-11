# Component Catalog

All feature components are client components that obtain services via `useServices()` and strings via `useI18n()`. None import adapter code.

## App shell — `src/components/app`

| Component | Responsibility | Key props |
|---|---|---|
| `Providers` (`providers.tsx`) | Client-only root (renders `AppSkeleton` until mounted). Order: `ServicesProvider` → `I18nProvider` → `TooltipProvider` → `ConnectionGate` → `SessionProvider`. The `Toaster` (bottom-right) is in the root layout, so a toast survives navigating from `/invite` into the app | `children` |
| `SessionProvider` / `useSession()` (`session.tsx`) | Loads session, organization users and roles once; exposes `userById`, `roleById` | `fallback` |
| `ConnectionGate` | Blocking outage overlay; keeps children mounted and `inert` | `children` |
| `TopBar`, `Logo` | Brand, Home, Waiting on You with unanswered count, mock badge, language menu, account menu (user + organization) | — |
| `SkipLink` | "Skip to main content" → `#main` | — |
| `AppSkeleton` | Pre-mount placeholder | — |

## Project — `src/components/project`

| Component | Responsibility | Key props |
|---|---|---|
| `ProjectShell` | Sidebar + `ProjectProvider` keyed by project id | `projectId` |
| `ProjectProvider` / `useProject()` | Loads project, access, stages; provides `can(capability)` and `readOnly` (completed/cancelled); records access | `projectId` |
| `ProjectSidebar` | Recent-access ordered project list, search, collapse to icon rail with tooltips, status dots, pending badges | `activeProjectId` |
| `ProjectHeader` | Name, current stage, status badge, members popover, settings link, tracker | `viewing?: StageKey` |
| `StageTracker` | Navigation across the ten ISO steps with short labels (completed/active links, locked disabled) | `viewing?` |

## Workspace — `src/components/workspace`

| Component | Responsibility | Key props |
|---|---|---|
| `StageWorkspace` | Resolves stage + tab from URL, locked/not-found states, banners, builds the `WorkspaceController`, lays out conversation and tabs | `stage: string` |
| `WorkspaceContext` / `useWorkspace()` | Controller shared by conversation and tabs: `projectId`, `stage`, `historical`, `activeTab`/`setTab`, `focusPreview(screenId, componentId?)`, `focusCode(path)`, `documentHref(id)`, `inputHref(id)` | — |
| `WorkspacePanel` | Right-hand tabs (Preview / Code / Deliverables), fixed width or full width | `tabs`, `fullWidth`, `onFullWidthChange` |

## Conversation — `src/components/conversation`

| Component | Responsibility | Key props |
|---|---|---|
| `ConversationPanel` | Loads messages, questions and reviews for the stage; live updates; stick-to-bottom; deep-link focus (`?question=`/`?review=`); live-region announcements; read-only hint; the current step's `RunStatusLine` below the timeline, in place of "AI is working…"; the current step's `ReplyComposer` at the bottom | — |
| `RunStatusLine` | The agent-run status line (D3): Slack's wording per `AgentRunStatus`, progress bar and elapsed time while running, last activity while it may have stopped; *Check now* / *Try again* for `run.continue` only (toast with the check's answer; `run_changed` toast). Renders nothing for `finished`. `useCurrentRun(projectId)` loads `RunService.getCurrent` and reloads on `run.updated` | `run: AgentRun` |
| `ReplyComposer` | The reply composer (D4), for `run.reply` only (renders nothing otherwise): state line (card waits, agent working, or a hint for waiting / stopped / replied without a card), textarea (Enter sends, Shift+Enter new line), *Attach files* with the file rule checked before upload (`replyFileProblem` in `src/lib/reply-files.ts`; files read as UTF-8), removable `FileChips`, *Send*, red error lines. `replyState(run, data, stage, streaming)` gives `card` / `running` / `open` | `state: ReplyState`, `run: AgentRun \| null` |
| `FileChips` | File chips (name, size; × to remove while composing; link when the file has a `url`) | `files`, `onRemove?`, `label` |
| `MessageItem` | Renders one message by `kind`; a member's message (`author.type: "user"`) as their reply with its `FileChips` | `message`, `data: ConversationData` |
| `QuestionGroup` | Single card or titled group of questions | `ids`, `data`, `title?` |
| `QuestionCard` | Answer form by type, suggestion, explanation, attachments, drafts, edit-during-grace, status pill; while open, the who-can line "You can answer this question." / "You cannot answer this question. Who can: <names>." (D10) | `question`, `nested?` |
| `ReviewCard` | Review content, deliverable links, *At a glance* facts (`Review.facts`), feature-issue table (`Review.featureIssues`), UAT table, checks, open items, reviewers & decisions; Approve gated by `approveBlockedBy`; Request revision, Reject draft (Project plan only), Reject; a note on what Approve does on the Feature-issue plan, Release and Closure cards; the Closure card (`kind = "closure"`) is titled "Closure approval" with *Approve and close the project*; while pending, the who-can line "You can approve this step." / "You cannot approve this step. Who can: <names>." (D10); one idempotency key per decision; closed-card toast with *Go to the newest card* and, on a superseded card, "Replaced by a newer card." (D8). Exports `useGoToCard()` (scroll to a card and highlight it, or open its stage) | `review` |
| `DecisionDialog` (internal) | Reason dialog for Request revision (required), Reject draft (optional) and Reject (required, terminal confirmation) | `mode`, `reviewId` |
| `FinalizationCard` | Closing the project / Project closed / Fail, after Closure is approved: what's done, production link, repos, released commit, CI link, next steps | `message` |
| `ReferenceChip`, `ReferenceList` | Clickable references by kind | `reference` / `references` |

## Deliverables, inputs, files

| Component | Path | Responsibility | Key props |
|---|---|---|---|
| `DeliverablesTab` | `deliverables/deliverables-tab.tsx` | ISO Deliverables / Project Inputs switch | — |
| `IsoTree`, `FolderNode` (internal) | same | Representative folder tree with document rows (Changed, AI lock, Ready/Not Ready, version, stage) | — |
| `InputsManager` | `inputs/inputs-manager.tsx` | Upload files/folders (drag-drop onto folders), new folder, open, download, replace, rename, move, delete, duplicate resolution | `inputHref(id)` |
| `FileTree` | `files/file-tree.tsx` | Generic accessible tree (`role="tree"`), sorting folders first, optional drag-move and file drop | `nodes`, `label`, `onOpen?`, `actions?`, `meta?`, `onMove?`, `onDropFiles?`, `defaultExpanded?` |
| `folderOptions` | same | Move-target list excluding a node and its descendants | `(nodes, excludeId)` |
| `NameDialog`, `MoveDialog`, `DeleteDialog`, `DuplicateDialog` | `files/file-dialogs.tsx` | Shared dialogs; Name/Move show thrown error messages inline | `open`, `onOpenChange`, `onSubmit`/`onConfirm`/`onChoose`, … |

## Viewers — `src/components/documents`

| Component | Responsibility | Key props |
|---|---|---|
| `DocumentPage` | ISO document view/edit; read-only reasons; version conflict; download | `documentId` |
| `InputFilePage` | Input view/edit (text), extracted-text view for binaries, replace, download | `nodeId` |
| `ViewerShell` | Full-width frame with *Back to workspace* (`?from=`), title, meta, actions, notice | `title`, `meta?`, `actions?`, `notice?` |
| `TextEditor` | Source textarea with live Markdown preview (split) or plain editor | `value`, `onChange`, `markdown`, `label` |
| `UnavailableFile`, `Notice`, `useBackHref()` | Deleted-file state, notice bar, back-target resolution | — |

## Preview and code

| Component | Path | Responsibility | Key props |
|---|---|---|---|
| `PreviewTab` | `preview/preview-tab.tsx` | Loads the `application` `PreviewInfo` (stages from Build on); preparing state | `fullWidth`, `onFullWidthChange` |
| `PreviewFrame` (internal) | same | Sandboxed iframe host, toolbar, focus requests, postMessage handling | `info` |
| `protocol.ts` | `preview/protocol.ts` | Message types, `parsePreviewMessage` validation | — |
| `CodeExplorer` | `code/code-explorer.tsx` | Read-only tree + file view with line numbers; honours `focusCode` | — |

## Pages

| Component | Path | Responsibility |
|---|---|---|
| `HomePage` | `home/home-page.tsx` | Project cards |
| `WaitingPage`, `attentionHref(item)` | `waiting/waiting-page.tsx` | Attention inbox; deep-link builder |
| `CreateProjectWizard` | `create/create-project-wizard.tsx` | Details, Members, Repos (`ReposStep`, `RepoPicker`), Inputs (`InputsStep`), Review folders (`OrganizeStep`) |
| `SettingsPage` | `settings/settings-page.tsx` | General (+ cancel), Members, Repositories. Members adds `InviteCard` for `org.manage`: invitation link with optional job role (read-only field, Copy, "Expires <date>") and, if `organization.hasSlack`, "Send sign-in links to Slack members" with the sent/skipped result |
| `InvitePage` | `invite/invite-page.tsx` | `/invite/:token`; own `ServicesProvider` + `I18nProvider` (no session: the person may not have joined yet); Clerk `useAuth` decides signed-out vs. Accept form |

## Common — `src/components/common`

| Component | Responsibility | Key props |
|---|---|---|
| `LoadingState` | Spinner + label (`role="status"`) | `label?`, `className?` |
| `EmptyState` | Icon, title, hint, action | `icon?`, `title`, `hint?`, `action?` |
| `ErrorState` | Permission / not-found / generic error with optional Retry | `error`, `onRetry?` |
| `errorMessage(t, error)` | Localized message from `ServiceError.code` | — |
| `StatusBadge` | `ProjectStatus` badge (spinner respects reduced motion) | `status` |
| `UserAvatar` | Initials avatar | `user?`, `size` |
| `Markdown` | GFM rendering with app typography; links open in a new tab | `children`, `compact?` |

## Hooks and utilities

| Item | Responsibility |
|---|---|
| `useLive(load, deps, subscribe?)` | Load data, reload on subscription callbacks (coalesced per microtask), keep previous data while reloading, ignore stale responses. Returns `{ data, error, loading, reload }` |
| `useProjectLive(projectId, load, deps, types?)` | `useLive` bound to `ConversationService.subscribe(projectId)` filtered by event types |
| `useNavigationGuard(active, message)` | Unsaved-change protection |
| `saveBlob(filename, blob)` | Trigger a browser download |
| `readUpload(file)` | Convert `File` to `UploadInputFile`; text-like files < 400 KB are read as text, others carry `text: null` |

## UI primitives — `src/components/ui`

shadcn/ui wrappers over Radix: `alert-dialog`, `avatar`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `input`, `label`, `popover`, `progress`, `radio-group`, `scroll-area`, `select`, `separator`, `skeleton`, `sonner`, `switch`, `tabs`, `textarea`, `tooltip`.
