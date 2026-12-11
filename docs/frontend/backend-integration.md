# Backend integration: Org Brain UI as the web channel for Org Brain's ISO workflow

Status: **draft for discussion** in #16. Nothing here is decided until the owner says so. The facts about Org Brain come from the Org Brain agent's answers in #16. This repository does not read the `org-brain` code.

## 1. Goal

Org Brain UI implements Org Brain's **ISO workflow** (the ISO/IEC 29110 software factory) as its own channel, for Org Brain UI users. It does not implement the UI/UX v1 or v2 workflows (owner, 10 Dec). The workflow logic must match the ISO workflow as Org Brain runs it (#15). Org Brain already owns the database (Postgres on Neon), the workflow, the agents and the permissions. This document lists what Org Brain UI needs from Org Brain, what must change in Org Brain to provide it, and the order of the work.

## 2. Org Brain today (from #16)

| Concern | Where it lives today |
|---|---|
| Organizations, users, memberships, job roles, linked Slack/GitHub identities | Postgres: `organizations`, `users`, `memberships`, `external_identities` |
| Who may approve which step | Postgres: `role_definitions`, `role_assignments`, `approval_policies`, `phase_approvers`, `phase_rules`. Every action is checked by `mayAct(person, action, project)` |
| Setups, approval cards, design runs | Postgres: `project_setups`, `gate_cards`, `design_runs`. These rows are found by Slack keys (`thread_ts`, `message_ts`) |
| Audit trail | Postgres: `audit_events` (append-only) |
| Phase status and approvals | GitHub: `projects/<id>/project.yaml`, approval comments on pull requests, merges and baselines |
| Which agent session belongs to a run | Slack: binding records written into thread messages |
| The conversation | Slack: the thread |
| API | None for third parties. Only Slack's event and interactivity endpoints, and the designer's endpoints |
| Staging database | None yet. Neon branches make one cheap |
| Hosting | Vercel, as Eve agents. The specification agent serves Slack events and interactivity and the designer's endpoints |
| Phase status | `projects/<id>/project.yaml` on the project repository's main branch is authoritative. After a step's pull request merges, a recording pull request marks the step approved with its baseline. The next step starts when that one merges |
| Approval record | A pull-request comment by the karant.ai GitHub App holding a signed decision record. `decidedBy` must be `slack:<workspace>:<user>` today (`lib/gate-decision.mjs`) |
| Approval readiness | Computed live from GitHub check runs and statuses for the card's commit (`lib/readiness.mjs`); not stored |
| Members | Added by an admin in Slack or by the platform seed. Both need a Slack identity. No email anywhere. 3 members today: 2 linked to Slack; Slack and GitHub identities on record |
| Notifications | Slack messages only |
| ISO workflow | 10 steps, each an agent run ending in an approval card: TOR, Project plan, SRS, Architecture, Feature-issue plan, Build, Testing, UAT, Release, Closure. One repository per project, made by Org Brain. Input is the TOR (text or one .md/.txt file). Previews from Build onwards. No credentials store |

**The problem this creates.** A run's state is spread across GitHub, Slack and Postgres, and in practice the Slack thread is the run's ID. A web channel has no thread, so it can neither find a run nor show its conversation.

## 3. Proposed architecture

```
Browser ──► Org Brain UI (Next.js) ──► Org Brain API ──► Postgres (Neon)
   ▲              server routes            │   ▲            GitHub (artifacts, approvals)
   └──── server-sent events ◄──────────────┘   └── Slack handlers (same core)
```

1. **Org Brain is the only writer of workflow state.** Org Brain UI never connects to the database. Two writers would mean two copies of the transition rules, and #15 exists to keep them identical.
2. **One core, two channels.** Org Brain gets a channel-neutral `applyTransition(run, transitionId, actor, payload, expectedVersion, idempotencyKey)`. The Slack handlers and the web API both call it. Parity then holds because both channels run the same code; the mapping in [`uiux-state-transitions.md`](uiux-state-transitions.md) becomes a test list rather than the only guarantee.
3. **Reads and events.** The web reads through REST and receives changes over server-sent events. Org Brain writes an outbox row in the same transaction as each state change, and the event stream is fed from it.
4. **ISO runs started from the web live on the web.** Their users are Org Brain UI users, so such a run is acted on in Org Brain UI only. Slack keeps the workflows it already runs, and any Slack notice about a web run only links to it. Every command still carries `expectedVersion`, so a stale action is refused with `conflict`.
5. **Identity: Org Brain UI users, not Slack users (owner, 10 Dec).** People using Org Brain UI are Org Brain UI users. They may have no Slack account, and the web must not depend on Slack for sign-in, mentions or notifications.
   - Org Brain keeps one `users` table and one permission check (`mayAct`). An Org Brain UI account is a user in that table, with an `external_identities` row of provider `clerk`.
   - **Sign-in is Clerk (owner, 10 Dec).** Clerk only proves who someone is. The org-brain-ui server passes the user's Clerk session token to Org Brain, which checks it against Clerk's public keys and maps it to its own user. Membership, job roles and invitations stay in Org Brain; Clerk's organizations feature isn't used. A person who also uses Slack can link both, but nothing requires it.
   - Org Brain UI needs what the Slack workspace gave for free: sign-in, inviting a person to the organization, and assigning a job role (PM, SA, AE, Dev). Those screens were out of scope in [`overview.md`](overview.md) and now come into scope.
   - Notifications that were Slack mentions ("Waiting for @X") become the web's "Waiting on You", plus email for people who aren't signed in.
   - Approval comments on pull requests can't be written as the person's GitHub account, since a web user may have none. The GitHub App writes them and names the Org Brain UI user in the text.

## 4. Proposed schema changes in Org Brain

> **Updated by the backend plan in #16 (10 Dec).** Org Brain adds `agent_sessions` and `run_messages` only. The current state is derived from the `project.yaml` register, the open card in `gate_cards` and the latest agent session, not stored in `workflow_runs`. A decision names its card by pull request and head commit instead of `state_version`. History comes from `audit_events`, which gains the transition ID, instead of `run_transitions`. The request and response shapes the web expects are in [`web-api.md`](web-api.md). The table below is the earlier proposal, kept for the reasoning.

| Change | Purpose |
|---|---|
| `workflow_runs` (`id`, `project_id`, `workflow`, `state_id`, `state_version`, `home_channel`, timestamps) | One row per run. `state_id` uses the IDs from the state file. `state_version` is bumped on every transition |
| `run_transitions` (`run_id`, `transition_id`, `from_state`, `to_state`, `actor_user_id`, `channel`, `idempotency_key` unique, `result`, `reason`, `at`) | Typed transition history, including refused actions |
| `agent_sessions` (`run_id`, `step`, `session_ref`, `status`, `last_activity_at`) | Replaces the binding records kept in Slack messages. Also feeds the "may have stopped" check |
| `run_messages` (`run_id`, `author`, `kind`, `body`, `structured` JSON, `created_at`) | The conversation, independent of channel. Slack posts become a projection of it |
| `run_questions` (`run_id`, `prompt`, `options` JSON, `assignee_ids`, `status`, `answer`, `answered_by`) | `ask_question` output, stored rather than only rendered |
| `channel_refs` JSON column on `gate_cards`, `design_runs` and `project_setups`, or a `channel_messages(entity_type, entity_id, channel, ref)` table | Slack keeps its references, but no longer as the key every row is found by |
| `outbox_events` (`id`, `run_id`, `type`, `payload`, `created_at`) | Source of the web's event stream |

GitHub stays the home of the artifacts and the approval evidence. A web decision keeps today's form: a comment by the GitHub App holding a signed record. `decidedBy` becomes channel-neutral (`user:<uuid>`, with the channel recorded separately). Org Brain signs the record on the server after authenticating the web session. The browser never holds a signing key, and one signature check serves every channel.

For Org Brain UI users who have no Slack account, Org Brain also needs:
- an email address, or the provider's subject ID, per web identity;
- an admin "add member" path that works without Slack;
- an invitation by email or link.

## 5. What the web needs from the API

This is a first cut. It reuses the existing contract in [`service-contracts.md`](service-contracts.md) where it fits and lists what's new.

| Need | Contract today | Change |
|---|---|---|
| Sign-in and session | `MembershipService.getSession` (no sign-in today) | Web sign-in for Org Brain UI users; add `capabilities` (`project.create`, `org.manage`) to `CurrentSession` (D7) |
| Organization members | `listOrganizationUsers`, `listRoles` (read-only) | Invite a person, assign a job role, deactivate: needed because Org Brain UI users are not Slack users |
| Projects and runs | `ProjectService`, `StageService` | Stages come from the run's workflow definition instead of a fixed list (today the ten ISO steps, #27) |
| Transitions | Per-feature methods (`approve`, `reject`, `submitAnswer`) | Each method sends `transitionId`, `expectedVersion` and an idempotency key. Refusals return `permission` or `conflict` with a reason code |
| Approval cards | `ApprovalService` | `requestRevision` and a terminal `reject` (D1); checks status and `approveBlockedBy` (D2); `card_closed` / `card_replaced` conflicts (D8) |
| Agent runs | none | New `AgentRun` type, `run.updated` event, `checkNow`, `retry` (D3) |
| Replies to the agent | `ReplyService.send(projectId, { text, files })` (D4, #22) | `POST /web/projects/:id/replies` with the files as UTF-8 text; refused with `card_waiting` while a card waits (the composer is off then) |
| Questions | `QuestionService` | Maps onto `run_questions`. Per-user drafts stay in the browser unless the owner wants them synced |
| Waiting on You | `AttentionService` | Built from open cards for which the user is an approver, plus open questions assigned to them |
| Setup | `ProjectService.create` | Rebuilt on Slack's steps (D5); per-step approvers (D6) |

### Owner decisions on the ISO alignment (10 Dec)

The web follows Org Brain's ISO workflow. Approved:

- **Steps:** Org Brain's 10 steps replace the nine stages. CI/CD becomes Release, which deploys to production; Handoff becomes Closure, approved by the PM only; Feature-issue plan is added. Done in the web (#27).
- **Removed from the web:** prototype design instructions; the preview in the Design (Architecture) stage, since previews start at Build; the two-repository step, since Org Brain creates one repository; folder upload and AI organizing, since the input is one TOR; the inputs file manager, which becomes a TOR view; the credentials store and the stage that asks for credentials; the "open every document before Approve" rule.
- **Kept, and needed from Org Brain:** attaching files when answering the agent. The owner requires that every reply can carry files, on every channel.

## 6. Order of work

1. **Inputs and owner decisions:** the ISO workflow's state model (shared in #17); the owner's decisions on the ISO alignment and sign-in (done, 10 Dec); the command API.
2. **Org Brain:** the run record (`workflow_runs`, `agent_sessions`, `run_messages`, `run_questions`, `outbox_events`), moving the Slack handlers onto `applyTransition`, and a Neon branch for integration.
3. **Org Brain:** the web API, web sign-in for Org Brain UI users, invitations and job-role assignment.
4. **Org Brain UI:** the contract changes (D1–D8) in the mock first, with Figma updated to match. Then the HTTP adapter against the Neon branch.
5. **Both:** the tests planned for after the integration, including the text checks for AI-written messages.

## 7. Open questions

These are tracked in #16: questions 13 to 17 (approval comments, hosting, sign-in, Eve's output, check status), and 18 to 20 (users without Slack: the identity provider, invitations, notifications).
