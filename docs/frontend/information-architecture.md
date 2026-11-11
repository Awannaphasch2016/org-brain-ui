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
| **Home** | All projects the user is a member of, newest activity first (`updatedAt` desc). Each card: name, status badge, description, current stage with a 9-segment progress bar, "N waiting on you", relative update time. "Create project" button. | `ProjectService.list`, `subscribeList` |
| **Waiting on You** | Cross-project inbox of questions and approvals assigned to the user, split into *Unanswered* and *Answered*, sorted by latest activity. Items are not answered here — each links into the exact card in the project conversation. Top bar shows the unanswered count. | `AttentionService.list`, `subscribe` |
| **Create project** | Details → Members → Repositories (GitHub App connection, two validated private empty repos) → Inputs (upload files/folders) → Review folders (AI-proposed organization, staged edits) → "Approve & Begin Stage 1". | `MembershipService`, `GitHubIntegrationService`, `ProjectInputService.proposeOrganization`, `ProjectService.create` |
| **Project workspace** | One stage at a time: the AI conversation in the center, contextual tabs on the right (fixed width 600 px / 720 px at 2xl; Preview can go full width). | Conversation, Question, Approval, Document, Inputs, Preview, Code services |
| **Document viewer** | Full-width view/edit of a factory-generated ISO work product (Markdown). Split editor with live preview. Back returns to the originating workspace view. | `DocumentService.get/save/download` |
| **Input viewer** | Full-width view/edit of an original Project Input (text files editable; binaries show extracted text read-only). Replace file, download. | `ProjectInputService.get/saveText/replaceFile/download` |
| **Settings** | General (name, description, approval policy, cancel project), Members (read-only), Repositories (read-only), Credentials (write-only secrets). | `ProjectService.cancel`, `CredentialService` |

## The nine stages

Stage keys are fixed (`STAGE_KEYS` in `src/domain/types.ts`). Display names come from the i18n dictionary.

| # | Key | Name (EN) | Right-hand tabs (in order) | Design instructions | Typical human touchpoints |
|---|---|---|---|---|---|
| 1 | `intake` | Project Intake / TOR | Deliverables | — | Clarifying questions, stage review |
| 2 | `planning` | Planning | Deliverables | — | Planning questions, stage review |
| 3 | `requirements` | Requirements | Deliverables | — | Ambiguity questions, stage review |
| 4 | `design` | Design / Prototype | Preview, Deliverables | **Yes** | Design instructions, "editing complete?", consistency-check decisions, stage review |
| 5 | `implementation` | Implementation | Preview, Code, Deliverables | — | Stage review (preview of verified builds) |
| 6 | `testing` | Testing / QA | Deliverables, Code | — | Deviation decision, stage review |
| 7 | `uat` | UAT | Preview, Deliverables | — | Not-testable scenario decision, acceptance review |
| 8 | `cicd` | CI/CD Setup & Verification | Deliverables, Code | — | Credentials in Settings, confirmation question, stage review |
| 9 | `handoff` | Developer Handoff | Deliverables, Code | — | Final handoff approval → Finalizing → Completed / Fail |

Tabs and the design-instruction flag are **delivered by the backend** per stage (`StageView.tabs`, `StageView.allowsDesignInstructions`); the table above is the mock's `STAGE_TABS`. The first tab in the list is the default when the URL has no valid `?tab=`.

Preview target: Stage 4 shows the **design** prototype (`PreviewTarget = "design"`); every other stage that has a Preview tab shows the verified **application** build.

The Deliverables tab has two separate views (radio group): **ISO Deliverables** (generated work products in the representative folder tree) and **Project Inputs** (original client materials). It opens on Project Inputs in Stage 1 and on ISO Deliverables in all other stages.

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
| Credentials | Humans (write-only) | Settings → Credentials | Create, replace value, delete; values never shown |

Answer attachments are stored as Project Inputs inside the root system folder **Human Answer Attachments** (`InputNode.system = "human_answer_attachments"`), which cannot be renamed, moved or deleted.
