# ISO workflow in Slack: state transitions

Every state a person can see, every action they can take, every transition, approval gate and error-handling path of karant.ai's ISO workflow in the Slack app, as it runs in production from `main` at commit 3696519 (10 Dec 2026).
It is the reference for keeping Org Brain UI at the same workflow logic: the same states, gates, guards and outcomes, with interactions adapted to the web. The shared groups (setup, approval card, agent run, help, typed messages, refused actions) use the same IDs as the UI/UX file.

## How to read this

- **Workflow logic, to keep the same in every interface:** the states and their IDs, each transition's trigger (as an event), who may do it, its guards, its effects, and where it goes on failure.
- **Slack-specific, to adapt:** the "What the person sees in Slack" and "Actions offered" columns (buttons, thread replies, mentions, private "only visible to you" messages, the project's channel message).
- IDs: PH phases (PH-TOR … PH-CLS for the ten steps); SU setup; ST-<step>-NN step states (TOR, PLN, SRS, ARC, ISS, BLD, TST, UAT, REL, CLS); GT any approval card; AR any agent run. Transitions are TR-<group>-NN.
- Every step has the same core: 01 running, 02 refused without a card, 03 card, 04 revision requested, 05 approved and recording, 06 recording blocked, 07 rejected; extra states follow from 08.
- Kinds: valid (the normal path), failure (something went wrong and the person sees it), prohibited (an action the workflow must refuse). The JSON file beside this one holds the same model.

## Workflows

| Workflow | Steps (approval gates) | Starts from | Notes |
|---|---|---|---|
| ISO (`iso`) | TOR → Project plan → Requirements (SRS) → Architecture → Feature-issue plan → Build → Testing → User acceptance (UAT) → Release → Closure | The terms of reference (TOR): text or one .md/.txt file (up to 1 MB) | One repository per project, made at Create project. Each step is an agent run ending in an approval card; Testing with open code defects loops back to Build. |

## Roles and permissions

| Permission | Who has it | What it allows |
|---|---|---|
| `member` | Every member of the organization in an allowed channel | Use karant.ai at all; help |
| `project.create` | Roles the organization allows (PM by default) | Start a project and continue anyone's setup, including Create project |
| `thread.reply` | Project members and organization admins | Answer an agent, give it an instruction, Check now, Try again, Start the design again |
| `approve <step>` | People named on the project's team for that step. Defaults: PM all ten; SA TOR, Project plan, SRS, Architecture, UAT, Release; AE TOR, Project plan, SRS, UAT, Release; Dev Feature-issue plan, Build, Testing, UAT, Release. Closure: PM only, always. With approval rules off, anyone on the project. | Approve, Request revision, Reject on that step's card |
| `project.manage_access` | Organization admins, and PMs on their own projects | Project approvals: change who is on the project and who approves each step |
| `org.manage_*` | Organization admins | Organization settings: members and roles, connections, approval rules |

## Approval gates

| Gate | Workflows | Who decides | Checks before Approve | Decisions | After Approve |
|---|---|---|---|---|---|
| TOR | ISO | PM, SA or AE | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, tor baseline recorded, Project plan starts |
| Project plan | ISO | PM, SA or AE | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject draft (closes the pull request; no project stop) | Merge, pln baseline recorded, Requirements (SRS) starts |
| Requirements (SRS) | ISO | PM, SA or AE (never Dev) | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, srs baseline recorded, Architecture starts |
| Architecture | ISO | PM or SA | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, arc baseline recorded, Feature-issue plan starts |
| Feature-issue plan | ISO | PM or Dev | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, iss baseline recorded, Build starts; GitHub issues, hosting and database set up |
| Build | ISO | PM or Dev | Project build and tests, Browser verification (+ Proof checks, Vercel preview when present); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, bld baseline recorded, Testing starts |
| Testing | ISO | PM or Dev | Project build and tests, Browser verification (+ Proof checks, Vercel preview when present); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, tst baseline recorded, User acceptance (UAT) starts (or a defect-fix Build when code defects are open) |
| User acceptance (UAT) | ISO | any role | Project build and tests, Browser verification (+ Proof checks, Vercel preview when present); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, uat baseline recorded, Release starts |
| Release | ISO | PM, SA, AE or Dev | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, rel baseline recorded, Closure starts; production deployment when release hosting is Vercel |
| Closure | ISO | PM only | Platform checks (Repository layout); no open items due by this gate | Approve; Request revision; Reject (the project stops) | Merge, closure baseline recorded, project complete |
| Every gate | ISO | — | A failed check sends the card back to the agent automatically, at most twice | Decisions count only on the open, registered card; every decision is signed on the pull request and logged in the project's decision-log issue | The approved PDF is posted; the channel message says whose turn it is |

## Phases

| ID | Phase | What the person sees |
|---|---|---|
| PH-0 | No project | The channel. Nothing is set up. |
| PH-1 | Setup | The project's message in the channel and five setup steps in its thread; step 3 takes the terms of reference. |
| PH-TOR | TOR | Step 1 of 10. An agent run (tor) that writes the Terms of Reference (docs/tor.md), then its approval card. Approvers by default: PM, SA or AE. |
| PH-PLN | Project plan | Step 2 of 10. An agent run (project-planner) that writes the Project Plan (docs/project-plan.md), then its approval card. Approvers by default: PM, SA or AE. |
| PH-SRS | Requirements (SRS) | Step 3 of 10. An agent run (specification) that writes the Software Requirements Specification (docs/srs.md), then its approval card. Approvers by default: PM, SA or AE (never Dev). |
| PH-ARC | Architecture | Step 4 of 10. An agent run (architecture) that writes the Software Architecture (docs/architecture.md), then its approval card. Approvers by default: PM or SA. |
| PH-ISS | Feature-issue plan | Step 5 of 10. An agent run (planning) that writes the Feature-Issue Plan (docs/feature-issues.md), then its approval card. Approvers by default: PM or Dev. |
| PH-BLD | Build | Step 6 of 10. An agent run (implementation) that writes the Implementation Report (docs/implementation-report.md) and the code, then its approval card. Approvers by default: PM or Dev. |
| PH-TST | Testing | Step 7 of 10. An agent run (tester) that writes the Test Report (docs/test-report.md), then its approval card. Approvers by default: PM or Dev. |
| PH-UAT | User acceptance (UAT) | Step 8 of 10. An agent run (acceptance) that writes the User Acceptance Test Report (docs/uat-report.md), then its approval card. Approvers by default: any role. |
| PH-REL | Release | Step 9 of 10. An agent run (release) that writes the Release Notes (docs/release-notes.md), then its approval card. Approvers by default: PM, SA, AE or Dev. |
| PH-CLS | Closure | Step 10 of 10. An agent run (closure) that writes the Project Closure Report (docs/closure-report.md), then its approval card. Approvers by default: PM only. |
| PH-X | Setup cancelled (end) | "Setup cancelled by @X. Nothing was created." |
| PH-R | Rejected at a gate (end) | "Rejected: <step> (pull request #N). Nothing was merged." |
| PH-5 | Complete (end) | "Approved: Closure (pull request #N). Recording it as the new baseline.", then "iteration complete". Channel line: "Closure approved · every step of this project is approved." Help: "ISO workflow. Every step is approved; the project is complete. Nothing waits for anyone." |

## Lifecycle

The ten ISO steps in order, the Build ⇄ Testing loop, and the ends.

```mermaid
stateDiagram-v2
  direction LR
  state "PH-0 No project" as PH_0
  state "PH-1 Setup" as PH_1
  state "PH-TOR TOR" as PH_TOR
  state "PH-PLN Project plan" as PH_PLN
  state "PH-SRS Requirements (SRS)" as PH_SRS
  state "PH-ARC Architecture" as PH_ARC
  state "PH-ISS Feature-issue plan" as PH_ISS
  state "PH-BLD Build" as PH_BLD
  state "PH-TST Testing" as PH_TST
  state "PH-UAT User acceptance (UAT)" as PH_UAT
  state "PH-REL Release" as PH_REL
  state "PH-CLS Closure" as PH_CLS
  state "PH-X Setup cancelled" as PH_X
  state "PH-R Rejected at a gate" as PH_R
  state "PH-5 Complete" as PH_5
  PH_0 --> PH_1: TR-L0-01
  PH_1 --> PH_TOR: TR-L0-02
  PH_TOR --> PH_PLN: TR-L0-03
  PH_PLN --> PH_SRS: TR-L0-04
  PH_SRS --> PH_ARC: TR-L0-05
  PH_ARC --> PH_ISS: TR-L0-06
  PH_ISS --> PH_BLD: TR-L0-07
  PH_BLD --> PH_TST: TR-L0-08
  PH_TST --> PH_UAT: TR-L0-09
  PH_UAT --> PH_REL: TR-L0-10
  PH_REL --> PH_CLS: TR-L0-11
  PH_CLS --> PH_5: TR-L0-12
  PH_TST --> PH_BLD: TR-L0-13
  PH_1 --> PH_X: TR-L0-14
  PH_TOR --> PH_R: TR-L0-R01
  PH_SRS --> PH_R: TR-L0-R02
  PH_ARC --> PH_R: TR-L0-R03
  PH_ISS --> PH_R: TR-L0-R04
  PH_BLD --> PH_R: TR-L0-R05
  PH_TST --> PH_R: TR-L0-R06
  PH_UAT --> PH_R: TR-L0-R07
  PH_REL --> PH_R: TR-L0-R08
  PH_CLS --> PH_R: TR-L0-R09
  PH_0 --> SU_01: TR-SU-01
  PH_0 --> SU_00: TR-SU-02
  SU_02 --> PH_X: TR-SU-25
  SU_03 --> PH_X: TR-SU-28
  ST_CLS_05 --> PH_5: TR-CLS-12
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| PH-0 | No project | all | The channel. Nothing is set up. |  |
| PH-1 | Setup | all | The project's message in the channel and five setup steps in its thread; step 3 takes the terms of reference. |  |
| PH-TOR | TOR | all | Step 1 of 10. An agent run (tor) that writes the Terms of Reference (docs/tor.md), then its approval card. Approvers by default: PM, SA or AE. |  |
| PH-PLN | Project plan | all | Step 2 of 10. An agent run (project-planner) that writes the Project Plan (docs/project-plan.md), then its approval card. Approvers by default: PM, SA or AE. |  |
| PH-SRS | Requirements (SRS) | all | Step 3 of 10. An agent run (specification) that writes the Software Requirements Specification (docs/srs.md), then its approval card. Approvers by default: PM, SA or AE (never Dev). |  |
| PH-ARC | Architecture | all | Step 4 of 10. An agent run (architecture) that writes the Software Architecture (docs/architecture.md), then its approval card. Approvers by default: PM or SA. |  |
| PH-ISS | Feature-issue plan | all | Step 5 of 10. An agent run (planning) that writes the Feature-Issue Plan (docs/feature-issues.md), then its approval card. Approvers by default: PM or Dev. |  |
| PH-BLD | Build | all | Step 6 of 10. An agent run (implementation) that writes the Implementation Report (docs/implementation-report.md) and the code, then its approval card. Approvers by default: PM or Dev. |  |
| PH-TST | Testing | all | Step 7 of 10. An agent run (tester) that writes the Test Report (docs/test-report.md), then its approval card. Approvers by default: PM or Dev. |  |
| PH-UAT | User acceptance (UAT) | all | Step 8 of 10. An agent run (acceptance) that writes the User Acceptance Test Report (docs/uat-report.md), then its approval card. Approvers by default: any role. |  |
| PH-REL | Release | all | Step 9 of 10. An agent run (release) that writes the Release Notes (docs/release-notes.md), then its approval card. Approvers by default: PM, SA, AE or Dev. |  |
| PH-CLS | Closure | all | Step 10 of 10. An agent run (closure) that writes the Project Closure Report (docs/closure-report.md), then its approval card. Approvers by default: PM only. |  |
| PH-X | Setup cancelled | all | "Setup cancelled by @X. Nothing was created." |  |
| PH-R | Rejected at a gate | all | "Rejected: <step> (pull request #N). Nothing was merged." |  |
| PH-5 | Complete | all | "Approved: Closure (pull request #N). Recording it as the new baseline.", then "iteration complete". Channel line: "Closure approved · every step of this project is approved." Help: "ISO workflow. Every step is approved; the project is complete. Nothing waits for anyone." |  |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-L0-01 | PH-0 No project → PH-1 Setup | valid | A person asks for a project (a top-level mention that asks for one, or Start a project on the menu) | Member with project.create |  |  |  |
| TR-L0-02 | PH-1 Setup → PH-TOR TOR | valid | Create project on ISO succeeds: TOR starts | Setup |  |  |  |
| TR-L0-03 | PH-TOR TOR → PH-PLN Project plan | valid | TOR approved and recorded: Project plan starts | Approver of TOR |  |  |  |
| TR-L0-04 | PH-PLN Project plan → PH-SRS Requirements (SRS) | valid | Project plan approved and recorded: Requirements (SRS) starts | Approver of Project plan |  |  |  |
| TR-L0-05 | PH-SRS Requirements (SRS) → PH-ARC Architecture | valid | Requirements (SRS) approved and recorded: Architecture starts | Approver of Requirements (SRS) |  |  |  |
| TR-L0-06 | PH-ARC Architecture → PH-ISS Feature-issue plan | valid | Architecture approved and recorded: Feature-issue plan starts | Approver of Architecture |  |  |  |
| TR-L0-07 | PH-ISS Feature-issue plan → PH-BLD Build | valid | Feature-issue plan approved and recorded: Build starts | Approver of Feature-issue plan |  |  |  |
| TR-L0-08 | PH-BLD Build → PH-TST Testing | valid | Build approved and recorded: Testing starts | Approver of Build |  |  |  |
| TR-L0-09 | PH-TST Testing → PH-UAT User acceptance (UAT) | valid | Testing approved and recorded: User acceptance (UAT) starts | Approver of Testing |  |  |  |
| TR-L0-10 | PH-UAT User acceptance (UAT) → PH-REL Release | valid | User acceptance (UAT) approved and recorded: Release starts | Approver of User acceptance (UAT) |  |  |  |
| TR-L0-11 | PH-REL Release → PH-CLS Closure | valid | Release approved and recorded: Closure starts | Approver of Release |  |  |  |
| TR-L0-12 | PH-CLS Closure → PH-5 Complete | valid | Closure approved and recorded | Approver of Closure (PM only) |  |  |  |
| TR-L0-13 | PH-TST Testing → PH-BLD Build | valid | Testing approved with open code defects: a defect-fix build, then Testing again | Approver of Testing |  |  |  |
| TR-L0-14 | PH-1 Setup → PH-X Setup cancelled | valid | Cancel setup | Member with project.create |  |  |  |
| TR-L0-R01 | PH-TOR TOR → PH-R Rejected at a gate | valid | Reject on the TOR card | Approver of TOR |  |  |  |
| TR-L0-R02 | PH-SRS Requirements (SRS) → PH-R Rejected at a gate | valid | Reject on the Requirements (SRS) card | Approver of Requirements (SRS) |  |  |  |
| TR-L0-R03 | PH-ARC Architecture → PH-R Rejected at a gate | valid | Reject on the Architecture card | Approver of Architecture |  |  |  |
| TR-L0-R04 | PH-ISS Feature-issue plan → PH-R Rejected at a gate | valid | Reject on the Feature-issue plan card | Approver of Feature-issue plan |  |  |  |
| TR-L0-R05 | PH-BLD Build → PH-R Rejected at a gate | valid | Reject on the Build card | Approver of Build |  |  |  |
| TR-L0-R06 | PH-TST Testing → PH-R Rejected at a gate | valid | Reject on the Testing card | Approver of Testing |  |  |  |
| TR-L0-R07 | PH-UAT User acceptance (UAT) → PH-R Rejected at a gate | valid | Reject on the User acceptance (UAT) card | Approver of User acceptance (UAT) |  |  |  |
| TR-L0-R08 | PH-REL Release → PH-R Rejected at a gate | valid | Reject on the Release card | Approver of Release |  |  |  |
| TR-L0-R09 | PH-CLS Closure → PH-R Rejected at a gate | valid | Reject on the Closure card | Approver of Closure |  |  |  |

## Setup

```mermaid
stateDiagram-v2
  direction LR
  state "PH-0 No project" as PH_0
  state "PH-X Setup cancelled" as PH_X
  state "SU-00 Menu shown" as SU_00
  state "SU-01 Checking connections" as SU_01
  state "SU-02 Connections blocked" as SU_02
  state "SU-03 Choosing the workflow" as SU_03
  state "SU-04 Waiting for the terms of reference" as SU_04
  state "SU-05 Terms of reference received" as SU_05
  state "SU-06 Terms of reference refused" as SU_06
  state "SU-07 Team and approvals" as SU_07
  state "SU-08 One member's approvals" as SU_08
  state "SU-09 Ready to create" as SU_09
  state "SU-10 Changing the name" as SU_10
  state "SU-11 Creating the project" as SU_11
  state "SU-12 Creation failed" as SU_12
  state "SU-13 Project created" as SU_13
  PH_0 --> PH_1: TR-L0-01
  PH_1 --> PH_X: TR-L0-14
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
  SU_03 --> PH_X: TR-SU-28
  SU_13 --> ST_TOR_01: TR-TOR-01
  SU_13 --> ST_TOR_08: TR-TOR-10 ✗
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| PH-0 | No project | all | The channel. Nothing is set up. |  |
| PH-X | Setup cancelled | all | "Setup cancelled by @X. Nothing was created." |  |
| SU-00 | Menu shown | all | "What would you like to do?" with Start a project, Organization settings (admins), Cancel. | Start a project (menu_start), Cancel |
| SU-01 | Checking connections | all | Project message in the channel ("New project · started by @X · being set up"); in the thread a checking card. | None: nobody needs to act |
| SU-02 | Connections blocked | all | Step 1 card listing ✅/❌ per connection, "Needs attention", waiting for an organization admin. | Check again, Cancel setup |
| SU-03 | Choosing the workflow | all | "Setup · step 2 of 5 · Workflow": "*ISO* is selected. Press Continue." when nothing else is suggested, or "I suggest *ISO*, because your message has a file attached, which looks like terms of reference" / "…mentions terms of reference". | Choose a workflow (select), Continue, Cancel setup (#402) |
| SU-04 | Waiting for the terms of reference | all | "Setup · step 3 of 5 · Terms of reference": "Reply in this thread with the terms of reference (TOR), as a .md or .txt file or as text." | Reply in the thread, Cancel setup |
| SU-05 | Terms of reference received | all | Step 3 card: received from @X: 1 file or N messages of text. With a file and text, only the file is the TOR: "The file is saved as the terms of reference; the text beside it is not part of them." | Use this text / Use this file, Clear what I received, Cancel setup |
| SU-06 | Terms of reference refused | all | "Attach the TOR as a .md or .txt file (up to 1 MB). Other file types are not read." / "Attach one TOR file per new project." / "The TOR file is larger than 1 MB." | Clear what I received, Cancel setup |
| SU-07 | Team and approvals | all | "Setup · step 4 of 5 · Team and approvals": each person, role and the ISO steps they approve, grouped as Initiation (TOR, Project plan), Requirements, Design, Implementation (Feature-issue plan, Build), Testing, Acceptance, Release, Closure; coverage warning or ✅. | Choose a person (select), Done, Cancel setup |
| SU-08 | One member's approvals | all | Member card: the ten steps with Allow approval ticks, or 🔒 where the role cannot approve the step (Closure: "PM only"). | Tick steps, Save / Add to project, Remove from project, Back |
| SU-09 | Ready to create | all | "Setup · step 5 of 5 · Create the project": "Create project makes the repository `org/name` and saves the terms of reference in it, unchanged. That ends Setup: nobody approves it. Then the first step of the ISO workflow, *TOR*, starts at once." | Create project, Change name, Back to the team, Cancel setup |
| SU-10 | Changing the name | all | A name field (letters, digits, hyphens). | Type a name and press Enter, Back |
| SU-11 | Creating the project | all | "Step 5 · Create the project: `x`, created by @X."; channel line: being created. | None |
| SU-12 | Creation failed | all | ":warning: The project `x` was not created. <reason> … Try again". | Try again (no Cancel) |
| SU-13 | Project created | all | "✅ <title> · `id` · ISO workflow · created by @X. Repository: <repo>. The terms of reference are saved there, unchanged, as `projects/<id>/intake/tor-source.md`. Setup is complete. The first step, *TOR*, starts now." | None (the design starts) |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-SU-01 | PH-0 No project → SU-01 Checking connections | valid | Top-level mention of @karant.ai that asks for a project: it names a workflow, carries a file, says project, terms of reference or terms of reference, or asks for something to be built (#407) | Member with project.create (PM by default) | No project or setup bound to the message; the specification agent's config is approved; isNewProjectRequest; mayAct project.create; setupByRequest dedupe | Project message posted at top level; project_setups row created (status open, step connections, request_ts, workflow proposed uiux); Pointer posted under the request: "This request became a project…"; Connections checked (Slack, GitHub org, knowledge) | SU-00 Menu shown: "The setup could not be started: <msg>. Nothing was created." |
| TR-SU-02 | PH-0 No project → SU-00 Menu shown | valid | Bare mention @karant.ai at top level | Member |  | Menu card posted (only the asker may use it) |  |
| TR-SU-03 | SU-00 Menu shown → SU-01 Checking connections | valid | Start a project on the menu | The asker, with project.create | asker === clicker; mayAct project.create | Menu message becomes the project message; setup row opened; Connections checked | SU-00 Menu shown: "That did not work: …" |
| TR-SU-04 | SU-01 Checking connections → SU-03 Choosing the workflow | valid | All required connections work | System |  | Step 1 record, then the workflow card; step = workflow |  |
| TR-SU-05 | SU-01 Checking connections → SU-02 Connections blocked | failure | A required connection fails (Slack, GitHub or knowledge) | System |  | Connections card names the failure and the fix; Root line waits for an admin |  |
| TR-SU-06 | SU-02 Connections blocked → SU-01 Checking connections | valid | Check again | Member with project.create |  | Connections checked again |  |
| TR-SU-07 | SU-03 Choosing the workflow → SU-03 Choosing the workflow | valid | Choose another workflow in the select | Member with project.create |  | Card redrawn with the selection |  |
| TR-SU-08 | SU-03 Choosing the workflow → SU-05 Terms of reference received | valid | Continue with ISO selected | Member with project.create | ISO offered; setup open | Card closed: "Step 2 · Workflow: *ISO*, chosen by @X. It has 10 approval steps."; the step-3 terms-of-reference card follows |  |
| TR-SU-09 | SU-04 Waiting for the terms of reference → SU-05 Terms of reference received | valid | Reply in the thread with the terms of reference (text or one .md/.txt file) | Starter, or member with project.create |  | Terms of reference card redrawn: "Received from…" |  |
| TR-SU-10 | SU-04 Waiting for the terms of reference → SU-06 Terms of reference refused | failure | Reply with a refused file (none .md/.txt, several, over 1 MB) | Member |  | Card shows the problem, no Use button |  |
| TR-SU-11 | SU-05 Terms of reference received → SU-04 Waiting for the terms of reference | valid | Clear what I received | Member with project.create |  | tor_after = latest message ts; Card back to waiting |  |
| TR-SU-12 | SU-05 Terms of reference received → SU-07 Team and approvals | valid | Use this text / Use this file | Member with project.create |  | Terms of reference read again (file downloaded if any); step = team, project_title from the terms of reference; Step 3 record and the team card |  |
| TR-SU-13 | SU-07 Team and approvals → SU-08 One member's approvals | valid | Choose a person | Member with project.create |  | Member card with role-limited ticks |  |
| TR-SU-14 | SU-08 One member's approvals → SU-08 One member's approvals | valid | Tick or untick Allow approval | Member with project.create |  | Card redrawn (nothing stored yet) |  |
| TR-SU-15 | SU-08 One member's approvals → SU-07 Team and approvals | valid | Save / Add to project | Member with project.create | Role eligibility per step (Closure PM only) | team JSON written with the ticked stages; Team card lists the person and what they approve |  |
| TR-SU-16 | SU-08 One member's approvals → SU-07 Team and approvals | valid | Remove from project, or Back | Member with project.create | The starter cannot be removed | team JSON without the person |  |
| TR-SU-17 | SU-07 Team and approvals → SU-09 Ready to create | valid | Done | Member with project.create | setupBlocker: someone may approve TOR | Name suggested (taken names get a number); step = create; Step 4 record and the Create card |  |
| TR-SU-18 | SU-09 Ready to create → SU-10 Changing the name | valid | Change name | Member with project.create |  | Rename card |  |
| TR-SU-19 | SU-10 Changing the name → SU-09 Ready to create | valid | A valid name (Enter), or Back | Member with project.create |  | project_name stored; Create card with the name |  |
| TR-SU-20 | SU-10 Changing the name → SU-10 Changing the name | failure | An invalid name | Member |  | Rename card with the problem |  |
| TR-SU-21 | SU-09 Ready to create → SU-11 Creating the project | valid | Create project | Member with project.create | setupBlocker; the name is still free; atomic move create → creating | Setup moved to creating (once); Create card becomes the step 5 record; channel line: being created |  |
| TR-SU-22 | SU-11 Creating the project → SU-13 Project created | valid | Repository and first files made, team applied | System (the person who pressed Create) |  | Repository made; project.yaml (workflowDefinition iso), intake/tor-source.md (the TOR unchanged) and the open-items register seeded with the company defaults committed; project recorded; team and approvers applied; setup closed | SU-12 Creation failed: Try again on the failed card |
| TR-SU-23 | SU-11 Creating the project → SU-12 Creation failed | failure | Repository or files cannot be made | System |  | step = failed (status stays creating); Failed card with Try again |  |
| TR-SU-24 | SU-12 Creation failed → SU-11 Creating the project | valid | Try again | Member with project.create | Atomic move failed → creating; same name | Same creation, idempotent (existing project.yaml kept) |  |
| TR-SU-25 | SU-02 Connections blocked → PH-X Setup cancelled | valid | Cancel setup (on every setup card from step 1 to step 5) | Member with project.create | status open | status = cancelled; Card and channel line say cancelled |  |
| TR-SU-26 | SU-09 Ready to create → SU-09 Ready to create | failure | Create project when the name was taken meanwhile | Member |  | Card redrawn with a new name; nothing created |  |
| TR-SU-27 | SU-11 Creating the project → SU-13 Project created | valid | Create project pressed by someone other than the starter (allowed since #383) | Member with project.create who did not start the setup |  | The setup's team and approvers are applied to the project; Setup claimed (status done) |  |
| TR-SU-28 | SU-03 Choosing the workflow → PH-X Setup cancelled | valid | Cancel setup on the step-2 workflow card | Member with project.create |  | Setup row cancelled; card replaced by "Setup cancelled by @X. Nothing was created."; channel message says the setup was cancelled |  |

## Step: TOR

```mermaid
stateDiagram-v2
  direction LR
  state "ST-TOR-01 TOR running" as ST_TOR_01
  state "ST-TOR-02 TOR refused (no card)" as ST_TOR_02
  state "ST-TOR-03 TOR card" as ST_TOR_03
  state "ST-TOR-04 TOR revision requested" as ST_TOR_04
  state "ST-TOR-05 TOR approved, recording" as ST_TOR_05
  state "ST-TOR-06 TOR recording blocked" as ST_TOR_06
  state "ST-TOR-07 TOR rejected" as ST_TOR_07
  state "ST-TOR-08 TOR did not start" as ST_TOR_08
  state "ST-TOR-09 TOR interview" as ST_TOR_09
  SU_13 --> ST_TOR_01: TR-TOR-01
  ST_TOR_01 --> ST_TOR_02: TR-TOR-02 ✗
  ST_TOR_02 --> ST_TOR_01: TR-TOR-03
  ST_TOR_01 --> ST_TOR_03: TR-TOR-04
  ST_TOR_03 --> ST_TOR_04: TR-TOR-05
  ST_TOR_04 --> ST_TOR_03: TR-TOR-06
  ST_TOR_03 --> ST_TOR_05: TR-TOR-07
  ST_TOR_05 --> ST_TOR_06: TR-TOR-08 ✗
  ST_TOR_03 --> ST_TOR_07: TR-TOR-09
  ST_TOR_05 --> ST_PLN_01: TR-PLN-01
  SU_13 --> ST_TOR_08: TR-TOR-10 ✗
  ST_TOR_08 --> ST_TOR_01: TR-TOR-11
  ST_TOR_01 --> ST_TOR_09: TR-TOR-12
  ST_TOR_09 --> ST_TOR_01: TR-TOR-13
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-TOR-01 | TOR running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-TOR-02 | TOR refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open a TOR pull request while intake fails: …". Status: "✅ TOR: done. The reply is below." | Reply in the thread with what is missing |
| ST-TOR-03 | TOR card | all | "TOR: ready for your decision". No facts; the summary comes from the agent's reply. Link View document; draft PDF "View draft terms of reference". Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-TOR-04 | TOR revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: TOR (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-TOR-05 | TOR approved, recording | all | "✅ Approved by @X."; "Approved: TOR (pull request #N). Recording it as the new baseline. Project plan starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "TOR approved · the next step is starting." | None |
| ST-TOR-06 | TOR recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-TOR-07 | TOR rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: TOR (pull request #N). Nothing was merged." Channel line: "TOR rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-TOR-08 | TOR did not start | all | "The project was created, but its first step (TOR) did not start: <error>. Mention the app in this thread to start it." | Mention @karant.ai in the thread |
| ST-TOR-09 | TOR interview | all | Question cards for fields that are missing or draft; early on one delivery-context question listing every company default, with "Accept all defaults (Recommended)" and "Change some". Each answer is logged as a decision. | Press an option, or type the answer |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-TOR-01 | SU-13 Project created → ST-TOR-01 TOR running | valid | Project created on ISO: the TOR step starts at once | System | Input kind TOR; the TOR agent always starts | The tor agent's session starts; a run status message; binding record | ST-TOR-08 TOR did not start |
| TR-TOR-02 | ST-TOR-01 TOR running → ST-TOR-02 TOR refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-TOR-03 | ST-TOR-02 TOR refused (no card) → ST-TOR-01 TOR running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-TOR-04 | ST-TOR-01 TOR running → ST-TOR-03 TOR card | valid | The agent calls create_tor_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-TOR-05 | ST-TOR-03 TOR card → ST-TOR-04 TOR revision requested | valid | Request revision with a reason | Approver of TOR | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-TOR-06 | ST-TOR-04 TOR revision requested → ST-TOR-03 TOR card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-TOR-07 | ST-TOR-03 TOR card → ST-TOR-05 TOR approved, recording | valid | Approve | Approver of TOR (PM, SA or AE) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the tor baseline in project.yaml; Project plan starts | ST-TOR-06 TOR recording blocked |
| TR-TOR-08 | ST-TOR-05 TOR approved, recording → ST-TOR-06 TOR recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-TOR-09 | ST-TOR-03 TOR card → ST-TOR-07 TOR rejected | valid | Reject with a reason | Approver of TOR |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-TOR-10 | SU-13 Project created → ST-TOR-08 TOR did not start | failure | The TOR agent's session cannot be started | System |  |  | Mention @karant.ai in the thread |
| TR-TOR-11 | ST-TOR-08 TOR did not start → ST-TOR-01 TOR running | valid | A mention in the thread | Project member (thread.reply) |  |  |  |
| TR-TOR-12 | ST-TOR-01 TOR running → ST-TOR-09 TOR interview | valid | The agent asks a question | Agent |  |  |  |
| TR-TOR-13 | ST-TOR-09 TOR interview → ST-TOR-01 TOR running | valid | An answer (button or typed) | Project member (thread.reply) |  | Decision log entry; TOR elicitation log entry; the open-items register resolved where it applies |  |

## Step: Project plan

```mermaid
stateDiagram-v2
  direction LR
  state "ST-PLN-01 Project plan running" as ST_PLN_01
  state "ST-PLN-02 Project plan refused (no card)" as ST_PLN_02
  state "ST-PLN-03 Project plan card" as ST_PLN_03
  state "ST-PLN-04 Project plan revision requested" as ST_PLN_04
  state "ST-PLN-05 Project plan approved, recording" as ST_PLN_05
  state "ST-PLN-06 Project plan recording blocked" as ST_PLN_06
  state "ST-PLN-07 Asking for final figures" as ST_PLN_07
  state "ST-PLN-08 Plan draft rejected" as ST_PLN_08
  ST_TOR_05 --> ST_PLN_01: TR-PLN-01
  ST_PLN_01 --> ST_PLN_02: TR-PLN-02 ✗
  ST_PLN_02 --> ST_PLN_01: TR-PLN-03
  ST_PLN_01 --> ST_PLN_03: TR-PLN-04
  ST_PLN_03 --> ST_PLN_04: TR-PLN-05
  ST_PLN_04 --> ST_PLN_03: TR-PLN-06
  ST_PLN_03 --> ST_PLN_05: TR-PLN-07
  ST_PLN_05 --> ST_PLN_06: TR-PLN-08 ✗
  ST_PLN_05 --> ST_SRS_01: TR-SRS-01
  ST_PLN_01 --> ST_PLN_07: TR-PLN-10
  ST_PLN_07 --> ST_PLN_01: TR-PLN-11
  ST_PLN_03 --> ST_PLN_08: TR-PLN-09
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-PLN-01 | Project plan running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-PLN-02 | Project plan refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open a project plan pull request while validation fails: …". Status: "✅ Project plan: done. The reply is below." | Reply in the thread with what is missing |
| ST-PLN-03 | Project plan card | all | "Project plan: ready for your decision". Facts: Validation, Cycles, IS coverage x/y, Section 5 total person-days. Buttons: Approve, Request revision, Reject draft (no Reject). Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject draft |
| ST-PLN-04 | Project plan revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Project plan (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-PLN-05 | Project plan approved, recording | all | "✅ Approved by @X."; "Approved: Project plan (pull request #N). Recording it as the new baseline. Requirements (SRS) starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Project plan approved · the next step is starting." | None |
| ST-PLN-06 | Project plan recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-PLN-07 | Asking for final figures | all | The planner asks for the final person-day figures; suggestions are labelled. A final figure only counts when the platform's pinned approver answers it; anyone else's answer is input. | Answer the question |
| ST-PLN-08 | Plan draft rejected | all | The decision comment is written and the pull request closed. Nothing is posted in Slack (suspected gap). | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-PLN-01 | ST-TOR-05 TOR approved, recording → ST-PLN-01 Project plan running | valid | Gate chain after the TOR baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The project-planner agent's session starts; a run status message; binding record | ST-TOR-06 TOR recording blocked |
| TR-PLN-02 | ST-PLN-01 Project plan running → ST-PLN-02 Project plan refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-PLN-03 | ST-PLN-02 Project plan refused (no card) → ST-PLN-01 Project plan running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-PLN-04 | ST-PLN-01 Project plan running → ST-PLN-03 Project plan card | valid | The agent calls create_project_plan_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-PLN-05 | ST-PLN-03 Project plan card → ST-PLN-04 Project plan revision requested | valid | Request revision with a reason | Approver of Project plan | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-PLN-06 | ST-PLN-04 Project plan revision requested → ST-PLN-03 Project plan card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-PLN-07 | ST-PLN-03 Project plan card → ST-PLN-05 Project plan approved, recording | valid | Approve | Approver of Project plan (PM, SA or AE) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the pln baseline in project.yaml; Requirements (SRS) starts | ST-PLN-06 Project plan recording blocked |
| TR-PLN-08 | ST-PLN-05 Project plan approved, recording → ST-PLN-06 Project plan recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-PLN-10 | ST-PLN-01 Project plan running → ST-PLN-07 Asking for final figures | valid | The planner asks for final figures | Agent |  |  |  |
| TR-PLN-11 | ST-PLN-07 Asking for final figures → ST-PLN-01 Project plan running | valid | The pinned approver answers | Platform's pinned approver |  |  |  |
| TR-PLN-09 | ST-PLN-03 Project plan card → ST-PLN-08 Plan draft rejected | valid | Reject draft with a reason | Approver of Project plan |  | Decision comment; pull request closed; the planner is expected to make a fresh attempt (not triggered: suspected gap) |  |

## Step: Requirements (SRS)

```mermaid
stateDiagram-v2
  direction LR
  state "ST-SRS-01 Requirements (SRS) running" as ST_SRS_01
  state "ST-SRS-02 Requirements (SRS) refused (no card)" as ST_SRS_02
  state "ST-SRS-03 Requirements (SRS) card" as ST_SRS_03
  state "ST-SRS-04 Requirements (SRS) revision requested" as ST_SRS_04
  state "ST-SRS-05 Requirements (SRS) approved, recording" as ST_SRS_05
  state "ST-SRS-06 Requirements (SRS) recording blocked" as ST_SRS_06
  state "ST-SRS-07 Requirements (SRS) rejected" as ST_SRS_07
  ST_PLN_05 --> ST_SRS_01: TR-SRS-01
  ST_SRS_01 --> ST_SRS_02: TR-SRS-02 ✗
  ST_SRS_02 --> ST_SRS_01: TR-SRS-03
  ST_SRS_01 --> ST_SRS_03: TR-SRS-04
  ST_SRS_03 --> ST_SRS_04: TR-SRS-05
  ST_SRS_04 --> ST_SRS_03: TR-SRS-06
  ST_SRS_03 --> ST_SRS_05: TR-SRS-07
  ST_SRS_05 --> ST_SRS_06: TR-SRS-08 ✗
  ST_SRS_03 --> ST_SRS_07: TR-SRS-09
  ST_SRS_05 --> ST_ARC_01: TR-ARC-01
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-SRS-01 | Requirements (SRS) running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-SRS-02 | Requirements (SRS) refused (no card) | all | The agent's reply says why no pull request was opened: "The unit fails without opening a pull request; the agent says why". Status: "✅ Requirements (SRS): done. The reply is below." | Reply in the thread with what is missing |
| ST-SRS-03 | Requirements (SRS) card | all | "Requirements (SRS): ready for your decision". Facts: Sections n/16, Validation, acceptance criteria the workflow cannot check itself, IS coverage, "Independent verification after N round(s): a/b criteria at 8 or more", Below 8, "Approve passes the gate; Request revision runs up to three more rounds." Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-SRS-04 | Requirements (SRS) revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Requirements (SRS) (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-SRS-05 | Requirements (SRS) approved, recording | all | "✅ Approved by @X."; "Approved: Requirements (SRS) (pull request #N). Recording it as the new baseline. Architecture starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Requirements (SRS) approved · the next step is starting." | None |
| ST-SRS-06 | Requirements (SRS) recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-SRS-07 | Requirements (SRS) rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Requirements (SRS) (pull request #N). Nothing was merged." Channel line: "Requirements (SRS) rejected." / "nobody; the project stops here unless it is started again." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-SRS-01 | ST-PLN-05 Project plan approved, recording → ST-SRS-01 Requirements (SRS) running | valid | Gate chain after the Project plan baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The specification agent's session starts; a run status message; binding record | ST-PLN-06 Project plan recording blocked |
| TR-SRS-02 | ST-SRS-01 Requirements (SRS) running → ST-SRS-02 Requirements (SRS) refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-SRS-03 | ST-SRS-02 Requirements (SRS) refused (no card) → ST-SRS-01 Requirements (SRS) running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-SRS-04 | ST-SRS-01 Requirements (SRS) running → ST-SRS-03 Requirements (SRS) card | valid | The agent calls run_srs_unit and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-SRS-05 | ST-SRS-03 Requirements (SRS) card → ST-SRS-04 Requirements (SRS) revision requested | valid | Request revision with a reason | Approver of Requirements (SRS) | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-SRS-06 | ST-SRS-04 Requirements (SRS) revision requested → ST-SRS-03 Requirements (SRS) card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-SRS-07 | ST-SRS-03 Requirements (SRS) card → ST-SRS-05 Requirements (SRS) approved, recording | valid | Approve | Approver of Requirements (SRS) (PM, SA or AE (never Dev)) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the srs baseline in project.yaml; Architecture starts | ST-SRS-06 Requirements (SRS) recording blocked |
| TR-SRS-08 | ST-SRS-05 Requirements (SRS) approved, recording → ST-SRS-06 Requirements (SRS) recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-SRS-09 | ST-SRS-03 Requirements (SRS) card → ST-SRS-07 Requirements (SRS) rejected | valid | Reject with a reason | Approver of Requirements (SRS) |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |

## Step: Architecture

```mermaid
stateDiagram-v2
  direction LR
  state "ST-ARC-01 Architecture running" as ST_ARC_01
  state "ST-ARC-02 Architecture refused (no card)" as ST_ARC_02
  state "ST-ARC-03 Architecture card" as ST_ARC_03
  state "ST-ARC-04 Architecture revision requested" as ST_ARC_04
  state "ST-ARC-05 Architecture approved, recording" as ST_ARC_05
  state "ST-ARC-06 Architecture recording blocked" as ST_ARC_06
  state "ST-ARC-07 Architecture rejected" as ST_ARC_07
  ST_SRS_05 --> ST_ARC_01: TR-ARC-01
  ST_ARC_01 --> ST_ARC_02: TR-ARC-02 ✗
  ST_ARC_02 --> ST_ARC_01: TR-ARC-03
  ST_ARC_01 --> ST_ARC_03: TR-ARC-04
  ST_ARC_03 --> ST_ARC_04: TR-ARC-05
  ST_ARC_04 --> ST_ARC_03: TR-ARC-06
  ST_ARC_03 --> ST_ARC_05: TR-ARC-07
  ST_ARC_05 --> ST_ARC_06: TR-ARC-08 ✗
  ST_ARC_03 --> ST_ARC_07: TR-ARC-09
  ST_ARC_05 --> ST_ISS_01: TR-ISS-01
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-ARC-01 | Architecture running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-ARC-02 | Architecture refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the architecture pull request: …". Status: "✅ Architecture: done. The reply is below." | Reply in the thread with what is missing |
| ST-ARC-03 | Architecture card | all | "Architecture: ready for your decision". Facts: Validation, Components, Requirements cited by a component x/y, Design decisions compared, proof evidence pending or linked, independent verification lines. Nine open items are due here (runtime, storage, sign-in, UAT and release hosting, UAT sign-in, account provisioning, framework, design system). Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-ARC-04 | Architecture revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Architecture (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-ARC-05 | Architecture approved, recording | all | "✅ Approved by @X."; "Approved: Architecture (pull request #N). Recording it as the new baseline. Feature-issue plan starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Architecture approved · the next step is starting." | None |
| ST-ARC-06 | Architecture recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-ARC-07 | Architecture rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Architecture (pull request #N). Nothing was merged." Channel line: "Architecture rejected." / "nobody; the project stops here unless it is started again." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-ARC-01 | ST-SRS-05 Requirements (SRS) approved, recording → ST-ARC-01 Architecture running | valid | Gate chain after the Requirements (SRS) baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The architecture agent's session starts; a run status message; binding record | ST-SRS-06 Requirements (SRS) recording blocked |
| TR-ARC-02 | ST-ARC-01 Architecture running → ST-ARC-02 Architecture refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-ARC-03 | ST-ARC-02 Architecture refused (no card) → ST-ARC-01 Architecture running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-ARC-04 | ST-ARC-01 Architecture running → ST-ARC-03 Architecture card | valid | The agent calls run_architecture_unit and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-ARC-05 | ST-ARC-03 Architecture card → ST-ARC-04 Architecture revision requested | valid | Request revision with a reason | Approver of Architecture | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-ARC-06 | ST-ARC-04 Architecture revision requested → ST-ARC-03 Architecture card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-ARC-07 | ST-ARC-03 Architecture card → ST-ARC-05 Architecture approved, recording | valid | Approve | Approver of Architecture (PM or SA) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the arc baseline in project.yaml; Feature-issue plan starts | ST-ARC-06 Architecture recording blocked |
| TR-ARC-08 | ST-ARC-05 Architecture approved, recording → ST-ARC-06 Architecture recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-ARC-09 | ST-ARC-03 Architecture card → ST-ARC-07 Architecture rejected | valid | Reject with a reason | Approver of Architecture |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |

## Step: Feature-issue plan

```mermaid
stateDiagram-v2
  direction LR
  state "ST-ISS-01 Feature-issue plan running" as ST_ISS_01
  state "ST-ISS-02 Feature-issue plan refused (no card)" as ST_ISS_02
  state "ST-ISS-03 Feature-issue plan card" as ST_ISS_03
  state "ST-ISS-04 Feature-issue plan revision requested" as ST_ISS_04
  state "ST-ISS-05 Feature-issue plan approved, recording" as ST_ISS_05
  state "ST-ISS-06 Feature-issue plan recording blocked" as ST_ISS_06
  state "ST-ISS-07 Feature-issue plan rejected" as ST_ISS_07
  state "ST-ISS-08 Build set-up after approval" as ST_ISS_08
  ST_ARC_05 --> ST_ISS_01: TR-ISS-01
  ST_ISS_01 --> ST_ISS_02: TR-ISS-02 ✗
  ST_ISS_02 --> ST_ISS_01: TR-ISS-03
  ST_ISS_01 --> ST_ISS_03: TR-ISS-04
  ST_ISS_03 --> ST_ISS_04: TR-ISS-05
  ST_ISS_04 --> ST_ISS_03: TR-ISS-06
  ST_ISS_03 --> ST_ISS_05: TR-ISS-07
  ST_ISS_05 --> ST_ISS_06: TR-ISS-08 ✗
  ST_ISS_03 --> ST_ISS_07: TR-ISS-09
  ST_ISS_08 --> ST_BLD_01: TR-BLD-01
  ST_ISS_05 --> ST_ISS_08: TR-ISS-10
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-ISS-01 | Feature-issue plan running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-ISS-02 | Feature-issue plan refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open a feature-issue plan pull request while validation fails: …". Status: "✅ Feature-issue plan: done. The reply is below." | Reply in the thread with what is missing |
| ST-ISS-03 | Feature-issue plan card | all | "Feature-issue plan: ready for your decision". Facts: Validation, Feature issues n, Components with an issue x/y, Build order ISS-001 → … Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-ISS-04 | Feature-issue plan revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Feature-issue plan (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-ISS-05 | Feature-issue plan approved, recording | all | "✅ Approved by @X."; "Approved: Feature-issue plan (pull request #N). Recording it as the new baseline. Build starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Feature-issue plan approved · the next step is starting." | None |
| ST-ISS-06 | Feature-issue plan recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-ISS-07 | Feature-issue plan rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Feature-issue plan (pull request #N). Nothing was merged." Channel line: "Feature-issue plan rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-ISS-08 | Build set-up after approval | all | After Approve: one GitHub issue per feature issue ("The build's GitHub issues were not created: …" on failure); a hosting line "Hosting for `id`: UAT: <choice>…; release: …"; a storage line; when storage is Neon and UAT is on Vercel, "A Neon database was created in <region>, with a production branch for production and a preview branch for the previews." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-ISS-01 | ST-ARC-05 Architecture approved, recording → ST-ISS-01 Feature-issue plan running | valid | Gate chain after the Architecture baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The planning agent's session starts; a run status message; binding record | ST-ARC-06 Architecture recording blocked |
| TR-ISS-02 | ST-ISS-01 Feature-issue plan running → ST-ISS-02 Feature-issue plan refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-ISS-03 | ST-ISS-02 Feature-issue plan refused (no card) → ST-ISS-01 Feature-issue plan running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-ISS-04 | ST-ISS-01 Feature-issue plan running → ST-ISS-03 Feature-issue plan card | valid | The agent calls create_issue_plan_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-ISS-05 | ST-ISS-03 Feature-issue plan card → ST-ISS-04 Feature-issue plan revision requested | valid | Request revision with a reason | Approver of Feature-issue plan | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-ISS-06 | ST-ISS-04 Feature-issue plan revision requested → ST-ISS-03 Feature-issue plan card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-ISS-07 | ST-ISS-03 Feature-issue plan card → ST-ISS-05 Feature-issue plan approved, recording | valid | Approve | Approver of Feature-issue plan (PM or Dev) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the iss baseline in project.yaml; Build starts | ST-ISS-06 Feature-issue plan recording blocked |
| TR-ISS-08 | ST-ISS-05 Feature-issue plan approved, recording → ST-ISS-06 Feature-issue plan recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-ISS-09 | ST-ISS-03 Feature-issue plan card → ST-ISS-07 Feature-issue plan rejected | valid | Reject with a reason | Approver of Feature-issue plan |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-ISS-10 | ST-ISS-05 Feature-issue plan approved, recording → ST-ISS-08 Build set-up after approval | valid | Gate chain after the plan is recorded | System |  | GitHub issues ISS-nnn; Vercel project iso-<id> when UAT hosting is Vercel; Neon project with production and preview branches; DATABASE_URL set on Vercel | A failed database is created later by the phase watch or at the next approval (3 attempts) |

## Step: Build

```mermaid
stateDiagram-v2
  direction LR
  state "ST-BLD-01 Build running" as ST_BLD_01
  state "ST-BLD-02 Build refused (no card)" as ST_BLD_02
  state "ST-BLD-03 Build card" as ST_BLD_03
  state "ST-BLD-04 Build revision requested" as ST_BLD_04
  state "ST-BLD-05 Build approved, recording" as ST_BLD_05
  state "ST-BLD-06 Build recording blocked" as ST_BLD_06
  state "ST-BLD-07 Build rejected" as ST_BLD_07
  state "ST-BLD-08 Fallback review" as ST_BLD_08
  state "ST-BLD-09 Defect-fix build" as ST_BLD_09
  ST_ISS_08 --> ST_BLD_01: TR-BLD-01
  ST_BLD_01 --> ST_BLD_02: TR-BLD-02 ✗
  ST_BLD_02 --> ST_BLD_01: TR-BLD-03
  ST_BLD_01 --> ST_BLD_03: TR-BLD-04
  ST_BLD_03 --> ST_BLD_04: TR-BLD-05
  ST_BLD_04 --> ST_BLD_03: TR-BLD-06
  ST_BLD_03 --> ST_BLD_05: TR-BLD-07
  ST_BLD_05 --> ST_BLD_06: TR-BLD-08 ✗
  ST_BLD_03 --> ST_BLD_07: TR-BLD-09
  ST_BLD_05 --> ST_TST_01: TR-TST-01
  ST_BLD_03 --> ST_BLD_08: TR-BLD-10
  ST_BLD_09 --> ST_BLD_03: TR-BLD-11
  ST_TST_09 --> ST_BLD_09: TR-TST-13
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-BLD-01 | Build running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-BLD-02 | Build refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the build pull request while tests fail / before every issue is built: …". Status: "✅ Build: done. The reply is below." | Reply in the thread with what is missing |
| ST-BLD-03 | Build card | all | "Build: ready for your decision". Facts: Feature issues built n/m, Build order, Tests: pass (<cmd>), Packages added or changed, "Independent review: a met, b partly met, c not met…" (or "not available … Check the pull request yourself"). Preview link. Mandatory checks: Project build and tests, Browser verification, plus Proof checks and Vercel preview when present. Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-BLD-04 | Build revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Build (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-BLD-05 | Build approved, recording | all | "✅ Approved by @X."; "Approved: Build (pull request #N). Recording it as the new baseline. Testing starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Build approved · the next step is starting." | None |
| ST-BLD-06 | Build recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-BLD-07 | Build rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Build (pull request #N). Nothing was merged." Channel line: "Build rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-BLD-08 | Fallback review | all | When the card has no review line: "The Reviewer Agent is reviewing build #N…", then "Review of build #N: … The full review is on the pull request." (or "…could not review build #N. The gate card is unchanged.") | Wait, or decide on the card |
| ST-BLD-09 | Defect-fix build | all | Started by a Testing approval with open code defects: "Testing found N open defect(s)… A new build run starts…". The build fixes them; Testing runs again after its approval. | As ST-BLD-01 |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-BLD-01 | ST-ISS-08 Build set-up after approval → ST-BLD-01 Build running | valid | Gate chain after the Feature-issue plan baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The implementation agent's session starts; a run status message; binding record | ST-ISS-06 Feature-issue plan recording blocked |
| TR-BLD-02 | ST-BLD-01 Build running → ST-BLD-02 Build refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-BLD-03 | ST-BLD-02 Build refused (no card) → ST-BLD-01 Build running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-BLD-04 | ST-BLD-01 Build running → ST-BLD-03 Build card | valid | The agent calls open_reviewed_build and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-BLD-05 | ST-BLD-03 Build card → ST-BLD-04 Build revision requested | valid | Request revision with a reason | Approver of Build | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-BLD-06 | ST-BLD-04 Build revision requested → ST-BLD-03 Build card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-BLD-07 | ST-BLD-03 Build card → ST-BLD-05 Build approved, recording | valid | Approve | Approver of Build (PM or Dev) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the bld baseline in project.yaml; Testing starts | ST-BLD-06 Build recording blocked |
| TR-BLD-08 | ST-BLD-05 Build approved, recording → ST-BLD-06 Build recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-BLD-09 | ST-BLD-03 Build card → ST-BLD-07 Build rejected | valid | Reject with a reason | Approver of Build |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-BLD-10 | ST-BLD-03 Build card → ST-BLD-08 Fallback review | valid | The card was posted without an independent review | Reviewer agent |  |  |  |
| TR-BLD-11 | ST-BLD-09 Defect-fix build → ST-BLD-03 Build card | valid | The defect-fix build opens its pull request | Agent |  |  |  |

## Step: Testing

```mermaid
stateDiagram-v2
  direction LR
  state "ST-TST-01 Testing running" as ST_TST_01
  state "ST-TST-02 Testing refused (no card)" as ST_TST_02
  state "ST-TST-03 Testing card" as ST_TST_03
  state "ST-TST-04 Testing revision requested" as ST_TST_04
  state "ST-TST-05 Testing approved, recording" as ST_TST_05
  state "ST-TST-06 Testing recording blocked" as ST_TST_06
  state "ST-TST-07 Testing rejected" as ST_TST_07
  state "ST-TST-08 Waiting for browser verification" as ST_TST_08
  state "ST-TST-09 Approved with code defects" as ST_TST_09
  ST_BLD_05 --> ST_TST_01: TR-TST-01
  ST_TST_01 --> ST_TST_02: TR-TST-02 ✗
  ST_TST_02 --> ST_TST_01: TR-TST-03
  ST_TST_01 --> ST_TST_03: TR-TST-04
  ST_TST_03 --> ST_TST_04: TR-TST-05
  ST_TST_04 --> ST_TST_03: TR-TST-06
  ST_TST_03 --> ST_TST_05: TR-TST-07
  ST_TST_05 --> ST_TST_06: TR-TST-08 ✗
  ST_TST_03 --> ST_TST_07: TR-TST-09
  ST_TST_05 --> ST_UAT_01: TR-UAT-01
  ST_TST_01 --> ST_TST_08: TR-TST-10
  ST_TST_08 --> ST_TST_03: TR-TST-11
  ST_TST_03 --> ST_TST_09: TR-TST-12
  ST_TST_09 --> ST_BLD_09: TR-TST-13
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-TST-01 | Testing running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-TST-02 | Testing refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the test pull request: … (an uncovered requirement, a system test that did not run or failed, failing tests)". Status: "✅ Testing: done. The reply is below." | Reply in the thread with what is missing |
| ST-TST-03 | Testing card | all | "Testing: ready for your decision". Facts: Validation, Test cases, Requirements covered x/y, Project tests, System tests, Open defects by severity, "Verification on GitHub: <status>, x of y scenario runs passed", videos. Link View results. Preview link. Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-TST-04 | Testing revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Testing (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-TST-05 | Testing approved, recording | all | "✅ Approved by @X."; "Approved: Testing (pull request #N). Recording it as the new baseline. User acceptance (UAT) starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Testing approved · the next step is starting." | None |
| ST-TST-06 | Testing recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-TST-07 | Testing rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Testing (pull request #N). Nothing was merged." Channel line: "Testing rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-TST-08 | Waiting for browser verification | all | Status: "waiting for browser verification, minute N of up to 30". | None |
| ST-TST-09 | Approved with code defects | all | "Approved: Testing… The report has open defects that need a code fix (D-…), so a build run fixes them next; testing runs again after that build is approved." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-TST-01 | ST-BLD-05 Build approved, recording → ST-TST-01 Testing running | valid | Gate chain after the Build baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The tester agent's session starts; a run status message; binding record | ST-BLD-06 Build recording blocked |
| TR-TST-02 | ST-TST-01 Testing running → ST-TST-02 Testing refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-TST-03 | ST-TST-02 Testing refused (no card) → ST-TST-01 Testing running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-TST-04 | ST-TST-01 Testing running → ST-TST-03 Testing card | valid | The agent calls open_verified_test_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-TST-05 | ST-TST-03 Testing card → ST-TST-04 Testing revision requested | valid | Request revision with a reason | Approver of Testing | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-TST-06 | ST-TST-04 Testing revision requested → ST-TST-03 Testing card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-TST-07 | ST-TST-03 Testing card → ST-TST-05 Testing approved, recording | valid | Approve | Approver of Testing (PM or Dev) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the tst baseline in project.yaml; User acceptance (UAT) starts | ST-TST-06 Testing recording blocked |
| TR-TST-08 | ST-TST-05 Testing approved, recording → ST-TST-06 Testing recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-TST-09 | ST-TST-03 Testing card → ST-TST-07 Testing rejected | valid | Reject with a reason | Approver of Testing |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-TST-10 | ST-TST-01 Testing running → ST-TST-08 Waiting for browser verification | valid | The tests are written and run; the pull request waits for browser verification | Agent |  |  |  |
| TR-TST-11 | ST-TST-08 Waiting for browser verification → ST-TST-03 Testing card | valid | Verification finishes or 30 minutes pass | Agent |  | The card shows the verification result, or that it was still running |  |
| TR-TST-12 | ST-TST-03 Testing card → ST-TST-09 Approved with code defects | valid | Approve while the report has open major or critical defects | Approver of Testing |  | Recording pull request marks Build and Testing as needs-review |  |
| TR-TST-13 | ST-TST-09 Approved with code defects → ST-BLD-09 Defect-fix build | valid | Gate chain starts a defect-fix build | System |  |  |  |

## Step: User acceptance (UAT)

```mermaid
stateDiagram-v2
  direction LR
  state "ST-UAT-01 User acceptance (UAT) running" as ST_UAT_01
  state "ST-UAT-02 User acceptance (UAT) refused (no card)" as ST_UAT_02
  state "ST-UAT-03 User acceptance (UAT) card" as ST_UAT_03
  state "ST-UAT-04 User acceptance (UAT) revision requested" as ST_UAT_04
  state "ST-UAT-05 User acceptance (UAT) approved, recording" as ST_UAT_05
  state "ST-UAT-06 User acceptance (UAT) recording blocked" as ST_UAT_06
  state "ST-UAT-07 User acceptance (UAT) rejected" as ST_UAT_07
  state "ST-UAT-08 Asking for the walkthrough link and sign-in" as ST_UAT_08
  ST_TST_05 --> ST_UAT_01: TR-UAT-01
  ST_UAT_01 --> ST_UAT_02: TR-UAT-02 ✗
  ST_UAT_02 --> ST_UAT_01: TR-UAT-03
  ST_UAT_01 --> ST_UAT_03: TR-UAT-04
  ST_UAT_03 --> ST_UAT_04: TR-UAT-05
  ST_UAT_04 --> ST_UAT_03: TR-UAT-06
  ST_UAT_03 --> ST_UAT_05: TR-UAT-07
  ST_UAT_05 --> ST_UAT_06: TR-UAT-08 ✗
  ST_UAT_03 --> ST_UAT_07: TR-UAT-09
  ST_UAT_05 --> ST_REL_01: TR-REL-01
  ST_UAT_01 --> ST_UAT_08: TR-UAT-10
  ST_UAT_08 --> ST_UAT_01: TR-UAT-11
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-UAT-01 | User acceptance (UAT) running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-UAT-02 | User acceptance (UAT) refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the UAT pull request: … (for example an open Critical defect)". Status: "✅ User acceptance (UAT): done. The reply is below." | Reply in the thread with what is missing |
| ST-UAT-03 | User acceptance (UAT) card | all | "User acceptance (UAT): ready for your decision". "You are approving the User Acceptance Test Report…" Facts: TOR in-scope items met x/y, SRS acceptance criteria met x/y, not fully met (now, by a decision, until a later gate), client feedback entries. Link View results. Preview link. Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-UAT-04 | User acceptance (UAT) revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: User acceptance (UAT) (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-UAT-05 | User acceptance (UAT) approved, recording | all | "✅ Approved by @X."; "Approved: User acceptance (UAT) (pull request #N). Recording it as the new baseline. Release starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "User acceptance (UAT) approved · the next step is starting." | None |
| ST-UAT-06 | User acceptance (UAT) recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-UAT-07 | User acceptance (UAT) rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: User acceptance (UAT) (pull request #N). Nothing was merged." Channel line: "User acceptance (UAT) rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-UAT-08 | Asking for the walkthrough link and sign-in | all | The acceptance agent asks for the preview walkthrough link and how to sign in there (the method and where the team keeps the account) when the open item for them is due. It never asks for a password, token or other secret, and never records one (#424). | Answer the question |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-UAT-01 | ST-TST-05 Testing approved, recording → ST-UAT-01 User acceptance (UAT) running | valid | Gate chain after the Testing baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The acceptance agent's session starts; a run status message; binding record | ST-TST-06 Testing recording blocked |
| TR-UAT-02 | ST-UAT-01 User acceptance (UAT) running → ST-UAT-02 User acceptance (UAT) refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-UAT-03 | ST-UAT-02 User acceptance (UAT) refused (no card) → ST-UAT-01 User acceptance (UAT) running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-UAT-04 | ST-UAT-01 User acceptance (UAT) running → ST-UAT-03 User acceptance (UAT) card | valid | The agent calls create_uat_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-UAT-05 | ST-UAT-03 User acceptance (UAT) card → ST-UAT-04 User acceptance (UAT) revision requested | valid | Request revision with a reason | Approver of User acceptance (UAT) | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-UAT-06 | ST-UAT-04 User acceptance (UAT) revision requested → ST-UAT-03 User acceptance (UAT) card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-UAT-07 | ST-UAT-03 User acceptance (UAT) card → ST-UAT-05 User acceptance (UAT) approved, recording | valid | Approve | Approver of User acceptance (UAT) (any role) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the uat baseline in project.yaml; Release starts | ST-UAT-06 User acceptance (UAT) recording blocked |
| TR-UAT-08 | ST-UAT-05 User acceptance (UAT) approved, recording → ST-UAT-06 User acceptance (UAT) recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-UAT-09 | ST-UAT-03 User acceptance (UAT) card → ST-UAT-07 User acceptance (UAT) rejected | valid | Reject with a reason | Approver of User acceptance (UAT) |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-UAT-10 | ST-UAT-01 User acceptance (UAT) running → ST-UAT-08 Asking for the walkthrough link and sign-in | valid | The agent asks for the walkthrough link and sign-in | Agent |  |  |  |
| TR-UAT-11 | ST-UAT-08 Asking for the walkthrough link and sign-in → ST-UAT-01 User acceptance (UAT) running | valid | An answer | Project member (thread.reply) |  |  |  |

## Step: Release

```mermaid
stateDiagram-v2
  direction LR
  state "ST-REL-01 Release running" as ST_REL_01
  state "ST-REL-02 Release refused (no card)" as ST_REL_02
  state "ST-REL-03 Release card" as ST_REL_03
  state "ST-REL-04 Release revision requested" as ST_REL_04
  state "ST-REL-05 Release approved, recording" as ST_REL_05
  state "ST-REL-06 Release recording blocked" as ST_REL_06
  state "ST-REL-07 Release rejected" as ST_REL_07
  state "ST-REL-08 Production deployment" as ST_REL_08
  ST_UAT_05 --> ST_REL_01: TR-REL-01
  ST_REL_01 --> ST_REL_02: TR-REL-02 ✗
  ST_REL_02 --> ST_REL_01: TR-REL-03
  ST_REL_01 --> ST_REL_03: TR-REL-04
  ST_REL_03 --> ST_REL_04: TR-REL-05
  ST_REL_04 --> ST_REL_03: TR-REL-06
  ST_REL_03 --> ST_REL_05: TR-REL-07
  ST_REL_05 --> ST_REL_06: TR-REL-08 ✗
  ST_REL_03 --> ST_REL_07: TR-REL-09
  ST_REL_05 --> ST_CLS_01: TR-CLS-01
  ST_REL_05 --> ST_REL_08: TR-REL-10
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-REL-01 | Release running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-REL-02 | Release refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the delivery pull request: … (a baseline not approved or not matching, missing notes, unnamed limitations, an open Critical defect, failing tests)". Status: "✅ Release: done. The reply is below." | Reply in the thread with what is missing |
| ST-REL-03 | Release card | all | "Release: ready for your decision". Facts: "Delivery: source and docs only. Deployment: not executed", Approved baselines verified x/y, Files in the package, Known limitations. Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-REL-04 | Release revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Release (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-REL-05 | Release approved, recording | all | "✅ Approved by @X."; "Approved: Release (pull request #N). Recording it as the new baseline. Closure starts next." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Release approved · the next step is starting." | None |
| ST-REL-06 | Release recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-REL-07 | Release rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Release (pull request #N). Nothing was merged." Channel line: "Release rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-REL-08 | Production deployment | all | After Approve, one of: "Production deployment started for <id>: https://iso-<id>.vercel.app goes live when the build finishes." / "Release hosting is Vercel, but <id> has no Vercel project, so nothing was deployed." / "Vercel is not connected to karant.ai (no token)…" / "The Vercel step after this approval did not finish: <error>. Nothing else is affected." | None |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-REL-01 | ST-UAT-05 User acceptance (UAT) approved, recording → ST-REL-01 Release running | valid | Gate chain after the User acceptance (UAT) baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The release agent's session starts; a run status message; binding record | ST-UAT-06 User acceptance (UAT) recording blocked |
| TR-REL-02 | ST-REL-01 Release running → ST-REL-02 Release refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-REL-03 | ST-REL-02 Release refused (no card) → ST-REL-01 Release running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-REL-04 | ST-REL-01 Release running → ST-REL-03 Release card | valid | The agent calls create_release_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-REL-05 | ST-REL-03 Release card → ST-REL-04 Release revision requested | valid | Request revision with a reason | Approver of Release | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-REL-06 | ST-REL-04 Release revision requested → ST-REL-03 Release card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-REL-07 | ST-REL-03 Release card → ST-REL-05 Release approved, recording | valid | Approve | Approver of Release (PM, SA, AE or Dev) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the rel baseline in project.yaml; Closure starts | ST-REL-06 Release recording blocked |
| TR-REL-08 | ST-REL-05 Release approved, recording → ST-REL-06 Release recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-REL-09 | ST-REL-03 Release card → ST-REL-07 Release rejected | valid | Reject with a reason | Approver of Release |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-REL-10 | ST-REL-05 Release approved, recording → ST-REL-08 Production deployment | valid | Release approved with release hosting on Vercel | System |  | ISO_RELEASED_SHA set; production deployment of the approved commit |  |

## Step: Closure

```mermaid
stateDiagram-v2
  direction LR
  state "ST-CLS-01 Closure running" as ST_CLS_01
  state "ST-CLS-02 Closure refused (no card)" as ST_CLS_02
  state "ST-CLS-03 Closure card" as ST_CLS_03
  state "ST-CLS-04 Closure revision requested" as ST_CLS_04
  state "ST-CLS-05 Closure approved, recording" as ST_CLS_05
  state "ST-CLS-06 Closure recording blocked" as ST_CLS_06
  state "ST-CLS-07 Closure rejected" as ST_CLS_07
  state "ST-CLS-08 Asking for the production link" as ST_CLS_08
  state "PH-5 Complete" as PH_5
  PH_CLS --> PH_5: TR-L0-12
  ST_REL_05 --> ST_CLS_01: TR-CLS-01
  ST_CLS_01 --> ST_CLS_02: TR-CLS-02 ✗
  ST_CLS_02 --> ST_CLS_01: TR-CLS-03
  ST_CLS_01 --> ST_CLS_03: TR-CLS-04
  ST_CLS_03 --> ST_CLS_04: TR-CLS-05
  ST_CLS_04 --> ST_CLS_03: TR-CLS-06
  ST_CLS_03 --> ST_CLS_05: TR-CLS-07
  ST_CLS_05 --> ST_CLS_06: TR-CLS-08 ✗
  ST_CLS_03 --> ST_CLS_07: TR-CLS-09
  ST_CLS_01 --> ST_CLS_08: TR-CLS-10
  ST_CLS_08 --> ST_CLS_01: TR-CLS-11
  ST_CLS_05 --> PH_5: TR-CLS-12
```

### States

| ID | State | Workflows | What the person sees in Slack | Actions offered |
|---|---|---|---|---|
| ST-CLS-01 | Closure running | all | "<Step> running · stage k of n…" with a bar and time; the shared agent-run states AR-02 to AR-08 apply (question, may have stopped, failed with Try again, workflow unknown). | Answer a question; Check now; Try again; reply in the thread |
| ST-CLS-02 | Closure refused (no card) | all | The agent's reply says why no pull request was opened: "Refusing to open the closure pull request: … (a hand-over without an owner, findings not cited)". Status: "✅ Closure: done. The reply is below." | Reply in the thread with what is missing |
| ST-CLS-03 | Closure card | all | "Closure: ready for your decision". Facts: Approved baselines verified x/y, handed-over items each with an owner, findings cited as lessons, "Approve closes the project." Open-items section: "Open items due by this gate: N. Approve is refused until they are resolved." or "none due at this gate". Approvers block; mandatory checks line. Shared card states GT-*. | Approve (after checks), Request revision, Reject |
| ST-CLS-04 | Closure revision requested | all | Closed card "Closed. Revision requested by @X: “…”" and "Revision requested: Closure (pull request #N). The agent is revising it." The revision goes to the step's agent; a new commit on the same pull request; a new card. | None |
| ST-CLS-05 | Closure approved, recording | all | "✅ Approved by @X."; "Approved: Closure (pull request #N). Recording it as the new baseline." The approved PDF: "Approved: <title>. This is the version recorded as the baseline." Channel line: "Closure approved · every step of this project is approved." | None |
| ST-CLS-06 | Closure recording blocked | all | "recording PR #N not merged: CI <state>" or "Gate could not finish the recording."; nothing starts. | None (no retry offered) |
| ST-CLS-07 | Closure rejected | all | "Closed. Rejected by @X: “…” Nothing was merged." and "Rejected: Closure (pull request #N). Nothing was merged." Channel line: "Closure rejected." / "nobody; the project stops here unless it is started again." | None |
| ST-CLS-08 | Asking for the production link | all | The closure agent asks for the production link when it is not recorded. | Answer the question |
| PH-5 | Complete | all | "Approved: Closure (pull request #N). Recording it as the new baseline.", then "iteration complete". Channel line: "Closure approved · every step of this project is approved." Help: "ISO workflow. Every step is approved; the project is complete. Nothing waits for anyone." |  |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-CLS-01 | ST-REL-05 Release approved, recording → ST-CLS-01 Closure running | valid | Gate chain after the Release baseline is recorded | System | Recording pull request merged; the next step in the ISO order is this one | The closure agent's session starts; a run status message; binding record | ST-REL-06 Release recording blocked |
| TR-CLS-02 | ST-CLS-01 Closure running → ST-CLS-02 Closure refused (no card) | failure | The step's tool refuses to open a pull request | Agent |  |  | Reply in the thread with what is missing; the agent tries again |
| TR-CLS-03 | ST-CLS-02 Closure refused (no card) → ST-CLS-01 Closure running | valid | A reply in the thread | Project member (thread.reply) |  |  |  |
| TR-CLS-04 | ST-CLS-01 Closure running → ST-CLS-03 Closure card | valid | The agent calls create_closure_pull_request and it passes | Agent |  | Step-run branch and pull request; gate brief; draft PDF posted ("For your decision: <title> (draft PDF)"); card posted and registered; channel line "<Step> · waiting for approval. Next to act: @approvers." |  |
| TR-CLS-05 | ST-CLS-03 Closure card → ST-CLS-04 Closure revision requested | valid | Request revision with a reason | Approver of Closure | Card open and registered | Signed decision comment; card closed; decision logged; revision sent to the step's agent | ST-REV-01 Revision not delivered |
| TR-CLS-06 | ST-CLS-04 Closure revision requested → ST-CLS-03 Closure card | valid | The agent revises: a new commit on the same pull request, then a new card | Agent |  |  |  |
| TR-CLS-07 | ST-CLS-03 Closure card → ST-CLS-05 Closure approved, recording | valid | Approve | Approver of Closure (PM only) | Mandatory checks passed; no open items due by this gate; card open and registered | Signed decision comment; pull request merged; recording pull request sets the cls baseline in project.yaml; no next step | ST-CLS-06 Closure recording blocked |
| TR-CLS-08 | ST-CLS-05 Closure approved, recording → ST-CLS-06 Closure recording blocked | failure | The recording pull request's check does not pass in 5 minutes | System |  |  | None offered |
| TR-CLS-09 | ST-CLS-03 Closure card → ST-CLS-07 Closure rejected | valid | Reject with a reason | Approver of Closure |  | Signed decision comment; pull request closed; nothing merged; the project stops |  |
| TR-CLS-10 | ST-CLS-01 Closure running → ST-CLS-08 Asking for the production link | valid | The agent asks for the production link | Agent |  |  |  |
| TR-CLS-11 | ST-CLS-08 Asking for the production link → ST-CLS-01 Closure running | valid | An answer | Project member (thread.reply) |  |  |  |
| TR-CLS-12 | ST-CLS-05 Closure approved, recording → PH-5 Complete | valid | Gate chain after the closure baseline is recorded | System |  | No next step; completion notice |  |

## Shared: an approval card

Every ISO step's card moves through these states.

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
  state "ST-REV-01 Revision not delivered" as ST_REV_01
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
| GT-01 | Card: checks running | all | Disabled Approve "Checks running (x of y)". | Reject, Request revision |
| GT-02 | Card: ready | all | Approve enabled. | Approve, Reject, Request revision |
| GT-03 | Card: checks failed | all | "✗ Checks failed". | Reject, Request revision |
| GT-04 | Card: writing a reason | all | Text field and Cancel. | Enter, Cancel |
| GT-05 | Card: approvals partial | all | "Approvals: n of m". | Approve, Reject, Request revision |
| GT-06 | Card: approved | all | "✅ Approved by @X." No buttons. | None |
| GT-07 | Card: revision requested | all | "Closed. Revision requested by @X: “…”." | None |
| GT-08 | Card: rejected | all | "Closed. Rejected by @X: “…”. Nothing was merged." | None |
| GT-09 | Card: replaced (stale) | all | A new card: "This card replaces an earlier one: people added commits after it…" | As GT-01/GT-02 on the new card |
| GT-10 | Card no longer open | all | A press on a decided or replaced card, or on a card with no karant.ai record, is refused privately: "This card is no longer open: it was decided, or a newer card replaced it. Nothing was recorded. Use the newest card in this thread." (#394) | Use the newest card |
| ST-REV-01 | Revision not delivered | all | "Gate recorded the revision, but could not reach the agent. karant.ai tries again in a few minutes." or "No agent session is bound to this thread. <instruction>" | None |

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

Every ISO step is an agent run that moves through these states.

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
| AR-01 | Agent starting | all | "⏳ 🔵 <Step> started for `id`." | None |
| AR-02 | Agent running | all | "<Step> running · stage k of 4: …", bar, minutes, "Reply continue…". | None needed; reply "continue" reads on |
| AR-03 | Agent asked a question | all | Question card with option buttons; status "💬 waiting for your answer below". | Press an option button, or type the answer in the thread |
| AR-04 | Agent may have stopped | all | "🟠 <Step> may have stopped. … Press Check now, or reply continue" with Check now. | Check now, or reply "continue" |
| AR-05 | Agent failed | all | "🔴 <Step> stopped with an error: <msg>. Press Try again, or reply "continue" in this thread; if it fails the same way, ask karant.ai to start this step again." with a Try again button (#408) | Try again, or reply "continue" |
| AR-06 | Agent replied, no card | all | "✅ <Step>: done. The reply is below." and the reply. | Reply in the thread with an instruction |
| AR-07 | Agent posted its card | all | "✅ <Step>: done. Your decision is needed on the card below. Waiting for @…" | The card's buttons |
| AR-08 | Agent stopped: project or workflow unknown | all | "🔴 <Step> stopped before doing any work: its session could not tell which project and workflow it is for, and karant.ai does not guess… Nothing was changed. Press Try again, or reply "continue"…" (#414) | Try again, or reply "continue" |

### Transitions

| ID | From → To | Kind | Trigger | Who | Guards | Effects | On failure |
|---|---|---|---|---|---|---|---|
| TR-AR-01 | AR-01 Agent starting → AR-02 Agent running | valid | The agent's stream shows activity | Agent |  | Status edited with stage and time |  |
| TR-AR-02 | AR-02 Agent running → AR-03 Agent asked a question | valid | The agent asks a question | Agent |  | Question card; status waiting; channel line names who must answer |  |
| TR-AR-03 | AR-03 Agent asked a question → AR-02 Agent running | valid | An option button is pressed | Project member |  | Answer logged; session continued |  |
| TR-AR-04 | AR-03 Agent asked a question → AR-02 Agent running | valid | A typed answer in the thread | Project member |  | Answer passed to the session |  |
| TR-AR-05 | AR-02 Agent running → AR-04 Agent may have stopped | failure | 10 minutes without stream activity | Phase watch |  | Status: may have stopped, with Check now |  |
| TR-AR-06 | AR-04 Agent may have stopped → AR-02 Agent running | valid | Check now, or the watch finds activity | Project member / phase watch |  | Status: running again since… |  |
| TR-AR-07 | AR-02 Agent running → AR-05 Agent failed | failure | The agent's turn fails | Agent |  | Status: stopped with an error, with Try again. If the turn posted its approval card before the error (#435), the status instead says the card is waiting and the error came after it, offers no Try again, and the channel line says waiting for approval |  |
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
| TR-HP-03 | GT-02 Card: ready → GT-02 Card: ready | valid | @karant.ai /help while a card waits | Member |  | Private help: "ISO workflow · step k of 10: <Step> · waiting for approval", what the step makes, whether the person may approve ("You are an approver of this step" or "Who can: @…"), and what happens after Approve |  |
| TR-HP-04 | AR-02 Agent running → AR-02 Agent running | valid | @karant.ai /help while an agent runs | Member |  | Private help: the step, "karant.ai is working" or "the run may have stopped", and what to do |  |
| TR-HP-05 | PH-5 Complete → PH-5 Complete | valid | @karant.ai /help after completion | Member |  | "ISO workflow. Every step is approved; the project is complete. Nothing waits for anyone." |  |
| TR-HP-06 | PH-0 No project → PH-0 No project | valid | A top-level mention that does not ask for a project | Member |  | Private top-level help, which says how to start a project; nothing starts |  |
| TR-TM-01 | AR-02 Agent running → AR-02 Agent running | valid | A typed message in a project's thread | Project member |  | While an approval card waits: held, and told privately to use the card. While a step's agent runs: passed to that agent. Logged in the decision log. |  |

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
| TR-X-04 | SU-07 Team and approvals → SU-07 Team and approvals | prohibited | Done or Create while nobody may approve TOR | Member |  | Refused privately: "Nobody is allowed to approve TOR, the first step. Allow it for someone on the team first: without it the project stops at its first approval." |  |
| TR-X-05 | SU-08 One member's approvals → SU-08 One member's approvals | prohibited | Allow Closure for a non-PM | Member |  | No tick offered (🔒 PM only); stored stages refused |  |
| TR-X-06 | GT-02 Card: ready → GT-02 Card: ready | prohibited | Approve before the checks pass | Approver |  | Only the explaining button; the server also refuses |  |
| TR-X-07 | GT-02 Card: ready → GT-02 Card: ready | prohibited | Someone who is not an approver presses a decision | Member not named for the step |  | Refused privately; nothing recorded |  |
| TR-X-08 | GT-02 Card: ready → GT-02 Card: ready | prohibited | The same decision clicked twice | Approver |  | Replay: one decision, one notice |  |
| TR-X-14 | ST-CLS-03 Closure card → ST-CLS-03 Closure card | prohibited | Approve on the Closure card by a non-PM | SA, AE or Dev |  | Refused privately |  |
| TR-X-16 | GT-06 Card: approved → GT-10 Card no longer open | prohibited | A decision pressed on a card that was decided or replaced | Anyone |  | Refused privately; nothing recorded (#394) |  |
| TR-X-17 | GT-02 Card: ready → GT-10 Card no longer open | prohibited | A decision pressed on a card with no karant.ai record (posted before 9 Dec) | Anyone |  | Refused privately; nothing recorded (#394) |  |
| TR-X-18 | GT-02 Card: ready → GT-02 Card: ready | prohibited | A typed message in the thread while an approval card waits | Anyone |  | Held; told privately: "This step is waiting for your decision on pull request #N, so this message was not passed to the agent and changed nothing. Use the buttons on its card…" (#395) |  |
| TR-X-19 | ST-TOR-03 TOR card → ST-TOR-03 TOR card | prohibited | Approve while open items are due by this gate | Approver |  | Refused: "Gate did not record the approval: open items due by the <stage> gate are not resolved: … Answer them in this thread…" |  |
| TR-X-20 | ST-PLN-07 Asking for final figures → ST-PLN-07 Asking for final figures | prohibited | A final person-day figure answered by someone other than the pinned approver | Anyone else |  | Taken as input, not as a final figure |  |

## Error-handling paths

Every failure transition, in one place.

| ID | Where | What goes wrong | What the person sees next | Recovery |
|---|---|---|---|---|
| TR-SU-05 | SU-01 Checking connections | A required connection fails (Slack, GitHub or knowledge) | SU-02 Connections blocked | Check again, Cancel setup |
| TR-SU-10 | SU-04 Waiting for the terms of reference | Reply with a refused file (none .md/.txt, several, over 1 MB) | SU-06 Terms of reference refused | Clear what I received, Cancel setup |
| TR-SU-20 | SU-10 Changing the name | An invalid name | SU-10 Changing the name | Type a name and press Enter, Back |
| TR-SU-23 | SU-11 Creating the project | Repository or files cannot be made | SU-12 Creation failed | Try again (no Cancel) |
| TR-SU-26 | SU-09 Ready to create | Create project when the name was taken meanwhile | SU-09 Ready to create | Create project, Change name, Back to the team, Cancel setup |
| TR-AR-05 | AR-02 Agent running | 10 minutes without stream activity | AR-04 Agent may have stopped | Check now, or reply "continue" |
| TR-AR-07 | AR-02 Agent running | The agent's turn fails | AR-05 Agent failed | Try again, or reply "continue" |
| TR-GT-02 | GT-01 Card: checks running | A mandatory check fails | GT-03 Card: checks failed | Reject, Request revision |
| TR-AR-12 | AR-02 Agent running | The run's session cannot tell which project and workflow it is for | AR-08 Agent stopped: project or workflow unknown | Try again, or reply "continue" |
| TR-TOR-02 | ST-TOR-01 TOR running | The step's tool refuses to open a pull request | ST-TOR-02 TOR refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-TOR-08 | ST-TOR-05 TOR approved, recording | The recording pull request's check does not pass in 5 minutes | ST-TOR-06 TOR recording blocked | None offered |
| TR-PLN-02 | ST-PLN-01 Project plan running | The step's tool refuses to open a pull request | ST-PLN-02 Project plan refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-PLN-08 | ST-PLN-05 Project plan approved, recording | The recording pull request's check does not pass in 5 minutes | ST-PLN-06 Project plan recording blocked | None offered |
| TR-SRS-02 | ST-SRS-01 Requirements (SRS) running | The step's tool refuses to open a pull request | ST-SRS-02 Requirements (SRS) refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-SRS-08 | ST-SRS-05 Requirements (SRS) approved, recording | The recording pull request's check does not pass in 5 minutes | ST-SRS-06 Requirements (SRS) recording blocked | None offered |
| TR-ARC-02 | ST-ARC-01 Architecture running | The step's tool refuses to open a pull request | ST-ARC-02 Architecture refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-ARC-08 | ST-ARC-05 Architecture approved, recording | The recording pull request's check does not pass in 5 minutes | ST-ARC-06 Architecture recording blocked | None offered |
| TR-ISS-02 | ST-ISS-01 Feature-issue plan running | The step's tool refuses to open a pull request | ST-ISS-02 Feature-issue plan refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-ISS-08 | ST-ISS-05 Feature-issue plan approved, recording | The recording pull request's check does not pass in 5 minutes | ST-ISS-06 Feature-issue plan recording blocked | None offered |
| TR-BLD-02 | ST-BLD-01 Build running | The step's tool refuses to open a pull request | ST-BLD-02 Build refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-BLD-08 | ST-BLD-05 Build approved, recording | The recording pull request's check does not pass in 5 minutes | ST-BLD-06 Build recording blocked | None offered |
| TR-TST-02 | ST-TST-01 Testing running | The step's tool refuses to open a pull request | ST-TST-02 Testing refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-TST-08 | ST-TST-05 Testing approved, recording | The recording pull request's check does not pass in 5 minutes | ST-TST-06 Testing recording blocked | None offered |
| TR-UAT-02 | ST-UAT-01 User acceptance (UAT) running | The step's tool refuses to open a pull request | ST-UAT-02 User acceptance (UAT) refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-UAT-08 | ST-UAT-05 User acceptance (UAT) approved, recording | The recording pull request's check does not pass in 5 minutes | ST-UAT-06 User acceptance (UAT) recording blocked | None offered |
| TR-REL-02 | ST-REL-01 Release running | The step's tool refuses to open a pull request | ST-REL-02 Release refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-REL-08 | ST-REL-05 Release approved, recording | The recording pull request's check does not pass in 5 minutes | ST-REL-06 Release recording blocked | None offered |
| TR-CLS-02 | ST-CLS-01 Closure running | The step's tool refuses to open a pull request | ST-CLS-02 Closure refused (no card) | Reply in the thread with what is missing; the agent tries again |
| TR-CLS-08 | ST-CLS-05 Closure approved, recording | The recording pull request's check does not pass in 5 minutes | ST-CLS-06 Closure recording blocked | None offered |
| TR-TOR-10 | SU-13 Project created | The TOR agent's session cannot be started | ST-TOR-08 TOR did not start | Mention @karant.ai in the thread |

## Refused actions

What the workflow must refuse, whatever the interface.

| ID | Where | Attempt | Who | Outcome |
|---|---|---|---|---|
| TR-X-01 | SU-03 Choosing the workflow | A member whose role lacks project.create presses a setup card | Member without project.create | Refused privately; nothing changes |
| TR-X-02 | SU-00 Menu shown | Someone presses another person's menu card | Any other member | "Only @X can answer this card…" |
| TR-X-03 | SU-11 Creating the project | A second click on Create project | Anyone | "already being created"; one repository |
| TR-X-04 | SU-07 Team and approvals | Done or Create while nobody may approve TOR | Member | Refused privately: "Nobody is allowed to approve TOR, the first step. Allow it for someone on the team first: without it the project stops at its first approval." |
| TR-X-05 | SU-08 One member's approvals | Allow Closure for a non-PM | Member | No tick offered (🔒 PM only); stored stages refused |
| TR-X-06 | GT-02 Card: ready | Approve before the checks pass | Approver | Only the explaining button; the server also refuses |
| TR-X-07 | GT-02 Card: ready | Someone who is not an approver presses a decision | Member not named for the step | Refused privately; nothing recorded |
| TR-X-08 | GT-02 Card: ready | The same decision clicked twice | Approver | Replay: one decision, one notice |
| TR-X-14 | ST-CLS-03 Closure card | Approve on the Closure card by a non-PM | SA, AE or Dev | Refused privately |
| TR-X-16 | GT-06 Card: approved | A decision pressed on a card that was decided or replaced | Anyone | Refused privately; nothing recorded (#394) |
| TR-X-17 | GT-02 Card: ready | A decision pressed on a card with no karant.ai record (posted before 9 Dec) | Anyone | Refused privately; nothing recorded (#394) |
| TR-X-18 | GT-02 Card: ready | A typed message in the thread while an approval card waits | Anyone | Held; told privately: "This step is waiting for your decision on pull request #N, so this message was not passed to the agent and changed nothing. Use the buttons on its card…" (#395) |
| TR-X-19 | ST-TOR-03 TOR card | Approve while open items are due by this gate | Approver | Refused: "Gate did not record the approval: open items due by the <stage> gate are not resolved: … Answer them in this thread…" |
| TR-X-20 | ST-PLN-07 Asking for final figures | A final person-day figure answered by someone other than the pinned approver | Anyone else | Taken as input, not as a final figure |

## Not yet decided or known gaps

- Suspected (from reading the code, to verify): Reject draft on the Project plan closes the pull request but posts nothing in Slack, leaves the card open and does not restart the planner.
- Suspected: Reject closes the pull request but project.yaml is not marked rejected, so a later mention continues the same step; the Project plan has no Reject at all.
- Suspected: Request revision on the SRS card sends the older create_srs_pull_request instruction instead of the verified unit, and writes no "Revision sent" record; the promised retry after an undelivered revision may never run.
- Suspected: the Release card says "Deployment: not executed" while Approve then deploys production on Vercel.
- Suspected: after Testing is approved with code defects, the channel line and help still say the next step is starting / UAT starts by itself.
- Suspected: the TOR hash-mismatch alert in the Project plan step is never posted.
- Known: setup only checks that TOR has an approver; later steps can be left with nobody, and their card then shows "Blocked".
- Known: Project plan final figures can only be given by the platform's pinned approver, not the project's named approvers.
- Known: the ISO summary on the workflow card omits the Project plan's position and Closure.

## Sources

- Code: Awannaphasch2016/org-brain `main` at 3696519: lib/phases.mjs, lib/workflows.mjs, lib/orchestrator.mjs, lib/gate-chain.mjs, lib/slack-gate.mjs and .ts, lib/readiness.mjs, lib/revision-delivery.mjs, lib/decision-log.mjs, lib/open-items.mjs, lib/run-progress.mjs, lib/thread-messages.mjs, lib/project-line.mjs, lib/help.mjs, lib/build.mjs, lib/testing.mjs, lib/uat.mjs, lib/release.mjs, lib/closure.mjs, lib/deployment.mjs, lib/vercel-previews.mjs, lib/neon-projects.mjs, lib/project-start.mjs, lib/project-setup-slack.mjs, lib/job-roles.mjs, agents/*/agent/core.md and tools, agents/specification/agent/channels/slack.ts.
- The shared groups from the UI/UX state-transition file (same IDs).
