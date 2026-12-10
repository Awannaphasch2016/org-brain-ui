# UI/UX workflows in Slack: state transitions

Every state a person can see, every action they can take, every transition, approval gate and error-handling path of karant.ai's UI/UX workflows in the Slack app, as they run in production from `main` at commit 3696519 (10 Dec 2026).
It covers both UI/UX workflows offered today: **UI/UX v1 (Claude routine)** and **UI/UX v2 (Eve)**. It is the reference for keeping Org Brain UI at the same workflow logic: the same states, gates, guards and outcomes, with interactions adapted to the web.

## How to read this

- **Workflow logic, to keep the same in every interface:** the states and their IDs, each transition's trigger (as an event), who may do it, its guards, its effects, and where it goes on failure.
- **Slack-specific, to adapt:** the "What the person sees in Slack" and "Actions offered" columns (buttons, thread replies, mentions, private "only visible to you" messages, the project's channel message).
- IDs: PH phases; SU setup; SR v2 Requirements (SRS); D2 v2 UI/UX design; DS v1 UI/UX design; RL Release; CL Closure; GT any approval card; AR any agent run. Transitions are TR-<group>-NN.
- Kinds: valid (the normal path), failure (something went wrong and the person sees it), prohibited (an action the workflow must refuse).
- The JSON file beside this one holds the same model for tools.

## Workflows

| Workflow | Steps (approval gates) | Starts from | Notes |
|---|---|---|---|
| UI/UX v1 (Claude routine) (`uiux-v1`) | UI/UX design → Release → Closure | A brief (text or one .md/.txt file) | The Karant designer (a Claude Code routine) draws the screens in Figma; revisions edit the same Figma file. |
| UI/UX v2 (Eve) (`uiux`) | Requirements (SRS) → UI/UX design → Release → Closure | A brief (text or one .md/.txt file) | Eve agents write and grade a web design specification, then design and grade the screens; the designer imports them into a new Figma file unchanged; each revision makes a new Figma file. |

## Roles and permissions

| Permission | Who has it | What it allows |
|---|---|---|
| `member` | Every member of the organization in an allowed channel | Use karant.ai at all; help |
| `project.create` | Roles the organization allows (PM by default) | Start a project and continue anyone's setup, including Create project |
| `thread.reply` | Project members and organization admins | Answer an agent, give it an instruction, Check now, Try again, Start the design again |
| `approve <step>` | People named on the project's team for that step; the organization says which roles may be named (Closure: PM only; Requirements (SRS): not Dev). With approval rules off, anyone on the project. | Approve, Request revision, Reject on that step's card |
| `project.manage_access` | Organization admins, and PMs on their own projects | Project approvals: change who is on the project and who approves each step |
| `org.manage_*` | Organization admins | Organization settings: members and roles, connections, approval rules |

## Approval gates

| Gate | Workflows | Who decides | Checks before Approve | Decisions | After Approve |
|---|---|---|---|---|---|
| Requirements (SRS) | v2 | Named approvers for SRS (PM, SA or AE) | Platform mandatory checks; Approve shows only after they pass | Approve; Request revision (reason typed in the card): the loop runs again on the same pull request; Reject (reason): the project stops | Merge, SRS baseline recorded, UI/UX design (v2) starts |
| UI/UX design | v1, v2 | Named approvers for UI/UX design | Mandatory check: Repository layout | Approve; Request revision (v1: the designer edits the same Figma file; v2: the agent designs again and a new Figma file is made); Reject | Merge, UI/UX baseline recorded, Release starts |
| Release | v1, v2 | Named approvers for Release | Mandatory checks; the Figma pages unchanged since the design was approved | Approve; Request revision; Reject | Merge, release baseline recorded, Closure starts |
| Closure | v1, v2 | Named approvers for Closure (PM only) | Mandatory checks; every earlier baseline verified | Approve (closes the project); Request revision; Reject | Merge, closure baseline recorded, workflow complete |
| Every gate | v1, v2 | — | A failed check sends the card back to the agent automatically, at most twice | Decisions count only on the open, registered card; when every named approver must approve the card shows "Approvals: n of m"; a stale card is replaced by a new one | The project's channel message says whose turn it is |

## Phases

| ID | Phase | What the person sees |
|---|---|---|
| PH-0 | No project | The channel. Nothing is set up. |
| PH-1 | Setup | The project's message in the channel and five setup steps in its thread. |
| PH-S | Requirements (SRS) | An agent run that writes the web design specification (docs/srs.md) from the brief and has three graders score it, then its approval card. |
| PH-2 | UI/UX design | v1: a design status message while the designer draws in Figma, then the approval card with the Figma link. v2: an agent run that designs and grades the screens, an import-into-Figma status, then the approval card with the Figma link. |
| PH-3 | Release | A Release agent run, then its approval card (the design hand-over record). Nothing is built or deployed. |
| PH-4 | Closure | A Closure agent run, then its approval card. |
| PH-5 | Complete (end) | "<workflow title> workflow complete: <steps in order>. No further step starts." The channel line: "<last step> approved · every step of this project is approved." |
| PH-X | Setup cancelled (end) | "Setup cancelled by @X. Nothing was created." |
| PH-R | Rejected at a gate (end) | "Rejected: <step> (pull request #N). Nothing was merged." |

## Lifecycle

The phases and how a project moves between them, for both workflows.

```mermaid
stateDiagram-v2
  direction LR
  state "PH-0 No project" as PH_0
  state "PH-1 Setup" as PH_1
  state "PH-S Requirements (SRS)" as PH_S
  state "PH-2 UI/UX design" as PH_2
  state "PH-3 Release" as PH_3
  state "PH-4 Closure" as PH_4
  state "PH-5 Complete" as PH_5
  state "PH-X Setup cancelled" as PH_X
  state "PH-R Rejected at a gate" as PH_R
  PH_0 --> PH_1: TR-L0-01
  PH_1 --> PH_2: TR-L0-02
  PH_2 --> PH_3: TR-L0-03
  PH_3 --> PH_4: TR-L0-04
  PH_4 --> PH_5: TR-L0-05
  PH_1 --> PH_X: TR-L0-06
  PH_2 --> PH_R: TR-L0-07
  PH_3 --> PH_R: TR-L0-08
  PH_4 --> PH_R: TR-L0-09
  PH_0 --> SU_01: TR-SU-01
  PH_0 --> SU_00: TR-SU-02
  SU_02 --> PH_X: TR-SU-25
  CL_05 --> PH_5: TR-CL-09
  SU_03 --> PH_X: TR-SU-28
  PH_1 --> PH_S: TR-L0-10
  PH_S --> PH_2: TR-L0-11
  PH_S --> PH_R: TR-L0-12
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| PH-0 | No project | v1, v2 | The channel. Nothing is set up. |  |
| PH-1 | Setup | v1, v2 | The project's message in the channel and five setup steps in its thread. |  |
| PH-S | Requirements (SRS) | v2 | An agent run that writes the web design specification (docs/srs.md) from the brief and has three graders score it, then its approval card. |  |
| PH-2 | UI/UX design | v1, v2 | v1: a design status message while the designer draws in Figma, then the approval card with the Figma link. v2: an agent run that designs and grades the screens, an import-into-Figma status, then the approval card with the Figma link. |  |
| PH-3 | Release | v1, v2 | A Release agent run, then its approval card (the design hand-over record). Nothing is built or deployed. |  |
| PH-4 | Closure | v1, v2 | A Closure agent run, then its approval card. |  |
| PH-5 | Complete | v1, v2 | "<workflow title> workflow complete: <steps in order>. No further step starts." The channel line: "<last step> approved · every step of this project is approved." |  |
| PH-X | Setup cancelled | v1, v2 | "Setup cancelled by @X. Nothing was created." |  |
| PH-R | Rejected at a gate | v1, v2 | "Rejected: <step> (pull request #N). Nothing was merged." |  |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-L0-01 | PH-0 No project → PH-1 Setup | valid | A person asks for a project: a top-level mention that asks for one, or Start a project on the menu | Member whose role includes project.create |  | Setup row opened, project message posted |  |
| TR-L0-02 | PH-1 Setup → PH-2 UI/UX design | valid | Create project succeeds on UI/UX v1: the designer starts | Setup |  |  |  |
| TR-L0-03 | PH-2 UI/UX design → PH-3 Release | valid | Design approved, baseline recorded, Release started (v1 and v2) | Approver of UI/UX design |  |  |  |
| TR-L0-04 | PH-3 Release → PH-4 Closure | valid | Release approved, baseline recorded, Closure started | Approver of Release |  |  |  |
| TR-L0-05 | PH-4 Closure → PH-5 Complete | valid | Closure approved and recorded | Approver of Closure (PM only) |  |  |  |
| TR-L0-06 | PH-1 Setup → PH-X Setup cancelled | valid | Cancel setup | Member with project.create |  |  |  |
| TR-L0-07 | PH-2 UI/UX design → PH-R Rejected at a gate | valid | Reject on the design card | Approver |  |  |  |
| TR-L0-08 | PH-3 Release → PH-R Rejected at a gate | valid | Reject on the Release card | Approver |  |  |  |
| TR-L0-09 | PH-4 Closure → PH-R Rejected at a gate | valid | Reject on the Closure card | Approver |  |  |  |
| TR-L0-10 | PH-1 Setup → PH-S Requirements (SRS) | valid | Create project succeeds on UI/UX v2: the SRS starts | Setup |  |  |  |
| TR-L0-11 | PH-S Requirements (SRS) → PH-2 UI/UX design | valid | SRS approved, baseline recorded, UI/UX design started | Approver of Requirements (SRS) |  |  |  |
| TR-L0-12 | PH-S Requirements (SRS) → PH-R Rejected at a gate | valid | Reject on the SRS card | Approver |  |  |  |

## Setup (both workflows)

```mermaid
stateDiagram-v2
  direction LR
  state "PH-0 No project" as PH_0
  state "PH-X Setup cancelled" as PH_X
  state "SU-00 Menu shown" as SU_00
  state "SU-01 Checking connections" as SU_01
  state "SU-02 Connections blocked" as SU_02
  state "SU-03 Choosing the workflow" as SU_03
  state "SU-04 Waiting for the brief" as SU_04
  state "SU-05 Brief received" as SU_05
  state "SU-06 Brief refused" as SU_06
  state "SU-07 Team and approvals" as SU_07
  state "SU-08 One member's approvals" as SU_08
  state "SU-09 Ready to create" as SU_09
  state "SU-10 Changing the name" as SU_10
  state "SU-11 Creating the project" as SU_11
  state "SU-12 Creation failed" as SU_12
  state "SU-13 Project created" as SU_13
  PH_0 --> PH_1: TR-L0-01
  PH_1 --> PH_X: TR-L0-06
  PH_0 --> SU_01: TR-SU-01
  PH_0 --> SU_00: TR-SU-02
  SU_00 --> SU_01: TR-SU-03
  SU_01 --> SU_03: TR-SU-04
  SU_01 --> SU_02: TR-SU-05 ✗
  SU_02 --> SU_01: TR-SU-06
  SU_03 --> SU_05: TR-SU-08
  SU_04 --> SU_05: TR-SU-09
  SU_04 --> SU_06: TR-SU-10 ✗
  SU_05 --> SU_04: TR-SU-11
  SU_05 --> SU_07: TR-SU-12
  SU_07 --> SU_08: TR-SU-13
  SU_08 --> SU_07: TR-SU-15
  SU_08 --> SU_07: TR-SU-16
  SU_07 --> SU_09: TR-SU-17
  SU_09 --> SU_10: TR-SU-18
  SU_10 --> SU_09: TR-SU-19
  SU_09 --> SU_11: TR-SU-21
  SU_11 --> SU_13: TR-SU-22
  SU_11 --> SU_12: TR-SU-23 ✗
  SU_12 --> SU_11: TR-SU-24
  SU_02 --> PH_X: TR-SU-25
  SU_11 --> SU_13: TR-SU-27
  SU_13 --> DS_01: TR-DS-01
  SU_03 --> PH_X: TR-SU-28
  SU_13 --> SR_01: TR-SR-01
  SU_13 --> SR_02: TR-SR-02 ✗
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| PH-0 | No project | v1, v2 | The channel. Nothing is set up. |  |
| PH-X | Setup cancelled | v1, v2 | "Setup cancelled by @X. Nothing was created." |  |
| SU-00 | Menu shown | v1, v2 | "What would you like to do?" with Start a project, Organization settings (admins), Cancel. | Start a project (menu_start), Cancel |
| SU-01 | Checking connections | v1, v2 | Project message in the channel ("New project · started by @X · being set up"); in the thread a checking card. | None: nobody needs to act |
| SU-02 | Connections blocked | v1, v2 | Step 1 card listing ✅/❌ per connection, "Needs attention", waiting for an organization admin. | Check again, Cancel setup |
| SU-03 | Choosing the workflow | v1, v2 | "Setup · step 2 of 5 · Workflow": "I suggest *UI/UX v1 (Claude routine)*, because your message asks for screens or flows. Press Continue, or choose another." (v2 when the message also says eve or v2; ISO pre-selected when nothing matches). The dropdown and a list of every workflow with its summary. | Choose a workflow (select), Continue, Cancel setup (#402) |
| SU-04 | Waiting for the brief | v1, v2 | "Setup · step 3 of 5 · Brief": reply with the brief as text or a .md/.txt file. | Reply in the thread, Cancel setup |
| SU-05 | Brief received | v1, v2 | Step 3 card: "Received from @X: the message that started this project (…)" or N messages / 1 file. | Use this text / Use this file, Clear what I received, Cancel setup |
| SU-06 | Brief refused | v1, v2 | Step 3 card with a warning (no .md/.txt, more than one file, over 1 MB). | Clear what I received, Cancel setup |
| SU-07 | Team and approvals | v1, v2 | "Setup · step 4 of 5 · Team and approvals": each person, role and the steps they approve (v1: UI/UX design, Release, Closure; v2: Requirements (SRS), UI/UX design, Release, Closure); coverage warning or ✅. | Choose a person (select), Done, Cancel setup |
| SU-08 | One member's approvals | v1, v2 | Member card: role and each approvable step with Allow approval ticks, or a 🔒 label where the role cannot approve it (Closure: PM only; Requirements (SRS): not Dev). | Tick steps, Save / Add to project, Remove from project, Back |
| SU-09 | Ready to create | v1, v2 | "Setup · step 5 of 5 · Create the project": the name (cut between words, a number added when the name is taken, and the card says so), the title it came from, what Create does, which step starts. | Create project, Change name, Back to the team, Cancel setup |
| SU-10 | Changing the name | v1, v2 | A name field (letters, digits, hyphens). | Type a name and press Enter, Back |
| SU-11 | Creating the project | v1, v2 | "Step 5 · Create the project: `x`, created by @X."; channel line: being created. | None |
| SU-12 | Creation failed | v1, v2 | ":warning: The project `x` was not created. <reason> … Try again". | Try again (no Cancel) |
| SU-13 | Project created | v1, v2 | "✅ <title> · `id` · <workflow title> workflow · created by @X. Repository: … The brief is saved there, unchanged, as `docs/brief.md`. Setup is complete. The first step, <UI/UX design (v1) \| Requirements (SRS) (v2)>, starts now." | None (the design starts) |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-SU-01 | PH-0 No project → SU-01 Checking connections | valid | Top-level mention of @karant.ai that asks for a project: it names a workflow, carries a file, says project, brief or terms of reference, or asks for something to be built (#407) | Member with project.create (PM by default) | No project or setup bound to the message; the specification agent's config is approved; isNewProjectRequest; mayAct project.create; setupByRequest dedupe | Project message posted at top level; project_setups row created (status open, step connections, request_ts, workflow proposed uiux); Pointer posted under the request: "This request became a project…"; Connections checked (Slack, GitHub org, knowledge) | SU-00 Menu shown: "The setup could not be started: <msg>. Nothing was created." |
| TR-SU-02 | PH-0 No project → SU-00 Menu shown | valid | Bare mention @karant.ai at top level | Member |  | Menu card posted (only the asker may use it) |  |
| TR-SU-03 | SU-00 Menu shown → SU-01 Checking connections | valid | Start a project on the menu | The asker, with project.create | asker === clicker; mayAct project.create | Menu message becomes the project message; setup row opened; Connections checked | SU-00 Menu shown: "That did not work: …" |
| TR-SU-04 | SU-01 Checking connections → SU-03 Choosing the workflow | valid | All required connections work | System |  | Step 1 record, then the workflow card; step = workflow |  |
| TR-SU-05 | SU-01 Checking connections → SU-02 Connections blocked | failure | A required connection fails (Slack, GitHub or knowledge) | System |  | Connections card names the failure and the fix; Root line waits for an admin |  |
| TR-SU-06 | SU-02 Connections blocked → SU-01 Checking connections | valid | Check again | Member with project.create |  | Connections checked again |  |
| TR-SU-07 | SU-03 Choosing the workflow → SU-03 Choosing the workflow | valid | Choose another workflow in the select | Member with project.create |  | Card redrawn with the selection |  |
| TR-SU-08 | SU-03 Choosing the workflow → SU-05 Brief received | valid | Continue with UI/UX v1 or UI/UX v2 selected | Member with project.create | UI/UX offered; setup open | Card closed: "Step 2 · Workflow: <title>, chosen by @X. It has <3 \| 4> approval steps."; the step-3 brief card follows (pre-filled with the request's text when it had one) |  |
| TR-SU-09 | SU-04 Waiting for the brief → SU-05 Brief received | valid | Reply in the thread with the brief (text or one .md/.txt file) | Starter, or member with project.create |  | Brief card redrawn: "Received from…" |  |
| TR-SU-10 | SU-04 Waiting for the brief → SU-06 Brief refused | failure | Reply with a refused file (none .md/.txt, several, over 1 MB) | Member |  | Card shows the problem, no Use button |  |
| TR-SU-11 | SU-05 Brief received → SU-04 Waiting for the brief | valid | Clear what I received | Member with project.create |  | tor_after = latest message ts; Card back to waiting |  |
| TR-SU-12 | SU-05 Brief received → SU-07 Team and approvals | valid | Use this text / Use this file | Member with project.create |  | Brief read again (file downloaded if any); step = team, project_title from the brief; Step 3 record and the team card |  |
| TR-SU-13 | SU-07 Team and approvals → SU-08 One member's approvals | valid | Choose a person | Member with project.create |  | Member card with role-limited ticks |  |
| TR-SU-14 | SU-08 One member's approvals → SU-08 One member's approvals | valid | Tick or untick Allow approval | Member with project.create |  | Card redrawn (nothing stored yet) |  |
| TR-SU-15 | SU-08 One member's approvals → SU-07 Team and approvals | valid | Save / Add to project | Member with project.create | Role eligibility per step (Closure PM only) | team JSON written with the ticked stages; Team card lists the person and what they approve |  |
| TR-SU-16 | SU-08 One member's approvals → SU-07 Team and approvals | valid | Remove from project, or Back | Member with project.create | The starter cannot be removed | team JSON without the person |  |
| TR-SU-17 | SU-07 Team and approvals → SU-09 Ready to create | valid | Done | Member with project.create | setupBlocker: someone may approve UI/UX design | Name suggested (taken names get a number); step = create; Step 4 record and the Create card |  |
| TR-SU-18 | SU-09 Ready to create → SU-10 Changing the name | valid | Change name | Member with project.create |  | Rename card |  |
| TR-SU-19 | SU-10 Changing the name → SU-09 Ready to create | valid | A valid name (Enter), or Back | Member with project.create |  | project_name stored; Create card with the name |  |
| TR-SU-20 | SU-10 Changing the name → SU-10 Changing the name | failure | An invalid name | Member |  | Rename card with the problem |  |
| TR-SU-21 | SU-09 Ready to create → SU-11 Creating the project | valid | Create project | Member with project.create | setupBlocker; the name is still free; atomic move create → creating | Setup moved to creating (once); Create card becomes the step 5 record; channel line: being created |  |
| TR-SU-22 | SU-11 Creating the project → SU-13 Project created | valid | Repository and first files made, team applied | System (the person who pressed Create) |  | GitHub repository <github-org>/<id> created; One commit with projects/<id>/project.yaml (workflowDefinition uiux, startsFrom brief, brief sha256) and docs/brief.md unchanged; projects row; setup claimed (status done, project_id); Team members get project_member; phase approvers set per stage (rule any); Audit project.create and project.setup; Created record with the repository link; channel line names the project | SU-12 Creation failed: Try again on the failed card |
| TR-SU-23 | SU-11 Creating the project → SU-12 Creation failed | failure | Repository or files cannot be made | System |  | step = failed (status stays creating); Failed card with Try again |  |
| TR-SU-24 | SU-12 Creation failed → SU-11 Creating the project | valid | Try again | Member with project.create | Atomic move failed → creating; same name | Same creation, idempotent (existing project.yaml kept) |  |
| TR-SU-25 | SU-02 Connections blocked → PH-X Setup cancelled | valid | Cancel setup (on every setup card from step 1 to step 5) | Member with project.create | status open | status = cancelled; Card and channel line say cancelled |  |
| TR-SU-26 | SU-09 Ready to create → SU-09 Ready to create | failure | Create project when the name was taken meanwhile | Member |  | Card redrawn with a new name; nothing created |  |
| TR-SU-27 | SU-11 Creating the project → SU-13 Project created | valid | Create project pressed by someone other than the starter (allowed since #383) | Member with project.create who did not start the setup |  | The setup's team and approvers are applied to the project; Setup claimed (status done) |  |
| TR-SU-28 | SU-03 Choosing the workflow → PH-X Setup cancelled | valid | Cancel setup on the step-2 workflow card | Member with project.create |  | Setup row cancelled; card replaced by "Setup cancelled by @X. Nothing was created."; channel message says the setup was cancelled |  |

## UI/UX v2: Requirements (SRS)

```mermaid
stateDiagram-v2
  direction LR
  state "SR-01 SRS start requested" as SR_01
  state "SR-02 SRS did not start" as SR_02
  state "SR-03 SRS agent running" as SR_03
  state "SR-04 SRS stopped without a card" as SR_04
  state "SR-05 SRS card" as SR_05
  state "SR-06 SRS revision requested" as SR_06
  state "SR-07 SRS revision not delivered" as SR_07
  state "SR-08 SRS approved, recording" as SR_08
  state "SR-09 SRS recording blocked" as SR_09
  state "SR-10 SRS rejected" as SR_10
  SU_13 --> SR_01: TR-SR-01
  SU_13 --> SR_02: TR-SR-02 ✗
  SR_01 --> SR_03: TR-SR-03
  SR_03 --> SR_04: TR-SR-04 ✗
  SR_03 --> SR_05: TR-SR-05
  SR_04 --> SR_03: TR-SR-06
  SR_05 --> SR_06: TR-SR-07
  SR_06 --> SR_05: TR-SR-08
  SR_05 --> SR_08: TR-SR-09
  SR_08 --> SR_09: TR-SR-10 ✗
  SR_05 --> SR_10: TR-SR-11
  SR_08 --> D2_01: TR-D2-01
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| SR-01 | SRS start requested | v2 | Working notice "⏳ 🔵 Working on it. This can take a few minutes.", which becomes the run's status. | None |
| SR-02 | SRS did not start | v2 | "The project was created, but its first step (Requirements (SRS)) did not start: <reason>. Mention the app in this thread to start it." | Mention @karant.ai in the thread |
| SR-03 | SRS agent running | v2 | "Requirements (SRS) running · stage k of 3: reading the project documents / drafting and reviewing the document…"; the shared agent-run states AR-02 to AR-08 (question, may have stopped, failed, workflow unknown). The grading loop takes up to 45 minutes; rounds are not posted one by one. | Answer a question; Check now; Try again; reply "continue" |
| SR-04 | SRS stopped without a card | v2 | The agent's reply says what failed and that nothing went to the gate (brief missing or changed, workflow not recorded, no grader, no specification to grade, no round could be judged…). Status: "✅ Requirements (SRS): done (N min). The reply is below." | Reply or mention in the thread to ask for another run |
| SR-05 | SRS card | v2 | Agent reply with "Round N: total T/M, k of n metrics at 8 or more…", the stop reason and Proposed decisions; then "Requirements (SRS): ready for your decision": "The web design specification is written from the brief and graded. Open docs/srs.md and the grading record, then decide below." Facts: rounds and graders, metrics below 8, stop reason, Proposed decisions ("Approve accepts them; Request revision to change one"). Links: View document, View changes, Open pull request. Shared card states GT-*. | Approve (after checks), Reject, Request revision |
| SR-06 | SRS revision requested | v2 | Closed card "Closed. Revision requested by @X: “…” A new card follows when the agent has revised it." and "Revision requested: Requirements (SRS) (pull request #N). The agent is revising it." | None |
| SR-07 | SRS revision not delivered | v2 | "Gate recorded the revision, but could not reach the agent. karant.ai tries again in a few minutes." (or "No agent session is bound to this thread…") | None |
| SR-08 | SRS approved, recording | v2 | "✅ Approved by @X."; "Approved: Requirements (SRS) (pull request #N). Recording it as the new baseline. UI/UX design starts next." Channel: "Requirements (SRS) approved · the next step is starting." | None |
| SR-09 | SRS recording blocked | v2 | "recording PR #N not merged: CI <state>"; the chain stops. | None (no retry offered) |
| SR-10 | SRS rejected | v2 | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Requirements (SRS) (pull request #N). Nothing was merged." Channel: "rejected. Next to act: nobody; the project stops here unless it is started again." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-SR-01 | SU-13 Project created → SR-01 SRS start requested | valid | Project created on UI/UX v2 | System | The workflow starts from the brief; the first step (srs) has an agent | Repository made and brief committed; setup done; the specification agent's session starts with the SRS task | SR-02 SRS did not start |
| TR-SR-02 | SU-13 Project created → SR-02 SRS did not start | failure | The SRS agent's session cannot be started | System |  |  | Mention @karant.ai in the thread to start it |
| TR-SR-03 | SR-01 SRS start requested → SR-03 SRS agent running | valid | The agent's stream shows activity | Agent |  |  |  |
| TR-SR-04 | SR-03 SRS agent running → SR-04 SRS stopped without a card | failure | The grading loop stops or fails (brief missing or changed, workflow not recorded, no grader, nothing to grade, no round judged) | Agent |  | Round commits may remain on the spec/<id>/srs/<stamp> branch; no pull request | Reply in the thread to ask for another run |
| TR-SR-05 | SR-03 SRS agent running → SR-05 SRS card | valid | The loop finishes (passed, or round cap reached below threshold) | Agent | At least one round judged | Branch spec/<id>/srs/<stamp> with one commit per graded round (and a keep commit when an earlier round scored higher); docs/srs-grading.md; pull request "Web design specification: <id>"; card registered in gate_cards; channel line "Requirements (SRS) · waiting for approval" | AR-06 Agent replied, no card: "Its approval card did not go through" when Slack refuses the card |
| TR-SR-06 | SR-04 SRS stopped without a card → SR-03 SRS agent running | valid | A reply in the thread asking for another run | Project member (thread.reply) |  |  |  |
| TR-SR-07 | SR-05 SRS card → SR-06 SRS revision requested | valid | Request revision with a reason | Approver of Requirements (SRS) | Card open and registered | Decision comment on the pull request; card closed; decision logged; the agent runs the loop again with the reason, on the same pull request; a new card follows | SR-07 SRS revision not delivered |
| TR-SR-08 | SR-06 SRS revision requested → SR-05 SRS card | valid | The revised specification is graded again | Agent |  | New commits on the same pull request; "Revision sent to the specification agent." comment; a new card |  |
| TR-SR-09 | SR-05 SRS card → SR-08 SRS approved, recording | valid | Approve | Approver of Requirements (SRS) (PM, SA or AE; never Dev) | Mandatory checks passed; card open and registered | Decision comment; pull request merged; srs baseline recorded; the UI/UX agent starts | SR-09 SRS recording blocked |
| TR-SR-10 | SR-08 SRS approved, recording → SR-09 SRS recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-SR-11 | SR-05 SRS card → SR-10 SRS rejected | valid | Reject with a reason | Approver |  | Decision comment; nothing merged; project stops |  |

## UI/UX v2: UI/UX design

```mermaid
stateDiagram-v2
  direction LR
  state "D2-01 UI/UX agent started" as D2_01
  state "D2-02 UI/UX agent running" as D2_02
  state "D2-03 Build stopped without a card" as D2_03
  state "D2-04 Graded; import into Figma started" as D2_04
  state "D2-05 Import waiting for the designer" as D2_05
  state "D2-06 Import retried automatically" as D2_06
  state "D2-07 Import working" as D2_07
  state "D2-08 Import quiet" as D2_08
  state "D2-09 Import stopped" as D2_09
  state "D2-10 Import started again" as D2_10
  state "D2-11 Import reported" as D2_11
  state "D2-12 Import recording failed" as D2_12
  state "D2-13 Design card with Figma" as D2_13
  state "D2-14 Design card without Figma" as D2_14
  state "D2-15 Design revision requested" as D2_15
  state "D2-16 Design approved, recording" as D2_16
  state "D2-17 Design rejected" as D2_17
  SR_08 --> D2_01: TR-D2-01
  D2_01 --> D2_02: TR-D2-02
  D2_02 --> D2_03: TR-D2-03 ✗
  D2_03 --> D2_02: TR-D2-04
  D2_02 --> D2_04: TR-D2-05
  D2_02 --> D2_14: TR-D2-06 ✗
  D2_04 --> D2_05: TR-D2-07
  D2_05 --> D2_07: TR-D2-08
  D2_05 --> D2_06: TR-D2-09 ✗
  D2_06 --> D2_09: TR-D2-10 ✗
  D2_07 --> D2_08: TR-D2-11
  D2_08 --> D2_07: TR-D2-12
  D2_08 --> D2_09: TR-D2-13 ✗
  D2_09 --> D2_10: TR-D2-14
  D2_10 --> D2_05: TR-D2-15
  D2_07 --> D2_11: TR-D2-16
  D2_11 --> D2_13: TR-D2-17
  D2_11 --> D2_12: TR-D2-18 ✗
  D2_13 --> D2_15: TR-D2-19
  D2_15 --> D2_02: TR-D2-20
  D2_13 --> D2_16: TR-D2-21
  D2_14 --> D2_16: TR-D2-22
  D2_16 --> RL_01: TR-D2-23
  D2_13 --> D2_17: TR-D2-24
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| D2-01 | UI/UX agent started | v2 | "⏳ 🔵 UI/UX design started for `id`." | None |
| D2-02 | UI/UX agent running | v2 | "UI/UX design running · stage 1 of 2: reading the approved specification" then "stage 2 of 2: building the screens, grading them, and opening the pull request"; usually about 45 minutes; the shared agent-run states AR-02 to AR-08. | Answer a question; Check now; Try again; reply "continue" |
| D2-03 | Build stopped without a card | v2 | The agent's reply says what failed and that nothing went to the gate (specification not approved, workflow not recorded, builder did not finish, screens incomplete or not importable, no round judged); it offers to run again. Status: "✅ UI/UX design: done (N min). The reply is below." | Reply in the thread to ask for another run |
| D2-04 | Graded; import into Figma started | v2 | The agent's reply: rounds, scores, stop reason, Proposed decisions, and that the screens "are being imported into a new Figma file and the approval card, with the Figma link, follows in this thread when the import is done (usually within 15 minutes)". | None |
| D2-05 | Import waiting for the designer | v2 | "⏳ UI/UX design import into Figma: waiting for the designer to start (asked at HH:MM)." | None |
| D2-06 | Import retried automatically | v2 | "⏳ UI/UX design import into Figma: the designer did not start the first time, so karant.ai asked it once more at HH:MM. Waiting for it to start." | None |
| D2-07 | Import working | v2 | "🎨 UI/UX design import into Figma: the designer is working. Latest: <note>. Last sign of life HH:MM (check-in)." | None |
| D2-08 | Import quiet | v2 | "⌛ UI/UX design import into Figma: no news from the designer since HH:MM… with no sign of life by HH:MM, karant.ai calls it stopped." | None |
| D2-09 | Import stopped | v2 | "🟠 UI/UX design for `id` stopped: <never started, twice \| the designer stopped responding: no sign of life for 15 minutes \| the designer has worked for 60 minutes without finishing>. A design that still arrives is used. Anyone on the project can press Start the design again." | Start the design again |
| D2-10 | Import started again | v2 | "UI/UX design started again by @X. Its result is posted in this thread." The import goes into a new Figma file. | None |
| D2-11 | Import reported | v2 | "✅ UI/UX design: the designer imported the screens into Figma. karant.ai is recording the import in the project's repository; the approval card follows." | None |
| D2-12 | Import recording failed | v2 | "The designer finished, but karant.ai could not put the design in the project's repository: <reason>. The design is kept in Figma; tell the platform team so they can hand it over again." | None (no retry offered) |
| D2-13 | Design card with Figma | v2 | "UI/UX design: ready for your decision": "Eve agents designed the screens from the approved specification and graders scored them; the designer imported them into Figma unchanged…" Facts: grading, "The graders rendered every screen in Chromium at its width (390 or 1280 px)", "Imported into Figma unchanged from commit abc1234: D documents, F frames", Figma version and last edit, "Approve merges the design. Release checks that the Figma pages have not changed since." Links incl. Open in Figma. Shared card states GT-*. | Approve (after checks), Reject, Request revision |
| D2-14 | Design card without Figma | v2 | "UI/UX design: ready for your decision": "The screens are designed from the approved specification and graded. Open the design document and design/screens.html in the pull request, then decide below." The agent says in one sentence why the import did not start; facts may add "Not imported into Figma: …". | Approve (after checks), Reject, Request revision |
| D2-15 | Design revision requested | v2 | Closed card and "Revision requested: UI/UX design (pull request #N). The agent is revising it." The UI/UX agent builds again; the new version is imported into a new Figma file "<id> (revised YYYY-MM-DD HH:MM UTC)". | None |
| D2-16 | Design approved, recording | v2 | "Approved: UI/UX design (pull request #N). Recording it as the new baseline. Release starts next." | None |
| D2-17 | Design rejected | v2 | "Rejected: UI/UX design (pull request #N). Nothing was merged." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-D2-01 | SR-08 SRS approved, recording → D2-01 UI/UX agent started | valid | Gate chain after the SRS baseline is recorded | System | Recording pull request merged; the next step is uiux | The UI/UX agent's session starts ("Workflow uiux.") | SR-09 SRS recording blocked |
| TR-D2-02 | D2-01 UI/UX agent started → D2-02 UI/UX agent running | valid | The agent's stream shows activity | Agent |  |  |  |
| TR-D2-03 | D2-02 UI/UX agent running → D2-03 Build stopped without a card | failure | The build tool stops or fails | Agent |  | Round commits may remain on uiux/<id>/<stamp>; no pull request | Reply in the thread to ask for another run |
| TR-D2-04 | D2-03 Build stopped without a card → D2-02 UI/UX agent running | valid | A reply in the thread asking for another run | Project member (thread.reply) |  |  |  |
| TR-D2-05 | D2-02 UI/UX agent running → D2-04 Graded; import into Figma started | valid | Screens built and graded, kept screens importable, import started | Agent → system | Designer configured; platform database connected; run started from a Slack thread | Commits per graded round; docs/uiux-grading.md; pull request "UI/UX design: <id>"; design_runs row kind import; the designer routine fired | D2-14 Design card without Figma |
| TR-D2-06 | D2-02 UI/UX agent running → D2-14 Design card without Figma | failure | Screens graded but the import cannot start (no Slack thread, designer not set up, database not connected, designer start refused, screens not importable) | Agent |  | Pull request and grading record; the card is posted without a Figma file | Decide on the card; see known gap: Release then refuses for lack of a Figma import |
| TR-D2-07 | D2-04 Graded; import into Figma started → D2-05 Import waiting for the designer | valid | The phase watch posts the import status | Phase watch |  |  |  |
| TR-D2-08 | D2-05 Import waiting for the designer → D2-07 Import working | valid | The designer reads its inputs and checks in | Karant designer (run key) | Key matches; screens found at the recorded commit |  |  |
| TR-D2-09 | D2-05 Import waiting for the designer → D2-06 Import retried automatically | failure | Not started 5 minutes after the request | Phase watch |  | Old run not-started; a new run fired |  |
| TR-D2-10 | D2-06 Import retried automatically → D2-09 Import stopped | failure | The retry does not start either | Phase watch |  |  | Start the design again |
| TR-D2-11 | D2-07 Import working → D2-08 Import quiet | valid | 5 minutes without a sign of life | Phase watch |  |  |  |
| TR-D2-12 | D2-08 Import quiet → D2-07 Import working | valid | A sign of life after being quiet | Designer / phase watch |  |  |  |
| TR-D2-13 | D2-08 Import quiet → D2-09 Import stopped | failure | 15 minutes without a sign of life, or 60 minutes since the start | Phase watch |  |  | Start the design again |
| TR-D2-14 | D2-09 Import stopped → D2-10 Import started again | valid | Start the design again | Project member (thread.reply) | The newest run; a restartable status | Old run failed ("started again"); a new import run into a new Figma file | D2-09 Import stopped: Private: "The design was not started again: …" |
| TR-D2-15 | D2-10 Import started again → D2-05 Import waiting for the designer | valid | The new run is requested | System |  |  |  |
| TR-D2-16 | D2-07 Import working → D2-11 Import reported | valid | The designer reports the import | Karant designer | Key; every imported document matches the graded one byte for byte; Figma readable | New Figma file "<id>" (or "<id> (revised …)"); karant.ai reads its version, last edit and page fingerprints; docs/figma/provenance.json committed on the open pull request | A refused report gets no Slack message; the run turns quiet, then stopped |
| TR-D2-17 | D2-11 Import reported → D2-13 Design card with Figma | valid | Hand-over | System |  | Card posted and registered; channel line "UI/UX design · waiting for approval. Next to act: @A." | D2-12 Import recording failed |
| TR-D2-18 | D2-11 Import reported → D2-12 Import recording failed | failure | GitHub refuses the hand-over | System |  |  | None offered: tell the platform team |
| TR-D2-19 | D2-13 Design card with Figma → D2-15 Design revision requested | valid | Request revision with a reason | Approver of UI/UX design | Card open; the bound session's agent is uiux | Decision comment; "Revision sent to the uiux agent."; the agent builds again on the same pull request; a new import and a new card follow | SR-07 SRS revision not delivered |
| TR-D2-20 | D2-15 Design revision requested → D2-02 UI/UX agent running | valid | The UI/UX agent runs the build again with the reason | Agent |  |  |  |
| TR-D2-21 | D2-13 Design card with Figma → D2-16 Design approved, recording | valid | Approve | Approver of UI/UX design | Mandatory checks passed; card open and registered | Pull request merged; uiux baseline recorded; Release starts |  |
| TR-D2-22 | D2-14 Design card without Figma → D2-16 Design approved, recording | valid | Approve on the card without Figma | Approver of UI/UX design |  |  |  |
| TR-D2-23 | D2-16 Design approved, recording → RL-01 Release agent running | valid | Gate chain after the merge | System |  |  | DS-20 Recording blocked |
| TR-D2-24 | D2-13 Design card with Figma → D2-17 Design rejected | valid | Reject with a reason | Approver |  | Nothing merged; project stops |  |

## UI/UX v1: UI/UX design

```mermaid
stateDiagram-v2
  direction LR
  state "DS-01 Design start requested" as DS_01
  state "DS-02 Designer start refused" as DS_02
  state "DS-03 Waiting for the designer" as DS_03
  state "DS-04 Retried automatically" as DS_04
  state "DS-05 Never started, twice" as DS_05
  state "DS-06 Designer working" as DS_06
  state "DS-07 Quiet" as DS_07
  state "DS-08 Designer disconnected" as DS_08
  state "DS-09 Designer over time" as DS_09
  state "DS-10 Design reported" as DS_10
  state "DS-11 Hand-over failed" as DS_11
  state "DS-12 Design card: checks running" as DS_12
  state "DS-13 Design card: checks late" as DS_13
  state "DS-14 Design card: checks failed" as DS_14
  state "DS-15 Design card: ready to decide" as DS_15
  state "DS-16 Design card: writing a reason" as DS_16
  state "DS-17 Design card: approvals partial" as DS_17
  state "DS-18 Revision requested" as DS_18
  state "DS-19 Design approved, recording" as DS_19
  state "DS-20 Recording blocked" as DS_20
  state "DS-21 Design rejected" as DS_21
  SU_13 --> DS_01: TR-DS-01
  DS_01 --> DS_03: TR-DS-02
  DS_01 --> DS_02: TR-DS-03 ✗
  DS_03 --> DS_06: TR-DS-04
  DS_03 --> DS_04: TR-DS-05 ✗
  DS_04 --> DS_06: TR-DS-06
  DS_04 --> DS_05: TR-DS-07 ✗
  DS_06 --> DS_07: TR-DS-09
  DS_07 --> DS_06: TR-DS-10
  DS_07 --> DS_08: TR-DS-11 ✗
  DS_08 --> DS_06: TR-DS-12
  DS_06 --> DS_09: TR-DS-13 ✗
  DS_05 --> DS_01: TR-DS-14
  DS_06 --> DS_10: TR-DS-15
  DS_08 --> DS_10: TR-DS-17
  DS_10 --> DS_12: TR-DS-18
  DS_10 --> DS_11: TR-DS-19 ✗
  DS_12 --> DS_15: TR-DS-20
  DS_12 --> DS_13: TR-DS-21 ✗
  DS_13 --> DS_15: TR-DS-22
  DS_12 --> DS_14: TR-DS-23 ✗
  DS_14 --> DS_18: TR-DS-24
  DS_15 --> DS_16: TR-DS-25
  DS_16 --> DS_15: TR-DS-26
  DS_16 --> DS_18: TR-DS-27
  DS_18 --> DS_01: TR-DS-28
  DS_16 --> DS_21: TR-DS-29
  DS_15 --> DS_17: TR-DS-30
  DS_15 --> DS_19: TR-DS-31
  DS_19 --> RL_01: TR-DS-32
  DS_19 --> DS_20: TR-DS-33 ✗
  DS_10 --> DS_12: TR-DS-34
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| DS-01 | Design start requested | v1 | "UI/UX design: starting the designer…" (first run) or "The revision went to the designer…" (revision). This message is the run's status. | None |
| DS-02 | Designer start refused | v1 | "UI/UX design for `id` did not start: <reason>. The project exists. Once the cause is fixed, press Start the design again." | Start the design again |
| DS-03 | Waiting for the designer | v1 | "⏳ UI/UX design: waiting for the designer to start (asked at HH:MM)." | None |
| DS-04 | Retried automatically | v1 | "⏳ … the designer did not start the first time, so karant.ai asked it once more at HH:MM. Waiting for it to start." | None |
| DS-05 | Never started, twice | v1 | "🟠 … stopped: the designer never started, twice. An admin has to check the Karant designer task first…" | Start the design again |
| DS-06 | Designer working | v1 | "🎨 UI/UX design: the designer is working. Latest: <note>. Last sign of life HH:MM (check-in)." | None |
| DS-07 | Quiet | v1 | "⌛ … no news from the designer since HH:MM … with no sign of life by HH:MM, karant.ai calls it stopped." | None |
| DS-08 | Designer disconnected | v1 | "🟠 … stopped: the designer stopped responding: no sign of life for 15 minutes…" | Start the design again |
| DS-09 | Designer over time | v1 | "🟠 … stopped: the designer has worked for 60 minutes without finishing…" | Start the design again |
| DS-10 | Design reported | v1 | "✅ UI/UX design: the designer finished. karant.ai is putting the design in the project's repository; the approval card follows." | None |
| DS-11 | Hand-over failed | v1 | "The designer finished, but karant.ai could not put the design in the project's repository: <reason>…" | None (no retry offered) |
| DS-12 | Design card: checks running | v1 | "UI/UX design: ready for your decision", facts, links incl. Open in Figma, Approver, "Mandatory checks (0 of 1)", disabled Approve. | Checks running (explains), Reject, Request revision |
| DS-13 | Design card: checks late | v1 | As DS-12 plus ":warning: The checks have not started after 10 minutes…" | As DS-12 |
| DS-14 | Design card: checks failed | v1 | "✗ Checks failed" instead of Approve; maybe "Sent back to the agent automatically". | Reject, Request revision |
| DS-15 | Design card: ready to decide | v1 | "Mandatory checks (1 of 1 passed): ✓ Repository layout" and Approve. | Approve, Reject, Request revision |
| DS-16 | Design card: writing a reason | v1 | The buttons become one text field for the reason (sent with Enter) and Cancel. | Type the reason and press Enter, Cancel |
| DS-17 | Design card: approvals partial | v1 | "Approvals: n of m" when every named approver must approve. | Approve (remaining approvers), Reject, Request revision |
| DS-18 | Revision requested | v1 | Closed card "Revision requested by @X: “note”. A new card follows…" and "The revision went to the designer, who edits the same Figma file." | None |
| DS-19 | Design approved, recording | v1 | Closed card "✅ Approved by @X"; "Approved: UI/UX design (pull request #N). Recording it as the new baseline. Release starts next." | None |
| DS-20 | Recording blocked | v1 | "recording PR #N not merged: CI <state>"; no Release run. | None (no retry offered) |
| DS-21 | Design rejected | v1 | Closed card "Closed. Rejected by @X: “reason”. Nothing was merged." | None (no way back) |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-DS-01 | SU-13 Project created → DS-01 Design start requested | valid | Project created on UI/UX v1 with the designer configured | System |  | design_runs row (kind first, status started, key hash only); Status message posted and stored (status_ts) |  |
| TR-DS-02 | DS-01 Design start requested → DS-03 Waiting for the designer | valid | Claude Code accepts the start | System → Karant designer task |  | POST routines/<task>/fire with anthropic-version and the run's three addresses under /eve/specification/v1/design/runs/<id>; Session URL stored |  |
| TR-DS-03 | DS-01 Design start requested → DS-02 Designer start refused | failure | Claude Code refuses the start (401/403/other) | System |  | Run moved to failed with Claude Code's reason; Notice with the reason and Start the design again |  |
| TR-DS-04 | DS-03 Waiting for the designer → DS-06 Designer working | valid | The designer reads its inputs, then checks in | Karant designer (one-time run key) |  | GET inputs answered 200 with the brief; Run moved to inputs-read; signal recorded; Status message edited: "the designer is working. Latest…" |  |
| TR-DS-05 | DS-03 Waiting for the designer → DS-04 Retried automatically | failure | Nothing read 5 minutes after the start (watch, every 2 minutes) | Phase watch |  | Run moved to not-started; a new run started once (auto_restart true); The same status message edited (no new post) |  |
| TR-DS-06 | DS-04 Retried automatically → DS-06 Designer working | valid | The retried designer reads its inputs | Karant designer |  | As TR-DS-04 |  |
| TR-DS-07 | DS-04 Retried automatically → DS-05 Never started, twice | failure | The retry also reads nothing in 5 minutes | Phase watch |  | Run moved to not-started; no third start; Status message becomes the notice with the cause and Start the design again |  |
| TR-DS-08 | DS-06 Designer working → DS-06 Designer working | valid | Check-in or a Figma edit seen by Karant | Karant designer / phase watch |  | last_signal_at and note updated; Status edited in place only when its text changes |  |
| TR-DS-09 | DS-06 Designer working → DS-07 Quiet | valid | 5 minutes without a sign of life | Phase watch |  | Status edited to quiet |  |
| TR-DS-10 | DS-07 Quiet → DS-06 Designer working | valid | A sign of life after being quiet | Designer / phase watch |  | Status back to working |  |
| TR-DS-11 | DS-07 Quiet → DS-08 Designer disconnected | failure | 15 minutes without a sign of life | Phase watch |  | Run moved to disconnected; Status becomes the notice with Start the design again |  |
| TR-DS-12 | DS-08 Designer disconnected → DS-06 Designer working | valid | A late check-in from the disconnected designer | Karant designer |  | Run back to inputs-read |  |
| TR-DS-13 | DS-06 Designer working → DS-09 Designer over time | failure | 60 minutes since the start | Phase watch |  | Run moved to timed-out; notice |  |
| TR-DS-14 | DS-05 Never started, twice → DS-01 Design start requested | valid | Start the design again | Project member (thread.reply) | Only the newest run, only when stopped; atomic claim | Old run failed "started again"; new run started with the same kind, note and file; The clicked notice becomes the new run's status |  |
| TR-DS-15 | DS-06 Designer working → DS-10 Design reported | valid | The designer reports (file key, design document, every script) | Karant designer |  | Report checked; Karant reads the Figma file itself (version, pages, fingerprints); Run moved to reported, result stored once; Status: "the designer finished…" |  |
| TR-DS-16 | DS-06 Designer working → DS-06 Designer working | failure | A report that is refused (400) or Figma unreadable (502) | Karant designer |  | Nothing stored; the designer is told to send again |  |
| TR-DS-17 | DS-08 Designer disconnected → DS-10 Design reported | valid | A late report from a disconnected or timed-out run | Karant designer |  | Report accepted |  |
| TR-DS-18 | DS-10 Design reported → DS-12 Design card: checks running | valid | Hand-over (after the report is acknowledged) | System |  | Commit on uiux/<id>/<stamp>: docs/uiux-design.md, docs/figma/provenance.json, docs/figma/scripts/NN.js; message names the Figma file, version, page fingerprints, scripts; Pull request opened; Project check requested; Card posted with Figma link, facts, approvers, readiness; draft PDF; next-step line | DS-11 Hand-over failed |
| TR-DS-19 | DS-10 Design reported → DS-11 Hand-over failed | failure | GitHub refuses the hand-over | System |  | Thread told; design kept in Figma |  |
| TR-DS-20 | DS-12 Design card: checks running → DS-15 Design card: ready to decide | valid | The project check passes | Platform check (GitHub Actions) and the phase watch |  | check run "check" succeeded on the head commit; Card redrawn: 1 of 1 passed, Approve |  |
| TR-DS-21 | DS-12 Design card: checks running → DS-13 Design card: checks late | failure | The check has not started after 10 minutes | Phase watch |  | Note on the card; check asked for again (every 10 min for an hour, then hourly) |  |
| TR-DS-22 | DS-13 Design card: checks late → DS-15 Design card: ready to decide | valid | The late check passes | Platform check |  | As TR-DS-20 |  |
| TR-DS-23 | DS-12 Design card: checks running → DS-14 Design card: checks failed | failure | The check fails | Platform check |  | Card shows Checks failed |  |
| TR-DS-24 | DS-14 Design card: checks failed → DS-18 Revision requested | valid | Automatic send-back (at most twice) | Phase watch |  | A revision run with the failure as its note |  |
| TR-DS-25 | DS-15 Design card: ready to decide → DS-16 Design card: writing a reason | valid | Request revision or Reject | Approver of UI/UX design |  | Slack sends the click to the app (block_actions request); Buttons become the reason field |  |
| TR-DS-26 | DS-16 Design card: writing a reason → DS-15 Design card: ready to decide | valid | Cancel | Approver |  | Buttons restored with readiness |  |
| TR-DS-27 | DS-16 Design card: writing a reason → DS-18 Revision requested | valid | Type the revision note and press Enter | Approver of UI/UX design |  | Signed decision comment on the PR; Card closed; decision notice; decision log; Revision delivered to the designer |  |
| TR-DS-28 | DS-18 Revision requested → DS-01 Design start requested | valid | Revision run starts on the same Figma file | System |  | design_runs row kind revision, note, figma_file_key; "The revision went to the designer…" becomes its status |  |
| TR-DS-29 | DS-16 Design card: writing a reason → DS-21 Design rejected | valid | Type the reject reason and press Enter | Approver |  | Decision comment; PR closed; Card closed; notice; channel line rejected |  |
| TR-DS-30 | DS-15 Design card: ready to decide → DS-17 Design card: approvals partial | valid | Approve when every named approver must approve (not the last) | Approver |  | Approval comment; nothing merged |  |
| TR-DS-31 | DS-15 Design card: ready to decide → DS-19 Design approved, recording | valid | Approve (the last needed approval) | Approver of UI/UX design (named on the project; role eligible) | Slack signature; button matches the gate repository; policy phase.approve; readiness passed; idempotency key | Signed decision comment, then the PR merged; Card closed "Approved by @X"; decision notice; channel line; decision log |  |
| TR-DS-32 | DS-19 Design approved, recording → RL-01 Release agent running | valid | Gate chain after the merge | System |  | Baseline recorded: sha256 of docs/uiux-design.md at the merge commit, in project.yaml (uiux block) via a recording PR; Transition comment next = release; Release agent session started | DS-20 Recording blocked |
| TR-DS-33 | DS-19 Design approved, recording → DS-20 Recording blocked | failure | The recording PR's check does not pass in 5 minutes | System |  | "recording PR #N not merged"; chain stops |  |
| TR-DS-34 | DS-10 Design reported → DS-12 Design card: checks running | valid | A revision's hand-over | System |  | New commit on the same PR (no new PR); new card |  |

## Release (both workflows)

```mermaid
stateDiagram-v2
  direction LR
  state "RL-01 Release agent running" as RL_01
  state "RL-02 Release refused: design changed" as RL_02
  state "RL-03 Release card" as RL_03
  state "RL-04 Release revision requested" as RL_04
  state "RL-05 Release approved, recording" as RL_05
  state "RL-06 Release rejected" as RL_06
  DS_19 --> RL_01: TR-DS-32
  RL_01 --> RL_03: TR-RL-01
  RL_01 --> RL_02: TR-RL-02 ✗
  RL_01 --> RL_02: TR-RL-03 ✗
  RL_03 --> RL_04: TR-RL-05
  RL_04 --> RL_03: TR-RL-06
  RL_03 --> RL_05: TR-RL-08
  RL_05 --> CL_01: TR-RL-09
  RL_03 --> RL_06: TR-RL-11
  D2_16 --> RL_01: TR-D2-23
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| RL-01 | Release agent running | v1, v2 | One status: "Release running · stage k of 4…", bar, time; the shared agent-run states AR-*. | Check now when stalled |
| RL-02 | Release refused: design changed | v1, v2 | The agent's reply names the Figma pages edited, added or removed since approval, the design document changed, or (v2) no Figma import recorded; no card. | None that works (no way back to the design step) |
| RL-03 | Release card | v1, v2 | "Release: ready for your decision": nothing built or deployed; approved baselines verified (v1: UI/UX design; v2: Requirements (SRS) and UI/UX design); Figma pages unchanged n/n; v2 also lists every grader metric below 8 and every decision still Proposed under Known limitations. | Approve (after checks), Reject, Request revision |
| RL-04 | Release revision requested | v1, v2 | Closed card; "Revision requested: Release… The agent is revising it." | None |
| RL-05 | Release approved, recording | v1, v2 | "Approved: Release (pull request #N). Recording it as the new baseline. Closure starts next." No hosting or Vercel line. | None |
| RL-06 | Release rejected | v1, v2 | "Rejected: Release (pull request #N). Nothing was merged." | None (no way back) |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-RL-01 | RL-01 Release agent running → RL-03 Release card | valid | The Release agent loads the approved design and opens its pull request | Release agent |  | Loader reads the uiux baseline at HEAD and at its merge commit; hashes match; Figma read again; every page matches provenance.json; No tests run; release-notes.md has What is delivered and Known limitations only; release-verification.md: Figma at delivery, pages unchanged n/n; Card posted |  |
| TR-RL-02 | RL-01 Release agent running → RL-02 Release refused: design changed | failure | A Figma page was edited, added or removed after approval | Release agent |  | No release PR; the reply names the changed pages |  |
| TR-RL-03 | RL-01 Release agent running → RL-02 Release refused: design changed | failure | docs/uiux-design.md changed on main after approval | Release agent |  | Loader stops with uiux-hash-mismatch |  |
| TR-RL-04 | RL-03 Release card → RL-03 Release card | valid | The release check passes; Approve appears | Platform check |  | As TR-DS-20 |  |
| TR-RL-05 | RL-03 Release card → RL-04 Release revision requested | valid | Request revision (reason) | Approver of Release |  | Revision delivered to the bound Release session |  |
| TR-RL-06 | RL-04 Release revision requested → RL-03 Release card | valid | The agent revises; new commit on the same PR; new card | Release agent |  | Same PR, new commit |  |
| TR-RL-08 | RL-03 Release card → RL-05 Release approved, recording | valid | Approve | Approver of Release |  | Decision comment, PR merged; No hosting, Vercel or Neon message |  |
| TR-RL-09 | RL-05 Release approved, recording → CL-01 Closure agent running | valid | Gate chain: release baseline recorded; Closure started | System |  | release baseline in project.yaml; Closure session started |  |
| TR-RL-11 | RL-03 Release card → RL-06 Release rejected | valid | Reject (reason) | Approver of Release |  | PR closed |  |

## Closure (both workflows)

```mermaid
stateDiagram-v2
  direction LR
  state "PH-5 Complete" as PH_5
  state "CL-01 Closure agent running" as CL_01
  state "CL-02 Closure refused" as CL_02
  state "CL-03 Closure card" as CL_03
  state "CL-04 Closure revision requested" as CL_04
  state "CL-05 Closure approved, recording" as CL_05
  state "CL-06 Closure rejected" as CL_06
  PH_4 --> PH_5: TR-L0-05
  RL_05 --> CL_01: TR-RL-09
  CL_01 --> CL_03: TR-CL-01
  CL_01 --> CL_02: TR-CL-02 ✗
  CL_03 --> CL_04: TR-CL-05
  CL_04 --> CL_03: TR-CL-06
  CL_03 --> CL_05: TR-CL-08
  CL_05 --> PH_5: TR-CL-09
  CL_03 --> CL_06: TR-CL-11
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| PH-5 | Complete | v1, v2 | "<workflow title> workflow complete: <steps in order>. No further step starts." The channel line: "<last step> approved · every step of this project is approved." |  |
| CL-01 | Closure agent running | v1, v2 | "Closure running · stage k of 4…"; shared agent-run states AR-*. | Check now when stalled |
| CL-02 | Closure refused | v1, v2 | The agent's reply says why the closure report was refused (missing sections, findings). | Reply in the thread; the Closure agent reads it |
| CL-03 | Closure card | v1, v2 | "Closure: ready for your decision": approved baselines verified (v1 2/2: UI/UX design, Release; v2 3/3: SRS, UI/UX design, Release), "Approve closes the project." | Approve (PM only), Reject, Request revision |
| CL-04 | Closure revision requested | v1, v2 | Closed card; "Revision requested: Closure… The agent is revising it." | None |
| CL-05 | Closure approved, recording | v1, v2 | "Approved: Closure (pull request #N). Recording it as the new baseline." | None |
| CL-06 | Closure rejected | v1, v2 | "Rejected: Closure (pull request #N). Nothing was merged." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-CL-01 | CL-01 Closure agent running → CL-03 Closure card | valid | The Closure agent writes the report and opens its pull request | Closure agent |  | Baselines uiux and release verified; Outcome gives the approved Figma link; no production link asked; Card posted |  |
| TR-CL-02 | CL-01 Closure agent running → CL-02 Closure refused | failure | The closure report is refused (sections, findings) | Closure agent |  | No PR; reply says why |  |
| TR-CL-05 | CL-03 Closure card → CL-04 Closure revision requested | valid | Request revision | Approver of Closure |  | Revision delivered to the Closure session |  |
| TR-CL-06 | CL-04 Closure revision requested → CL-03 Closure card | valid | The agent revises; new card | Closure agent |  | Same PR, new commit |  |
| TR-CL-08 | CL-03 Closure card → CL-05 Closure approved, recording | valid | Approve | Approver of Closure (PM only) |  | PR merged |  |
| TR-CL-09 | CL-05 Closure approved, recording → PH-5 Complete | valid | Gate chain: closure baseline recorded; no next step | System |  | Closure baseline recorded; no next step; "<workflow title> workflow complete: <steps>. No further step starts."; channel line: every step approved |  |
| TR-CL-11 | CL-03 Closure card → CL-06 Closure rejected | valid | Reject | Approver of Closure |  | PR closed |  |

## Shared: an approval card

Every gate card (SRS, UI/UX design, Release, Closure) moves through these states.

```mermaid
stateDiagram-v2
  direction LR
  state "GT-01 Card: checks running" as GT_01
  state "GT-02 Card: ready" as GT_02
  state "GT-03 Card: checks failed" as GT_03
  state "GT-04 Card: writing a reason" as GT_04
  state "GT-05 Card: approvals partial" as GT_05
  state "GT-06 Card: approved" as GT_06
  state "GT-07 Card: revision requested" as GT_07
  state "GT-08 Card: rejected" as GT_08
  state "GT-09 Card: replaced (stale)" as GT_09
  state "GT-10 Card no longer open" as GT_10
  GT_01 --> GT_02: TR-GT-01
  GT_01 --> GT_03: TR-GT-02 ✗
  GT_02 --> GT_04: TR-GT-03
  GT_04 --> GT_02: TR-GT-04
  GT_02 --> GT_06: TR-GT-05
  GT_02 --> GT_05: TR-GT-06
  GT_04 --> GT_07: TR-GT-07
  GT_04 --> GT_08: TR-GT-08
  GT_02 --> GT_09: TR-GT-09
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| GT-01 | Card: checks running | v1, v2 | Disabled Approve "Checks running (x of y)". | Reject, Request revision |
| GT-02 | Card: ready | v1, v2 | Approve enabled. | Approve, Reject, Request revision |
| GT-03 | Card: checks failed | v1, v2 | "✗ Checks failed". | Reject, Request revision |
| GT-04 | Card: writing a reason | v1, v2 | Text field and Cancel. | Enter, Cancel |
| GT-05 | Card: approvals partial | v1, v2 | "Approvals: n of m". | Approve, Reject, Request revision |
| GT-06 | Card: approved | v1, v2 | "✅ Approved by @X." No buttons. | None |
| GT-07 | Card: revision requested | v1, v2 | "Closed. Revision requested by @X: “…”." | None |
| GT-08 | Card: rejected | v1, v2 | "Closed. Rejected by @X: “…”. Nothing was merged." | None |
| GT-09 | Card: replaced (stale) | v1, v2 | A new card: "This card replaces an earlier one: people added commits after it…" | As GT-01/GT-02 on the new card |
| GT-10 | Card no longer open | v1, v2 | A press on a decided or replaced card, or on a card with no karant.ai record, is refused privately: "This card is no longer open: it was decided, or a newer card replaced it. Nothing was recorded. Use the newest card in this thread." (#394) | Use the newest card |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-GT-01 | GT-01 Card: checks running → GT-02 Card: ready | valid | Mandatory checks pass | Phase watch |  | Card redrawn with Approve |  |
| TR-GT-02 | GT-01 Card: checks running → GT-03 Card: checks failed | failure | A mandatory check fails | Phase watch |  | Checks failed button |  |
| TR-GT-03 | GT-02 Card: ready → GT-04 Card: writing a reason | valid | Request revision or Reject | Approver |  | Reason field |  |
| TR-GT-04 | GT-04 Card: writing a reason → GT-02 Card: ready | valid | Cancel | Approver |  | Buttons back |  |
| TR-GT-05 | GT-02 Card: ready → GT-06 Card: approved | valid | Approve | Approver |  | Card closed "✅ Approved by @X."; pull request merged; baseline recorded; next step starts; channel line "<step> approved · the next step is starting" |  |
| TR-GT-06 | GT-02 Card: ready → GT-05 Card: approvals partial | valid | Approve, not the last of several required | Approver |  | Approval comment only |  |
| TR-GT-07 | GT-04 Card: writing a reason → GT-07 Card: revision requested | valid | Enter a revision reason | Approver |  | Card closed: "↩️ Closed. Revision requested by @X: “note” A new card follows when the agent has revised it."; decision recorded in gate_cards and on the pull request; channel line "sent back for revision" |  |
| TR-GT-08 | GT-04 Card: writing a reason → GT-08 Card: rejected | valid | Enter a reject reason | Approver |  | PR closed |  |
| TR-GT-09 | GT-02 Card: ready → GT-09 Card: replaced (stale) | valid | Click on a card whose PR head moved | Approver |  | A new card replaces it; nothing decided |  |

## Shared: an agent run

Every agent step (SRS and UI/UX design on v2; Release and Closure on both) moves through these states.

```mermaid
stateDiagram-v2
  direction LR
  state "AR-01 Agent starting" as AR_01
  state "AR-02 Agent running" as AR_02
  state "AR-03 Agent asked a question" as AR_03
  state "AR-04 Agent may have stopped" as AR_04
  state "AR-05 Agent failed" as AR_05
  state "AR-06 Agent replied, no card" as AR_06
  state "AR-07 Agent posted its card" as AR_07
  state "AR-08 Agent stopped: project or workflow unknown" as AR_08
  AR_01 --> AR_02: TR-AR-01
  AR_02 --> AR_03: TR-AR-02
  AR_03 --> AR_02: TR-AR-03
  AR_03 --> AR_02: TR-AR-04
  AR_02 --> AR_04: TR-AR-05 ✗
  AR_04 --> AR_02: TR-AR-06
  AR_02 --> AR_05: TR-AR-07 ✗
  AR_05 --> AR_02: TR-AR-08
  AR_02 --> AR_06: TR-AR-09
  AR_02 --> AR_07: TR-AR-10
  AR_06 --> AR_02: TR-AR-11
  AR_02 --> AR_08: TR-AR-12 ✗
  AR_08 --> AR_02: TR-AR-13
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| AR-01 | Agent starting | v1, v2 | "⏳ 🔵 <Step> started for `id`." | None |
| AR-02 | Agent running | v1, v2 | "<Step> running · stage k of 4: …", bar, minutes, "Reply continue…". | None needed; reply "continue" reads on |
| AR-03 | Agent asked a question | v1, v2 | Question card with option buttons; status "💬 waiting for your answer below". | Press an option button, or type the answer in the thread |
| AR-04 | Agent may have stopped | v1, v2 | "🟠 <Step> may have stopped. … Press Check now, or reply continue" with Check now. | Check now, or reply "continue" |
| AR-05 | Agent failed | v1, v2 | "🔴 <Step> stopped with an error: <msg>. Press Try again, or reply "continue" in this thread; if it fails the same way, ask karant.ai to start this step again." with a Try again button (#408) | Try again, or reply "continue" |
| AR-06 | Agent replied, no card | v1, v2 | "✅ <Step>: done. The reply is below." and the reply. | Reply in the thread with an instruction |
| AR-07 | Agent posted its card | v1, v2 | "✅ <Step>: done. Your decision is needed on the card below. Waiting for @…" | The card's buttons |
| AR-08 | Agent stopped: project or workflow unknown | v1, v2 | "🔴 <Step> stopped before doing any work: its session could not tell which project and workflow it is for, and karant.ai does not guess… Nothing was changed. Press Try again, or reply "continue"…" (#414) | Try again, or reply "continue" |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-AR-01 | AR-01 Agent starting → AR-02 Agent running | valid | The agent's stream shows activity | Agent |  | Status edited with stage and time |  |
| TR-AR-02 | AR-02 Agent running → AR-03 Agent asked a question | valid | The agent asks a question | Agent |  | Question card; status waiting; channel line names who must answer |  |
| TR-AR-03 | AR-03 Agent asked a question → AR-02 Agent running | valid | An option button is pressed | Project member |  | Answer logged; session continued |  |
| TR-AR-04 | AR-03 Agent asked a question → AR-02 Agent running | valid | A typed answer in the thread | Project member |  | Answer passed to the session |  |
| TR-AR-05 | AR-02 Agent running → AR-04 Agent may have stopped | failure | 10 minutes without stream activity | Phase watch |  | Status: may have stopped, with Check now |  |
| TR-AR-06 | AR-04 Agent may have stopped → AR-02 Agent running | valid | Check now, or the watch finds activity | Project member / phase watch |  | Status: running again since… |  |
| TR-AR-07 | AR-02 Agent running → AR-05 Agent failed | failure | The agent's turn fails | Agent |  | Status: stopped with an error |  |
| TR-AR-08 | AR-05 Agent failed → AR-02 Agent running | valid | Try again on the failed status (#408), or reply "continue" | Project member (thread.reply) |  | Acknowledged and logged as a decision ("continue (Try again)"); a new status message; the agent continues |  |
| TR-AR-09 | AR-02 Agent running → AR-06 Agent replied, no card | valid | The agent replies without a card | Agent |  | Reply posted; status done |  |
| TR-AR-10 | AR-02 Agent running → AR-07 Agent posted its card | valid | The agent's tool posts the card | Agent |  | Card and next-step line |  |
| TR-AR-11 | AR-06 Agent replied, no card → AR-02 Agent running | valid | Reply with an instruction (as the next-step line advises) | Project member |  | Session continued |  |
| TR-AR-12 | AR-02 Agent running → AR-08 Agent stopped: project or workflow unknown | failure | The run's session cannot tell which project and workflow it is for | Agent harness |  |  | Try again, or reply "continue" |
| TR-AR-13 | AR-08 Agent stopped: project or workflow unknown → AR-02 Agent running | valid | Try again, or reply "continue" | Project member (thread.reply) |  |  |  |

## Help and typed messages

```mermaid
stateDiagram-v2
  direction LR
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-HP-01 | PH-0 No project → PH-0 No project | valid | @karant.ai /help at the top level | Member |  | Private answer: organization, role, workflows, how to start |  |
| TR-HP-02 | SU-03 Choosing the workflow → SU-03 Choosing the workflow | valid | @karant.ai /help in a setup thread | Member |  | Private answer naming the step and who may continue |  |
| TR-HP-03 | DS-12 Design card: checks running → DS-12 Design card: checks running | valid | @karant.ai /help during the design step | Member |  | Private help: the step, "waiting for approval", what the step makes, "You are an approver of this step (@X)" or "You cannot approve this step. Who can: @…" (#401) |  |
| TR-HP-04 | RL-01 Release agent running → RL-01 Release agent running | valid | @karant.ai /help during Release or Closure | Member |  | Private answer for the step |  |
| TR-HP-05 | PH-5 Complete → PH-5 Complete | valid | @karant.ai /help after completion | Member |  | Private help: "Every step is approved; the project is complete. Nothing waits for anyone." (#402) |  |
| TR-TM-01 | DS-12 Design card: checks running → DS-12 Design card: checks running | valid | A typed mention in a project's thread | Member |  | While an approval card waits: held, and the person is told privately to use the card's buttons ("…this message was not passed to the agent and changed nothing"). While an agent step runs: passed to that step's agent. While no agent runs (the v1 designer is drawing): the private help answer. |  |
| TR-HP-06 | PH-0 No project → PH-0 No project | valid | A top-level mention that does not ask for a project (a question, "hello", "status") | Member |  | Private top-level help, which says how to start a project; no setup and no channel message (#407) |  |

## Refused actions

```mermaid
stateDiagram-v2
  direction LR
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-X-01 | SU-03 Choosing the workflow → SU-03 Choosing the workflow | prohibited | A member whose role lacks project.create presses a setup card | Member without project.create |  | Refused privately; nothing changes |  |
| TR-X-02 | SU-00 Menu shown → SU-00 Menu shown | prohibited | Someone presses another person's menu card | Any other member |  | "Only @X can answer this card…" |  |
| TR-X-03 | SU-11 Creating the project → SU-11 Creating the project | prohibited | A second click on Create project | Anyone |  | "already being created"; one repository |  |
| TR-X-04 | SU-07 Team and approvals → SU-07 Team and approvals | prohibited | Done while nobody may approve the first step (v1: UI/UX design; v2: Requirements (SRS)) | Member |  | Refused privately: "Nobody is allowed to approve <first step>, the first step. Allow it for someone on the team first…" |  |
| TR-X-05 | SU-08 One member's approvals → SU-08 One member's approvals | prohibited | Allow Closure for a non-PM | Member |  | No tick offered (🔒 PM only); stored stages refused |  |
| TR-X-06 | DS-12 Design card: checks running → DS-12 Design card: checks running | prohibited | Approve before the checks pass | Approver |  | Only the explaining button; the server also refuses |  |
| TR-X-07 | DS-15 Design card: ready to decide → DS-15 Design card: ready to decide | prohibited | Someone who is not an approver presses a decision | Member not named for UI/UX design |  | Refused privately; nothing recorded |  |
| TR-X-08 | DS-15 Design card: ready to decide → DS-15 Design card: ready to decide | prohibited | The same decision clicked twice | Approver |  | Replay: one decision, one notice |  |
| TR-X-09 | DS-06 Designer working → DS-06 Designer working | prohibited | A report or check-in with a wrong key, or naming another Figma file | Anyone |  | 404 / 400; nothing stored |  |
| TR-X-10 | DS-06 Designer working → DS-06 Designer working | prohibited | The replaced designer checks in after a restart | Old designer |  | 409 "a newer run replaced this one: stop now" |  |
| TR-X-11 | DS-05 Never started, twice → DS-05 Never started, twice | prohibited | Start the design again pressed twice | Member |  | One new run; the second click is refused |  |
| TR-X-12 | DS-18 Revision requested → DS-18 Revision requested | prohibited | A revision while a design run is drawing | Approver |  | No second designer; the person is told |  |
| TR-X-13 | DS-12 Design card: checks running → DS-12 Design card: checks running | prohibited | Release starts before the design is approved | System |  | No Release session; loader would stop with uiux-not-approved |  |
| TR-X-14 | CL-03 Closure card → CL-03 Closure card | prohibited | A non-PM approves Closure | SA, AE or Dev |  | Refused privately |  |
| TR-X-15 | RL-01 Release agent running → RL-01 Release agent running | prohibited | The Release or Closure agent asks for tests, How to run or a production link | Agent |  | Never asked on a UI/UX project |  |
| TR-X-16 | GT-06 Card: approved → GT-10 Card no longer open | prohibited | A decision pressed on a card that was decided or replaced | Anyone |  | Refused privately; nothing recorded (#394) |  |
| TR-X-17 | GT-02 Card: ready → GT-10 Card no longer open | prohibited | A decision pressed on a card with no karant.ai record (posted before 9 Dec) | Anyone |  | Refused privately; nothing recorded (#394) |  |
| TR-X-18 | GT-02 Card: ready → GT-02 Card: ready | prohibited | A typed message in the thread while an approval card waits | Anyone |  | Held; told privately: "This step is waiting for your decision on pull request #N, so this message was not passed to the agent and changed nothing. Use the buttons on its card…" (#395) |  |

## Error-handling paths

Every failure transition, in one place.

| ID | Where | What goes wrong | What the person sees next | Recovery |
|---|---|---|---|---|
| TR-SU-05 | SU-01 Checking connections | A required connection fails (Slack, GitHub or knowledge) | SU-02 Connections blocked | Check again, Cancel setup |
| TR-SU-10 | SU-04 Waiting for the brief | Reply with a refused file (none .md/.txt, several, over 1 MB) | SU-06 Brief refused | Clear what I received, Cancel setup |
| TR-SU-20 | SU-10 Changing the name | An invalid name | SU-10 Changing the name | Type a name and press Enter, Back |
| TR-SU-23 | SU-11 Creating the project | Repository or files cannot be made | SU-12 Creation failed | Try again (no Cancel) |
| TR-SU-26 | SU-09 Ready to create | Create project when the name was taken meanwhile | SU-09 Ready to create | Create project, Change name, Back to the team, Cancel setup |
| TR-DS-03 | DS-01 Design start requested | Claude Code refuses the start (401/403/other) | DS-02 Designer start refused | Start the design again |
| TR-DS-05 | DS-03 Waiting for the designer | Nothing read 5 minutes after the start (watch, every 2 minutes) | DS-04 Retried automatically | None |
| TR-DS-07 | DS-04 Retried automatically | The retry also reads nothing in 5 minutes | DS-05 Never started, twice | Start the design again |
| TR-DS-11 | DS-07 Quiet | 15 minutes without a sign of life | DS-08 Designer disconnected | Start the design again |
| TR-DS-13 | DS-06 Designer working | 60 minutes since the start | DS-09 Designer over time | Start the design again |
| TR-DS-16 | DS-06 Designer working | A report that is refused (400) or Figma unreadable (502) | DS-06 Designer working | None |
| TR-DS-19 | DS-10 Design reported | GitHub refuses the hand-over | DS-11 Hand-over failed | None (no retry offered) |
| TR-DS-21 | DS-12 Design card: checks running | The check has not started after 10 minutes | DS-13 Design card: checks late | As DS-12 |
| TR-DS-23 | DS-12 Design card: checks running | The check fails | DS-14 Design card: checks failed | Reject, Request revision |
| TR-DS-33 | DS-19 Design approved, recording | The recording PR's check does not pass in 5 minutes | DS-20 Recording blocked | None (no retry offered) |
| TR-RL-02 | RL-01 Release agent running | A Figma page was edited, added or removed after approval | RL-02 Release refused: design changed | None that works (no way back to the design step) |
| TR-RL-03 | RL-01 Release agent running | docs/uiux-design.md changed on main after approval | RL-02 Release refused: design changed | None that works (no way back to the design step) |
| TR-CL-02 | CL-01 Closure agent running | The closure report is refused (sections, findings) | CL-02 Closure refused | Reply in the thread; the Closure agent reads it |
| TR-AR-05 | AR-02 Agent running | 10 minutes without stream activity | AR-04 Agent may have stopped | Check now, or reply "continue" |
| TR-AR-07 | AR-02 Agent running | The agent's turn fails | AR-05 Agent failed | Try again, or reply "continue" |
| TR-GT-02 | GT-01 Card: checks running | A mandatory check fails | GT-03 Card: checks failed | Reject, Request revision |
| TR-AR-12 | AR-02 Agent running | The run's session cannot tell which project and workflow it is for | AR-08 Agent stopped: project or workflow unknown | Try again, or reply "continue" |
| TR-SR-02 | SU-13 Project created | The SRS agent's session cannot be started | SR-02 SRS did not start | Mention @karant.ai in the thread to start it |
| TR-SR-04 | SR-03 SRS agent running | The grading loop stops or fails (brief missing or changed, workflow not recorded, no grader, nothing to grade, no round judged) | SR-04 SRS stopped without a card | Reply in the thread to ask for another run |
| TR-SR-10 | SR-08 SRS approved, recording | The recording pull request's check does not pass in 5 minutes | SR-09 SRS recording blocked | None offered |
| TR-D2-03 | D2-02 UI/UX agent running | The build tool stops or fails | D2-03 Build stopped without a card | Reply in the thread to ask for another run |
| TR-D2-06 | D2-02 UI/UX agent running | Screens graded but the import cannot start (no Slack thread, designer not set up, database not connected, designer start refused, screens not importable) | D2-14 Design card without Figma | Decide on the card; see known gap: Release then refuses for lack of a Figma import |
| TR-D2-09 | D2-05 Import waiting for the designer | Not started 5 minutes after the request | D2-06 Import retried automatically | None |
| TR-D2-10 | D2-06 Import retried automatically | The retry does not start either | D2-09 Import stopped | Start the design again |
| TR-D2-13 | D2-08 Import quiet | 15 minutes without a sign of life, or 60 minutes since the start | D2-09 Import stopped | Start the design again |
| TR-D2-18 | D2-11 Import reported | GitHub refuses the hand-over | D2-12 Import recording failed | None offered: tell the platform team |

## Refused actions

What the workflow must refuse, whatever the interface.

| ID | Where | Attempt | Who | Outcome |
|---|---|---|---|---|
| TR-X-01 | SU-03 Choosing the workflow | A member whose role lacks project.create presses a setup card | Member without project.create | Refused privately; nothing changes |
| TR-X-02 | SU-00 Menu shown | Someone presses another person's menu card | Any other member | "Only @X can answer this card…" |
| TR-X-03 | SU-11 Creating the project | A second click on Create project | Anyone | "already being created"; one repository |
| TR-X-04 | SU-07 Team and approvals | Done while nobody may approve the first step (v1: UI/UX design; v2: Requirements (SRS)) | Member | Refused privately: "Nobody is allowed to approve <first step>, the first step. Allow it for someone on the team first…" |
| TR-X-05 | SU-08 One member's approvals | Allow Closure for a non-PM | Member | No tick offered (🔒 PM only); stored stages refused |
| TR-X-06 | DS-12 Design card: checks running | Approve before the checks pass | Approver | Only the explaining button; the server also refuses |
| TR-X-07 | DS-15 Design card: ready to decide | Someone who is not an approver presses a decision | Member not named for UI/UX design | Refused privately; nothing recorded |
| TR-X-08 | DS-15 Design card: ready to decide | The same decision clicked twice | Approver | Replay: one decision, one notice |
| TR-X-09 | DS-06 Designer working | A report or check-in with a wrong key, or naming another Figma file | Anyone | 404 / 400; nothing stored |
| TR-X-10 | DS-06 Designer working | The replaced designer checks in after a restart | Old designer | 409 "a newer run replaced this one: stop now" |
| TR-X-11 | DS-05 Never started, twice | Start the design again pressed twice | Member | One new run; the second click is refused |
| TR-X-12 | DS-18 Revision requested | A revision while a design run is drawing | Approver | No second designer; the person is told |
| TR-X-13 | DS-12 Design card: checks running | Release starts before the design is approved | System | No Release session; loader would stop with uiux-not-approved |
| TR-X-14 | CL-03 Closure card | A non-PM approves Closure | SA, AE or Dev | Refused privately |
| TR-X-15 | RL-01 Release agent running | The Release or Closure agent asks for tests, How to run or a production link | Agent | Never asked on a UI/UX project |
| TR-X-16 | GT-06 Card: approved | A decision pressed on a card that was decided or replaced | Anyone | Refused privately; nothing recorded (#394) |
| TR-X-17 | GT-02 Card: ready | A decision pressed on a card with no karant.ai record (posted before 9 Dec) | Anyone | Refused privately; nothing recorded (#394) |
| TR-X-18 | GT-02 Card: ready | A typed message in the thread while an approval card waits | Anyone | Held; told privately: "This step is waiting for your decision on pull request #N, so this message was not passed to the agent and changed nothing. Use the buttons on its card…" (#395) |

## Not yet decided or known gaps

- Suspected (from reading the code, to verify): on v2, Request revision on the SRS card first sends the ISO instruction (create_srs_pull_request); the correct re-run starts only when the phase watch re-sends it, 3 or more minutes later.
- Suspected: a v2 design approved without a Figma import (D2-14) leads Release to refuse for lack of a recorded import, with no way on.
- Suspected: older UI/UX projects (revision 1) run the v1 flow but are titled "UI/UX v2 (Eve)" in help and in the completion notice.
- Suspected: the "may have stopped" notice (35 minutes) can show while a v2 grading loop (up to 45 or 60 minutes) is still working.
- Suspected: during a v2 import the channel line says "the agent replied in the thread" instead of saying the import is running.
- Suspected: the v2 import's stop and restart notices say "UI/UX design … Start the design again" and do not mention the import.
- Not modelled as states: the over-limit notice when a thread has more than its workflow's message limit (200), and "karant.ai could not read project `x` just now, so your message was not passed on".
- No way back after Reject at any gate; no retry after a recording pull request's check fails (SR-09, DS-20).

## Sources

- Code: Awannaphasch2016/org-brain `main` at 3696519: lib/workflows.mjs, lib/onboarding*.mjs, lib/project-setup-slack.mjs, lib/project-team.mjs, lib/design-runs.mjs, lib/grade-refine-loop.mjs, lib/slack-gate.mjs and .ts, lib/gate-chain.mjs, lib/release.mjs, lib/closure.mjs, lib/thread-messages.mjs, lib/project-line.mjs, lib/help.mjs, agents/specification/agent/channels/slack.ts and design.ts, agents/uiux/agent/tools/run_uiux_build.ts, agents/specification/agent/tools/run_web_design_spec_loop.ts, harness/.
- The 8 Dec UI/UX acceptance model (branch claude/uiux-acceptance-report, docs/acceptance/uiux-slack/model), brought up to date with #389–#417.
- Live Slack walkthroughs on 9 Dec (org-brain issues #373, #381, #386).
