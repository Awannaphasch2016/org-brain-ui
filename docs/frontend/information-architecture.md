# Information Architecture

## Global structure

```
Top bar (always)          Logo · Home · Waiting on You (count) · [Mock data] · Language · Account
├── Home                  /                         Project cards
├── Waiting on You        /waiting                  Unanswered / Answered questions & approvals
├── Create project        /projects/new             5-step wizard
└── Project (shell)       /projects/:id/...         Project sidebar + project area
    ├── Stage workspace   /projects/:id/stages/:stage
    │     Header (name, current stage, status, members, settings) + stage tracker
    │     Conversation (center) | Contextual workspace tabs (right)
    ├── Document viewer   /projects/:id/documents/:documentId   (full width)
    ├── Input viewer      /projects/:id/inputs/:nodeId          (full width)
    └── Settings          /projects/:id/settings?section=…
```

The project sidebar is rendered only inside project routes (`ProjectShell`). Home, Waiting on You and Create project show the top bar only.

## Screens

| Screen | Purpose | Main data |
|---|---|---|
| **Home** | All projects the user is a member of, newest activity first (`updatedAt` desc). Each card: name, status badge, description, current stage with a 10-segment progress bar, "N waiting on you", relative update time. "Create project" button. | `ProjectService.list`, `subscribeList` |
| **Waiting on You** | Cross-project inbox of questions and approvals assigned to the user, split into *Unanswered* and *Answered*, sorted by latest activity. Items are not answered here — each links into the exact card in the project conversation. Top bar shows the unanswered count. | `AttentionService.list`, `subscribe` |
| **Create project** | Details → Members → Repositories (GitHub App connection, two validated private empty repos) → Inputs (upload files/folders) → Review folders (AI-proposed organization, staged edits) → "Approve & Begin Stage 1". | `MembershipService`, `GitHubIntegrationService`, `ProjectInputService.proposeOrganization`, `ProjectService.create` |
| **Project workspace** | One stage at a time: the AI conversation in the center, contextual tabs on the right (fixed width 600 px / 720 px at 2xl; Preview can go full width). | Conversation, Question, Approval, Document, Inputs, Preview, Code services |
| **Document viewer** | Full-width view/edit of a factory-generated ISO work product (Markdown). Split editor with live preview. Back returns to the originating workspace view. | `DocumentService.get/save/download` |
| **Input viewer** | Full-width view/edit of an original Project Input (text files editable; binaries show extracted text read-only). Replace file, download. | `ProjectInputService.get/saveText/replaceFile/download` |
| **Settings** | General (name, description, approval policy, cancel project), Members (read-only), Repositories (read-only). | `ProjectService.cancel` |

## The ten ISO steps

The web's stages are Org Brain's ten ISO steps (ISO-1, #27), each an agent run ending in an approval card. Stage keys are fixed (`STAGE_KEYS` in `src/domain/types.ts`) and are the backend's step keys (`StepKey` in [web-api.md](web-api.md)). Display names and the stage tracker's short labels come from the i18n dictionary.

| # | Key | Name (EN) | Tracker label | Right-hand tabs (in order) | Typical human touchpoints |
|---|---|---|---|---|---|
| 1 | `tor` | TOR | TOR | Deliverables | Clarifying questions, stage review |
| 2 | `plan` | Project plan | Plan | Deliverables | Planning questions, stage review (*Reject draft* in place of Reject) |
| 3 | `srs` | Requirements (SRS) | Requirements | Deliverables | Ambiguity questions, stage review |
| 4 | `arc` | Architecture | Architecture | Deliverables | Stage review of the Software Design document (*Request revision* to ask for changes) |
| 5 | `iss` | Feature-issue plan | Issues | Deliverables | Stage review of the Feature-Issue Plan (feature issues and build order); after Approve the GitHub issues are created, then hosting and the database are set up |
| 6 | `bld` | Build | Build | Preview, Code, Deliverables | Stage review (preview of verified builds) |
| 7 | `tst` | Testing | Testing | Deliverables, Code | Deviation decision, stage review |
| 8 | `uat` | User acceptance (UAT) | UAT | Preview, Deliverables | Not-testable scenario decision, acceptance review |
| 9 | `rel` | Release | Release | Deliverables, Code | Stage review of the Release Notes; Approve starts the production deployment through the organization's hosting connection (no credentials are collected) |
| 10 | `cls` | Closure | Closure | Deliverables, Code | Closure approval by the PM only → Closing the project → Complete / Fail |

Tabs are **delivered by the backend** per stage (`StageView.tabs`); the table above is the mock's `STAGE_TABS`. The first tab in the list is the default when the URL has no valid `?tab=`.

Preview target: every stage that has a Preview tab shows the verified **application** build (`PreviewTarget = "application"`). Previews start at Build; Architecture is a document reviewed on its card and has no preview.

The Deliverables tab has two separate views (radio group): **ISO Deliverables** (generated work products in the representative folder tree) and **Project Inputs** (original client materials). It opens on Project Inputs in Stage 1 (TOR) and on ISO Deliverables in all other stages.

## Stage status, locking and history

`StageStatus` is `locked | active | completed`. Exactly one stage is `active` while the project runs; stages complete strictly in order, and the next stage starts automatically after approval.

| Status | Tracker pill | Navigable | Workspace behaviour |
|---|---|---|---|
| `completed` | Check icon, stage number | Yes | **Read-only history.** Banner "You are viewing a completed stage. It is read-only." with *Go to current stage*. Questions/reviews cannot be acted on, composer hidden, preview selection disabled, documents of that stage read-only. |
| `active` | Filled primary pill with stage name | Yes | Live conversation and actions per capabilities |
| `locked` | Dashed pill with lock icon, `aria-disabled` | No (rendered as a non-link) | Direct URL shows "This stage has not started yet." with *Go to current stage* |

Project-level read-only states override stage state: when the project is `completed` or `cancelled`, every stage is treated as historical (`WorkspaceController.historical = true`) and a project banner is shown. A `failed` project shows a failure banner; its capabilities are reduced to view + cancel (see [service-contracts.md](service-contracts.md#capabilities)).

The header shows the project's *current* stage (number and name) independently of which stage is being viewed; the tracker highlights the viewed stage with a ring.

## Document and input ownership

| Content | Owner | Where shown | Editable by humans |
|---|---|---|---|
| ISO work products | Generated by the factory per stage | Deliverables → ISO Deliverables; review cards; references | Yes, while their stage is active, the AI is not editing them, and the user has `document.edit` |
| Project Inputs | Uploaded by humans (setup, Inputs manager, answer attachments) | Deliverables → Project Inputs; references | Text files with `inputs.manage`; binaries read-only (replace/download only) |
| Generated code | Factory | Code tab | Never (read-only explorer) |

Answer attachments are stored as Project Inputs inside the root system folder **Human Answer Attachments** (`InputNode.system = "human_answer_attachments"`), which cannot be renamed, moved or deleted.
