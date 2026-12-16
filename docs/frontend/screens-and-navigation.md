# Screens and Navigation

## Route table

All routes except sign-in, sign-up and `/invite/:token` live under the `(app)` route group, which renders the skip link and the top bar. Dynamic segments are URL-encoded by the UI (`encodeURIComponent`) and decoded by the route.

| URL pattern | Component | Notes |
|---|---|---|
| `/` | `HomePage` | Project cards |
| `/waiting` | `WaitingPage` | Cross-project attention inbox |
| `/projects/new` | `CreateProjectWizard` | No project sidebar |
| `/projects/:projectId` | redirect | `router.replace` to `/projects/:projectId/stages/:currentStage` |
| `/projects/:projectId/stages/:stage` | `StageWorkspace` | `?tab=`, `?question=`, `?review=`. `:stage` is a step key: `tor`, `plan`, `srs`, `arc`, `iss`, `bld`, `tst`, `uat`, `rel`, `cls` |
| `/projects/:projectId/documents/:documentId` | `DocumentPage` | `?from=` |
| `/projects/:projectId/inputs/:nodeId` | `InputFilePage` | `?from=` |
| `/projects/:projectId/settings` | `SettingsPage` | `?section=` |
| `/invite/:token` | `InvitePage` | Outside `(app)`, public in `proxy.ts`. Signed out: "Sign in to accept" / "Create an account" → `/sign-in` / `/sign-up` with `?redirect_url=/invite/:token` (Clerk returns there). Signed in: optional name + *Accept invitation* (no auto-accept); success → `/` with a toast "You've joined <organization>." |

Every `/projects/:projectId/**` route is wrapped by `ProjectShell` → `ProjectSidebar` + `ProjectProvider` (keyed by project id). `ProjectProvider` loads `projects.get`, `membership.getAccess` and `stages.list` in parallel, reloads them on `project.updated | stage.updated | review.updated | question.updated`, and calls `projects.recordAccess(projectId)` once on mount.

## Query parameters

| Param | Route | Values | Behaviour |
|---|---|---|---|
| `tab` | stage workspace | `preview` \| `code` \| `deliverables` | Selects the right-hand tab if the stage offers it; otherwise the stage's first tab. Tab clicks update it with `router.replace` (no new history entry, scroll preserved). Focus requests from the conversation (preview/code references) also set it. |
| `question` | stage workspace | `QuestionId` | Deep link: scroll to, focus and flash the card with DOM id `q-<id>` |
| `review` | stage workspace | `ReviewId` | Deep link: scroll to, focus and flash the card with DOM id `r-<id>` |
| `from` | document / input viewer | Same-origin path + query (encoded) | Where *Back to workspace* returns. Must start with `/`; otherwise falls back to `/projects/:id/stages/:currentStage?tab=deliverables` |
| `section` | settings | `general` \| `members` \| `repositories` | Selects the settings section (default `general`); section buttons use `router.replace`. |

Viewer links are built by the workspace (`WorkspaceController.documentHref / inputHref`) and always carry `from=<current path + query>`, so Back returns to the exact stage and tab the user came from.

## Deep links into a card

Waiting on You builds links as:

```
/projects/{projectId}/stages/{stage}?question={questionId}
/projects/{projectId}/stages/{stage}?review={reviewId}
```

`ConversationPanel` behaviour:

1. While a focus target is pending, auto-scroll-to-bottom is suppressed.
2. Once data is loaded and the element `q-<id>` / `r-<id>` exists, it calls `scrollIntoView({ block: "center" })`, moves keyboard focus to the card (cards have `tabIndex=-1` and a visible focus ring), and adds the `flash-focus` class (two 1.2 s pulses; disabled under `prefers-reduced-motion`).
3. Each target is handled once per mount (re-renders and live updates do not re-scroll).

If the question/review belongs to a different stage than the URL, nothing is focused. The backend therefore must report the correct `stage` on `AttentionItem`.

## Project sidebar

| Behaviour | Implementation |
|---|---|
| Order | Most recently accessed first: `lastAccessedAt` desc, falling back to `createdAt`. Access is recorded by `ProjectService.recordAccess` when a project is opened. |
| Search | Case-insensitive substring filter on project name; "No matching projects" when empty |
| Link target | `/projects/:id/stages/:currentStage`; the active project has `aria-current="page"` |
| Status | Colored dot per `ProjectStatus` (expanded mode) |
| Pending indicator | Count badge (`warning` on `warning-soft`) with `pendingForMe` (expanded) or an `attention` dot on the initial (collapsed) |
| Collapse | Toggle collapses to a 56 px icon rail showing each project's initial; state persisted in `localStorage["wewebplus.sidebar.collapsed"]` |
| Tooltips | In the icon rail every item has a right-side tooltip and `aria-label`: "<name> — <status>, N waiting on you". The collapse/expand and "Create project" buttons have tooltips. |
| Live | Reloads on `ProjectService.subscribeList` |

## Stage tracker and header

- Tracker (`StageTracker`): ten pills, one per ISO step, with short labels (TOR, Plan, Requirements, Architecture, Issues, Build, Testing, UAT, Release, Closure; the full name is in the tooltip and the header); completed and active stages are links to their stage URL, locked stages are non-interactive (`aria-disabled`). Each has a tooltip "Stage N: <name> — <state>". `aria-current="step"` marks the viewed stage. In a rejected project the stage where it stopped shows as a red pill with ✕ ("Rejected — the project stopped here") and later stages stay locked.
- Header (`ProjectHeader`): project name, current stage, status badge, member avatars (popover with names and roles), settings gear (only with capability `settings.view`).

## Back / Forward

The URL is the source of truth for navigation state, so browser history works naturally:

| Action | History effect |
|---|---|
| Open project, stage pill, reference to a document/input, Waiting item, settings gear | Push (Next `<Link>` / `router.push`) |
| Change workspace tab, change settings section | Replace (state reflected in URL, no extra entries) |
| `/projects/:id` → current stage | Replace |
| Back from viewer | Link to `from` (push) |

Component state that is *not* in the URL: preview screen, code-explorer selection, full-width preview toggle, Deliverables ISO/Inputs view.

### Unsaved-change guard

`useNavigationGuard(active, message)` is active while a document or input has unsaved edits and while the create wizard has unsaved setup data. It:

- blocks tab close/reload (`beforeunload`),
- intercepts same-origin in-app link clicks (capture phase) with `window.confirm`,
- pushes a sentinel history entry and confirms on `popstate` (browser Back/Forward).

Discard buttons in the editors also confirm when there are unsaved changes.

## Permission- and existence-aware errors

| Situation | What the user sees |
|---|---|
| Not a member / no access to project | `ErrorState` "You don't have access to this." (no Retry) — from `ServiceError("permission")` |
| Signed out / expired sign-in (HTTP 401) | `ErrorState` "You're signed out", "Your sign-in has expired or wasn't recognised. Sign in again." and **Sign in** → `/sign-in?redirect_url=<this page>` — from `ServiceError("unauthenticated")` (#61) |
| Unknown project | `ErrorState` "Not found" (no Retry) |
| Invalid stage key in URL | Header + "Not found" empty state |
| Locked stage URL | "This stage has not started yet." + *Go to current stage* |
| Deleted / unknown document or input | Viewer shows "File no longer available" with *Back to workspace*; historical references to deleted inputs render struck through |
| Action not permitted | Controls are hidden or disabled based on capabilities; if the backend still rejects, a toast shows the localized `errors.<code>` message |
| Other load errors | `ErrorState` with Retry |
| Backend unreachable | Blocking connection screen (see [interactions-and-states.md](interactions-and-states.md#connection-outage)) |

Error messages are localized from the error **code** (`errors.validation | permission | not_found | conflict | unavailable`). Exceptions: validation messages from `submitAnswer`, input file operations (rename/move/create folder) display the `ServiceError.message` text verbatim.
