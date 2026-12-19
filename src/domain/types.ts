/**
 * WeWebPlus domain model.
 *
 * These types are shared by the UI and by every service adapter (mock or real).
 * They describe what the frontend needs from the backend, not how the backend
 * implements the AI Software Factory.
 */

// ---------------------------------------------------------------------------
// Identifiers
// ---------------------------------------------------------------------------

export type OrganizationId = string;
export type UserId = string;
export type RoleId = string;
export type ProjectId = string;
export type MessageId = string;
export type QuestionId = string;
export type ReviewId = string;
export type DocumentId = string;
export type InputNodeId = string;
export type PreviewBuildId = string;
export type RunId = string;
export type ISODateString = string;

// ---------------------------------------------------------------------------
// Organization, users and access
// ---------------------------------------------------------------------------

export interface Organization {
  id: OrganizationId;
  name: string;
  /** The organization uses Org Brain in Slack, so its Slack members can be sent sign-in links. */
  hasSlack: boolean;
  /** The organization's brand, when Org Brain serves it; until then the app picks a brand file by organization (src/brand). */
  brand?: Brand;
}

/** The colour roles a brand sets. Each page uses a role, never a colour, so a brand changes the look and never the meaning. */
export const COLOR_ROLES = [
  "background",
  "surface",
  "foreground",
  "primary",
  "primary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "border",
  "input",
  "destructive",
  "danger-soft",
  "success",
  "success-soft",
  "warning",
  "warning-soft",
  "info-soft",
  "attention",
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

/**
 * Brand: an organization's visual identity in Org Brain UI: the values for colour,
 * typefaces, corner radius and rules that every page reads. Each organization has
 * exactly one. Org Brain stores the same shape in organization_settings.
 */
export interface Brand {
  /** Every colour role, as #rrggbb. */
  color: Record<ColorRole, string>;
  /** CSS font stacks: conversation text and page titles, the interface, and exact values (ids, addresses, codes). */
  font: { conversation: string; interface: string; exact: string };
  /** The name and logo the app shows for the organization. Without a logo, the name alone is the mark, set in the conversation typeface. */
  mark: { name: string; logo?: string };
  /** Base corner radius, e.g. "0.5rem". */
  radius: string;
  /** Section rules. */
  rule: { weight: string; color: ColorRole };
}

/** Job roles an Org Brain organization assigns (web-api.md §1). */
export const JOB_ROLES = ["PM", "SA", "AE", "Dev"] as const;
export type JobRole = (typeof JOB_ROLES)[number];

/** Organization-level capabilities, computed by the backend. */
/** `spend.view`: a platform owner, who may see the company's vendor spend (#142). */
/** `report.read`: a platform owner, who may open the Report page (org-brain lib/web-report.mjs). */
export type OrganizationCapability = "project.create" | "org.manage" | "spend.view" | "report.read";

export interface User {
  id: UserId;
  name: string;
  email: string;
  initials: string;
  /** Job role in the organization (PM, SA, AE, Dev). Limits which ISO steps the person may approve. */
  jobRole?: JobRole;
}

/** A person in the organization, for the admins' Members page (GET /web/orgs/:orgId/members). */
export interface OrganizationMember {
  userId: UserId;
  name: string;
  email?: string;
  jobRole?: JobRole;
  /** An organization admin (`org.manage`). */
  admin: boolean;
  /** Has signed in to the web at least once. */
  webConnected: boolean;
  slackId?: string;
}

export interface Role {
  id: RoleId;
  name: string;
  description: string;
}

export interface ProjectMember {
  userId: UserId;
  roleId: RoleId;
  /**
   * The ISO steps this member approves (setup's per-member approval ticks, SU-08). When any member of a
   * project has it, it decides who may approve each step; projects made before it keep role-based review.
   */
  approverFor?: StageKey[];
}

/**
 * Capabilities are computed by the backend for (user, project). The UI never
 * derives them from role names.
 */
export type Capability =
  | "project.view"
  | "project.cancel"
  | "question.answer"
  | "stage.review"
  | "document.edit"
  | "inputs.manage"
  | "settings.view"
  /** Check now and Try again on the step's agent run: members who may reply in the thread (Slack thread.reply). */
  | "run.continue"
  /** Reply to the agent in the step's conversation, with files (D4): members who may reply in the thread (Slack thread.reply). */
  | "run.reply"
  /** Change who approves each step and each step's policy in Settings (D6, #24). Project Lead by default. */
  | "project.manage";

export interface ProjectAccess {
  projectId: ProjectId;
  userId: UserId;
  roleId: RoleId;
  capabilities: Capability[];
}

export interface CurrentSession {
  organization: Organization;
  /** Every organization the person belongs to, when there is more than one to choose from (#95). */
  organizations?: Organization[];
  user: User;
  capabilities: OrganizationCapability[];
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

export interface InvitationAcceptance {
  organizationId: OrganizationId;
  userId: UserId;
}

/** An open link for someone new to join the organization. */
export interface InvitationLink {
  url: string;
  expiresAt: ISODateString;
}

export interface SlackSignInLinksResult {
  /** Slack user ids that were sent their personal sign-in link. */
  sent: string[];
  skipped: { slackId: string; why: string }[];
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/**
 * Org Brain's ten ISO steps, in order, keyed as the backend keys them
 * (web-api.md, StepKey): TOR, Project plan, Requirements (SRS), Architecture,
 * Feature-issue plan, Build, Testing, User acceptance (UAT), Release, Closure.
 */
export const STAGE_KEYS = ["tor", "plan", "srs", "arc", "iss", "bld", "tst", "uat", "rel", "cls"] as const;

export type StageKey = (typeof STAGE_KEYS)[number];

export type ProjectStatus =
  | "running"
  | "waiting_for_human"
  | "in_review"
  /** A step was approved; Org Brain is recording the approval (D11). The next step starts when it is recorded. */
  | "recording"
  | "finalizing"
  | "completed"
  | "failed"
  | "cancelled"
  /** Terminal: a reviewer rejected a step; the pull request was closed and nothing was merged. */
  | "rejected"
  /** Org Brain sent a status this app does not know. Shown as "Unknown", never as a guess. */
  | "unknown";

export type StageStatus = "locked" | "active" | "completed";

export interface StageState {
  key: StageKey;
  /** 1-based position in the lifecycle. */
  number: number;
  status: StageStatus;
  startedAt?: ISODateString;
  completedAt?: ISODateString;
  /**
   * D11: after Approve, Org Brain records the approval (a recording pull request sets the step's
   * baseline in project.yaml). The step stays active until it is recorded; the next step starts then.
   * "blocked": the recording's check did not pass; nothing starts, and there is no retry (as in Slack).
   */
  recording?: StageRecording;
  /**
   * D12: the round of this step, 2, 3, … once a defect-fix loop has re-opened it
   * (absent = round 1). Earlier rounds stay in the conversation as read-only history.
   */
  round?: number;
  /**
   * D12: Testing was approved with open major or critical code defects, so this step's
   * approval was set aside (Slack: needs-review). It runs again after the defect-fix build.
   */
  needsReview?: boolean;
}

export interface StageRecording {
  state: "recording" | "blocked";
  since: ISODateString;
  /** Why recording is blocked, as Org Brain reports it (blockedReason). */
  reason?: string;
}

export type WorkspaceTab = "preview" | "code" | "deliverables";

export interface StageView extends StageState {
  /** Right-hand workspace tabs relevant for this stage, in display order. */
  tabs: WorkspaceTab[];
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export interface RepositoryRef {
  /** Provider-stable identifier (e.g. GitHub repository node id). */
  id: string;
  owner: string;
  name: string;
  fullName: string;
  url: string;
  private: boolean;
}

export interface ProjectRepositories {
  application: RepositoryRef;
  isoDeliverables: RepositoryRef;
}

export type ApprovalPolicy = "all" | "any";

export interface ProjectSummary {
  id: ProjectId;
  name: string;
  description?: string;
  status: ProjectStatus;
  currentStage: StageKey;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  lastAccessedAt?: ISODateString;
  /** Open questions and approvals assigned to the current user. */
  pendingForMe: number;
}

export interface Project extends ProjectSummary {
  members: ProjectMember[];
  repositories: ProjectRepositories;
  /** The default policy, for steps with none of their own. */
  approvalPolicy: ApprovalPolicy;
  /** D6: each step's own policy (all or any), where it has one. */
  stagePolicies?: Partial<Record<StageKey, ApprovalPolicy>>;
  /** D6: who approves each step now, as the server decides it (per-member ticks, else roles). */
  stageApprovers?: Partial<Record<StageKey, UserId[]>>;
  stages: StageState[];
}

/** Settings' approvals editor (D6, #24): every member's ticked steps and each step's policy. */
export interface ApprovalsInput {
  approvers: { userId: UserId; approverFor: StageKey[] }[];
  policies: Partial<Record<StageKey, ApprovalPolicy>>;
  /**
   * CD-050 (owner, 19 Dec 2026): why an organization admin replaces the approvers of a step whose
   * card is waiting for a decision. Org Brain asks for it (400 reason_required) only then; at most 500
   * characters. The people taken off the step are told.
   */
  reason?: string;
}

/** The setup's team step: one member, their project role and the steps they approve. */
export interface SetupTeamMember {
  userId: UserId;
  roleId: RoleId;
  approverFor: StageKey[];
}

/** The terms of reference given at setup: pasted text, or the text of one .md/.txt file. */
export interface SetupTor {
  text: string;
  fileName?: string;
}

/**
 * POST /web/projects (web-api §6). The server makes the project's one repository and commits
 * project.yaml, intake/tor-source.md and the register. Repeating a key returns the same project.
 */
export interface CreateProjectInput {
  name: string;
  workflow: "iso";
  tor: SetupTor;
  team: SetupTeamMember[];
  idempotencyKey: string;
}

/** One line of setup's connection check, as Org Brain's Slack setup card shows it (SU-01). */
export interface SetupConnection {
  /** Slack's label: "Slack", "GitHub" and "Knowledge" are required; any others are optional. */
  label: string;
  ok: boolean;
  /** What the check found, in words. */
  detail: string;
  /** What to do when it failed. */
  advice?: string;
}

/** Setup's connection check (POST /web/setups, …/check): setup is blocked exactly when `blocked` isn't empty. */
export interface SetupConnections {
  connections: SetupConnection[];
  /** Labels of the required connections that failed. */
  blocked: string[];
}

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

export type ReferenceKind = "document" | "input" | "preview" | "code" | "external";

export interface Reference {
  kind: ReferenceKind;
  /** Target id (document id, input node id, code path, screen id, URL). */
  targetId: string;
  label: string;
}

export type MessageKind =
  | "text"
  | "status"
  | "question"
  | "review"
  | "completion"
  | "finalization";

/** `name`: the author's name as the server sent it, shown when the id isn't a known member (real data, #104). */
export type MessageAuthor = { type: "ai" } | { type: "system" } | { type: "user"; userId: UserId; name?: string };

export interface Message {
  id: MessageId;
  projectId: ProjectId;
  stage: StageKey;
  kind: MessageKind;
  author: MessageAuthor;
  content: string;
  /** Optional one-line summary shown when finished work is collapsed. */
  summary?: string;
  createdAt: ISODateString;
  /** True while the user-facing text is still streaming in. */
  streaming: boolean;
  references: Reference[];
  questionIds?: QuestionId[];
  reviewId?: ReviewId;
  /** Closure: outcome of closing the project after its card is approved. */
  finalization?: FinalizationState;
  /** A member's reply to the agent: the files sent with it (D4). */
  files?: ReplyFile[];
}

// ---------------------------------------------------------------------------
// Replies to the agent (D4)
// ---------------------------------------------------------------------------

/** A file sent with a reply, as stored by Org Brain (`intake/replies/<UTC stamp>-<name>`). */
export interface ReplyFile {
  name: string;
  /** Where Org Brain keeps it in the project repository. */
  path: string;
  /** Download address, when the backend offers one. */
  url?: string;
  /** Bytes, when the backend sends them (Org Brain's reply files carry none, org-brain #513). */
  size?: number;
}

/** A file to send with a reply: the browser reads it as UTF-8 text (web-api.md §4). */
export interface ReplyFileInput {
  name: string;
  text: string;
  size: number;
}

export interface ReplyInput {
  /** Required: a reply always has text, files or not. */
  text: string;
  files: ReplyFileInput[];
}

/** Why a file can't go with a reply (web-api.md §4); `file_encoding`: not UTF-8 text. */
export type ReplyFileProblem = "file_type" | "file_size" | "file_count" | "file_encoding" | "file_duplicate";

/** The file rule for replies (#22, agreed in #16): these types, 1 MB each, 5 per reply. */
export const REPLY_FILE_TYPES = [".md", ".txt", ".csv", ".json"] as const;
export const REPLY_MAX_FILE_BYTES = 1024 * 1024;
export const REPLY_MAX_FILES = 5;

export type ConversationEvent =
  | { type: "message.created"; projectId: ProjectId; messageId: MessageId }
  | { type: "message.updated"; projectId: ProjectId; messageId: MessageId }
  | { type: "message.delta"; projectId: ProjectId; messageId: MessageId; delta: string }
  | { type: "question.updated"; projectId: ProjectId; questionId: QuestionId }
  | { type: "review.updated"; projectId: ProjectId; reviewId: ReviewId }
  | { type: "stage.updated"; projectId: ProjectId; stage: StageKey }
  | { type: "project.updated"; projectId: ProjectId }
  | { type: "documents.updated"; projectId: ProjectId }
  | { type: "inputs.updated"; projectId: ProjectId }
  | { type: "preview.updated"; projectId: ProjectId }
  | { type: "code.updated"; projectId: ProjectId }
  | { type: "handoff.updated"; projectId: ProjectId }
  | { type: "run.updated"; projectId: ProjectId; runId: RunId };

// ---------------------------------------------------------------------------
// Agent runs (D3)
// ---------------------------------------------------------------------------

/**
 * The agent's work on a step, as Slack's status message shows it (AR-01 to AR-08).
 *
 * starting             — the run was started (AR-01)
 * running              — working: stage k of n, elapsed time (AR-02)
 * waiting_for_answer   — waiting for an answer to its question (AR-03)
 * may_have_stopped     — no activity for 10 minutes; Check now (AR-04)
 * failed               — the turn failed; the error is shown with Try again (AR-05)
 * stopped_before_start — it could not tell its project or workflow and did nothing; Try again (AR-08)
 * finished             — replied or posted its card (AR-06, AR-07); no status line
 */
export type AgentRunStatus =
  | "starting"
  | "running"
  | "waiting_for_answer"
  | "may_have_stopped"
  | "failed"
  | "stopped_before_start"
  | "finished";

export interface AgentRun {
  /** Org Brain: the agent session id. */
  id: RunId;
  projectId: ProjectId;
  step: StageKey;
  status: AgentRunStatus;
  /** While running: "stage k of n" and what the agent is doing. */
  progress?: { current: number; total: number; label: string };
  startedAt: ISODateString;
  lastActivityAt: ISODateString;
  /** With failed: the error, shown with Try again. */
  error?: string;
}

/** The answer to Check now: what the check found, said to the person who pressed it. */
export interface RunCheckResult {
  message: string;
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export type QuestionType = "free_text" | "yes_no" | "single_choice" | "multi_choice";

export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
  /** The phase agent's view of this choice (org-brain #586), only when it gave one. */
  verdict?: "recommended" | "good_if" | "not_recommended";
  /** What to watch out for if this option is chosen (org-brain #586). */
  warning?: string;
}

export type AnswerValue =
  | { type: "free_text"; text: string }
  | { type: "yes_no"; value: boolean; note?: string }
  | { type: "single_choice"; optionId: string; note?: string }
  | { type: "multi_choice"; optionIds: string[]; note?: string };

/**
 * open      — waiting for an answer
 * answered  — answer submitted, still editable until AI resumes
 * locked    — AI resumed processing; the answer can no longer change
 * closed    — no longer relevant (e.g. stage cancelled); read only
 */
export type QuestionStatus = "open" | "answered" | "locked" | "closed";

export interface Answer {
  value: AnswerValue;
  attachmentIds: InputNodeId[];
  answeredBy: UserId;
  /** The answerer's name, when the id isn't a known member (agent questions on real data, #113). */
  answeredByName?: string;
  answeredAt: ISODateString;
  /** Present when produced by mock simulation of another member, never by a real user. */
  simulated?: boolean;
}

export interface Question {
  id: QuestionId;
  projectId: ProjectId;
  stage: StageKey;
  /** Groups related questions posted together (e.g. the TOR clarifications). */
  groupId?: string;
  groupTitle?: string;
  type: QuestionType;
  title: string;
  prompt: string;
  explanation?: string;
  references: Reference[];
  options?: QuestionOption[];
  recommended?: AnswerValue;
  allowAttachments: boolean;
  assigneeIds: UserId[];
  status: QuestionStatus;
  answer?: Answer;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface QuestionDraft {
  value?: AnswerValue;
  attachmentIds: InputNodeId[];
  savedAt: ISODateString;
}

export interface SubmitAnswerInput {
  value: AnswerValue;
  attachmentIds: InputNodeId[];
}

// ---------------------------------------------------------------------------
// Reviews & approvals
// ---------------------------------------------------------------------------

/**
 * pending            — waiting for a decision
 * approved           — approved by the required reviewers
 * revision_requested — sent back to the AI (by a reviewer, or automatically after a failed check); a new round follows
 * draft_rejected     — Project plan only: the draft was closed and the AI drafts the plan again; the project continues
 * rejected           — terminal: the pull request was closed, nothing was merged, and the project stopped
 * superseded         — replaced by a newer card (see replacedById) or closed when the project stopped
 */
/** `unknown`: the card is decided but its decision is missing or not one this app knows; never shown as approved. */
export type ReviewStatus = "pending" | "approved" | "revision_requested" | "draft_rejected" | "rejected" | "superseded" | "unknown";

/** `running` while a mandatory check has not finished yet. */
export type VerificationOutcome = "running" | "pass" | "warning" | "fail" | "info";

export interface VerificationResult {
  id: string;
  label: string;
  outcome: VerificationOutcome;
  detail?: string;
  /** External link (e.g. GitHub Actions run) when available. */
  url?: string;
}

export type ReviewDecisionKind = "approved" | "revision_requested" | "draft_rejected" | "rejected";

export interface ReviewDecision {
  userId: UserId;
  decision: ReviewDecisionKind;
  reason?: string;
  decidedAt: ISODateString;
  /** Present when the decision was produced by mock simulation, never by a real user. */
  simulated?: boolean;
}

/** A code defect in the Testing report (D12). */
export interface CodeDefect {
  id: string;
  severity: "critical" | "major" | "minor";
  title: string;
}

/** Something that must be closed before the step it is due by can be approved. */
export interface OpenItem {
  id: string;
  text: string;
  dueBy: StageKey;
}

/** Why Approve is not available. Computed by the server; the UI never derives it. */
export interface ApproveBlock {
  reason: "checks_running" | "checks_failed" | "open_items";
  /** checks_running: progress ("1 of 3"); checks_failed: the failed check's name; open_items: how many are due. */
  detail: string;
}

export type UatScenarioStatus = "passed" | "failed" | "not_tested";

export interface UatScenario {
  id: string;
  title: string;
  requirementId: string;
  status: UatScenarioStatus;
  evidenceDocumentIds: DocumentId[];
  reason?: string;
}

/** A feature issue on the Feature-issue plan card; the GitHub issue is created once the plan is approved. */
export interface FeatureIssue {
  /** "ISS-001" … in build order. */
  id: string;
  title: string;
  /** Requirement ids the issue implements. */
  requirementIds: string[];
  /** Architecture component the issue builds. */
  component: string;
}

/** A labelled fact on a card, as Slack's cards list them ("Feature issues: 6"). */
export interface ReviewFact {
  label: string;
  value: string;
  /** Optional link (e.g. the production address). */
  url?: string;
}

export interface Review {
  id: ReviewId;
  projectId: ProjectId;
  stage: StageKey;
  /** `closure`: the Closure card. Approving it closes the project; only the PM may approve it. */
  kind: "stage" | "closure";
  round: number;
  status: ReviewStatus;
  summary: string;
  requiredDocumentIds: DocumentId[];
  /** Mandatory checks. Approve stays off while any is running and is not offered when one failed. */
  verification: VerificationResult[];
  /** Open items; those due by this step (or earlier) block Approve. */
  openItems: OpenItem[];
  /** Server view at read time; the decision call checks again. */
  canApprove: boolean;
  approveBlockedBy?: ApproveBlock;
  /** Automatic send-backs left after a failed check (at most two per step, as in Slack). */
  autoFixesLeft?: number;
  /** Project plan card only: Reject draft is offered in place of Reject (as in Slack). */
  allowsRejectDraft?: boolean;
  /**
   * Request revision was recorded but the revision did not reach the step's agent
   * (ST-REV-01). A reply in the composer sends it again.
   */
  revisionNotDelivered?: boolean;
  /** Build card only: false when the card was posted without the independent review (ST-BLD-08). */
  independentReview?: boolean;
  /** Changes since previous round, highlighted during re-review. */
  changesSinceLastRound: string[];
  changedDocumentIds: DocumentId[];
  uatScenarios?: UatScenario[];
  /** Feature-issue plan card only: the planned feature issues, in build order. */
  featureIssues?: FeatureIssue[];
  /** The card's facts, as on the Slack card (Feature-issue plan, Release and Closure). */
  facts?: ReviewFact[];
  /** The step's document at the card's commit, to read in the app (#111; org-brain #514). */
  document?: { title: string; text: string };
  /**
   * Testing card only: open code defects from the report (D12). Approving with an open
   * major or critical defect sets Build and Testing aside and starts a defect-fix build.
   */
  defects?: CodeDefect[];
  policy: ApprovalPolicy;
  eligibleReviewerIds: UserId[];
  decisions: ReviewDecision[];
  /** Superseded cards only: the newer card for the same step that replaced this one (D8). */
  replacedById?: ReviewId;
  createdAt: ISODateString;
}

/** Per-viewer review state returned alongside a review. */
export interface ReviewerContext {
  reviewId: ReviewId;
  canDecide: boolean;
  myDecision?: ReviewDecision;
}

// ---------------------------------------------------------------------------
// Documents (factory-generated ISO work products)
// ---------------------------------------------------------------------------

export type ProcessingState = "ready" | "not_ready";

export type DocumentFormat = "markdown";

export interface DeliverableFolder {
  id: string;
  name: string;
  description?: string;
  children: DeliverableFolder[];
  documentIds: DocumentId[];
}

export interface DeliverableStructure {
  /** True while the authoritative ISO structure is still a representative placeholder. */
  representative: boolean;
  root: DeliverableFolder;
}

export interface DocumentSummary {
  id: DocumentId;
  projectId: ProjectId;
  title: string;
  stage: StageKey;
  format: DocumentFormat;
  version: number;
  updatedAt: ISODateString;
  processing: ProcessingState;
  lockedByAi: boolean;
  editable: boolean;
  /** Set when changed in the latest review round. */
  changedInRound?: number;
}

export interface DocumentContent extends DocumentSummary {
  content: string;
}

export interface SaveDocumentInput {
  content: string;
  /** Version the edit was based on (optimistic concurrency). */
  baseVersion: number;
}

// ---------------------------------------------------------------------------
// Project inputs (original client materials)
// ---------------------------------------------------------------------------

export interface InputNode {
  id: InputNodeId;
  projectId: ProjectId;
  parentId: InputNodeId | null;
  kind: "folder" | "file";
  name: string;
  mimeType?: string;
  size?: number;
  processing?: ProcessingState;
  /** Root-level system folder for answer attachments. */
  system?: "human_answer_attachments";
  editable: boolean;
  updatedAt: ISODateString;
}

export interface InputFileContent {
  node: InputNode;
  /** Text content when previewable; null for binary-only files. */
  text: string | null;
}

export interface UploadInputFile {
  name: string;
  mimeType: string;
  size: number;
  text: string | null;
}


// ---------------------------------------------------------------------------
// Preview & code
// ---------------------------------------------------------------------------

/** Previews start at Build: only the verified application build is previewed. */
export type PreviewTarget = "application";

export interface PreviewScreen {
  id: string;
  name: string;
  path: string;
}

export interface PreviewInfo {
  target: PreviewTarget;
  status: "preparing" | "ready";
  buildId?: PreviewBuildId;
  /** URL loaded into the isolated iframe. */
  url?: string;
  /** Origin that preview frame messages must come from. */
  origin?: string;
  verifiedAt?: ISODateString;
  screens: PreviewScreen[];
  /** True when a newer build is still being implemented or verified. */
  newerBuildInProgress?: boolean;
  /** Every verified build of this project, oldest first: each Build has its own preview deployment. */
  builds?: { buildId: PreviewBuildId; verifiedAt: ISODateString }[];
  /** The newest verified build; buildId differs from it when an older build is shown. */
  latestBuildId?: PreviewBuildId;
  /** True when `url` is the live (production) site rather than a build's own preview: shown for a finished project. */
  live?: boolean;
}

export interface CodeTreeNode {
  path: string;
  name: string;
  kind: "dir" | "file";
  children?: CodeTreeNode[];
}

export interface CodeFile {
  path: string;
  language: string;
  content: string;
}

// ---------------------------------------------------------------------------
// GitHub integration
// ---------------------------------------------------------------------------

export interface GitHubConnection {
  connected: boolean;
  accountLogin?: string;
  installationId?: string;
}

export interface GitHubRepository extends RepositoryRef {
  empty: boolean;
  accessible: boolean;
}

export type RepositoryRole = "application" | "iso_deliverables";

export interface RepositoryValidation {
  ok: boolean;
  checks: { id: "accessible" | "private" | "empty" | "naming"; passed: boolean }[];
}

// ---------------------------------------------------------------------------
// Closure (the service keeps its earlier name, `handoff`)
// ---------------------------------------------------------------------------

export type FinalizationState = "not_started" | "finalizing" | "completed" | "failed";

/** What closing the project produced: the closure summary on a completed project. */
export interface HandoffRecord {
  projectId: ProjectId;
  state: FinalizationState;
  applicationRepository: RepositoryRef;
  isoRepository: RepositoryRef;
  /** The released commit. */
  commitSha?: string;
  /** Present once Release started the production deployment. */
  releaseId?: string;
  /** The production address, recorded when Release deployed it. */
  productionUrl?: string;
  ciVerification: VerificationResult[];
  publishedAt?: ISODateString;
  completedAt?: ISODateString;
  /** Documents included in the ISO publication (PDF + DOCX each). */
  publishedDocumentIds: DocumentId[];
  /** Number of step approvals recorded during the run. */
  approvalCount?: number;
  /** Documents the next team needs, for the closure summary. */
  guides?: { kind: "setup" | "release" | "closure"; documentId: DocumentId }[];
}

// ---------------------------------------------------------------------------
// Waiting on You
// ---------------------------------------------------------------------------

export interface AttentionItem {
  id: string;
  kind: "question" | "approval";
  targetId: QuestionId | ReviewId;
  projectId: ProjectId;
  projectName: string;
  stage: StageKey;
  summary: string;
  state: "unanswered" | "answered";
  /** Most recent relevant activity. */
  activityAt: ISODateString;
}

/**
 * Something waiting on the signed-in person, in any organization they belong to
 * (GET /web/waiting, first release step 2). Longest-waiting first.
 */
export interface WaitingItem {
  /** "card:<cardId>" | "question:<projectKey>:<seq>" | "agent:<workItemId>" */
  id: string;
  kind: "approval" | "question" | "platform_agent_request";
  /** Null for a platform agent request: platform agents work on Org Brain itself. */
  organization: { id: OrganizationId; name: string } | null;
  project: { id: ProjectId; name: string } | null;
  step: StageKey | null;
  /** One line, for the queue. */
  summary: string;
  waitingSince: ISODateString;
  /** An approval's card. */
  cardId?: ReviewId;
  /** A phase agent's question. No options: the answer is free text. */
  question?: {
    id?: string;
    prompt: string;
    options: { id: string; label: string }[];
    /** The phase agent that asked, e.g. "acceptance". */
    askedBy: string;
  };
  /** A platform agent request: the platform agent asking, e.g. "pia". */
  platformAgent?: string;
  /** A platform agent request: where the work lives. */
  url?: string | null;
}

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

export type ConnectionState = "online" | "unavailable";

// ---------------------------------------------------------------------------
// Costs (admin-only ISO workflow cost dashboard; org-brain GET /web/orgs/:orgId/costs)
// ---------------------------------------------------------------------------

/** "v1-claude-routine" or "v2-eve"; a run that used both reads "v1-claude-routine,v2-eve". */
export type CostArchitecture = string;
/** measured: every cost is the provider's own; estimated: some cost was worked out, or a call had no cost. */
export type CostBasis = "measured" | "estimated";
export type CostRunStatus = "complete" | "in-progress" | "abandoned";

export interface CostSums {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  durationMs: number;
  costUsd: number;
  callsWithoutCost: number;
  failedCalls: number;
  basis: CostBasis;
}

/** One workflow run: one project, from its first model call to its last. */
export interface CostRun extends CostSums {
  projectKey: string;
  architecture: CostArchitecture;
  status: CostRunStatus;
  startedAt: ISODateString;
  endedAt: ISODateString;
  userId: string | null;
  userName: string | null;
}

/** One step of a run: one agent's calls, or one step-runner run. `stage` is Org Brain's stage id. */
export interface CostStep extends CostSums {
  projectKey: string;
  architecture: CostArchitecture;
  stage: string;
  agent: string;
  revisions: number;
  startedAt: ISODateString;
  endedAt: ISODateString;
}

export interface CostPerson {
  userId: string | null;
  userName: string;
  runs: number;
  calls: number;
  costUsd: number;
  callsWithoutCost: number;
  basis: CostBasis;
}

/** Cost per complete run, per architecture. */
export interface CostArchitectureStats {
  architecture: CostArchitecture;
  n: number;
  mean: number;
  median: number;
  sd: number;
  p75: number;
  p90: number;
  p95: number;
  min: number;
  max: number;
  basis: CostBasis;
}

export interface CostReport {
  organization: { id: OrganizationId; name: string };
  since: ISODateString;
  until: ISODateString;
  /** The organization's first recorded model call, or null when none is recorded. */
  dataSince: ISODateString | null;
  runs: CostRun[];
  steps: CostStep[];
  users: CostPerson[];
  architectures: CostArchitectureStats[];
  runsNotComplete: number;
  /** Calls that belong to no project. */
  unattributed: CostStep[];
}

export interface CostRange {
  since?: ISODateString;
  until?: ISODateString;
}

/**
 * GET /web/orgs/:orgId/infra-costs (Org Brain, lib/vercel-usage.mjs): this
 * organization's share of the Vercel bill. Its own apps count in full; the
 * shared platform (Org Brain and its web app) is split each billing day
 * (08:00–08:00 UTC) by the organization's share of that day's AI model spend.
 * List prices, so figures are "allocated", not an invoice.
 */
export interface InfraCostReport {
  organization: { id: OrganizationId; name: string };
  periodStart: ISODateString;
  periodEnd: ISODateString;
  asOf: ISODateString;
  basis: "allocated";
  /** Org Brain's one-sentence allocation rule (English). */
  rule: string;
  totalUsd: number;
  ownApps: { vercelProject: string; usd: number }[];
  shared: { vercelProject: string; poolUsd: number; sharePct: number; usd: number }[];
  /** One entry per billing day that had any allocated cost, oldest first. */
  days: { day: ISODateString; usd: number }[];
  /** Running totals at each reading of the open billing day. */
  readings: { at: ISODateString; usd: number }[];
  /** Least-squares rate over today's readings; null with fewer than two. */
  fit: { usdPerHour: number; since: ISODateString } | null;
  /** Vercel projects named like this organization's apps that match no project. */
  unattributed: { vercelProjects: number };
}

// ---------------------------------------------------------------------------
// Delegate agents (#129)
// ---------------------------------------------------------------------------
// A delegate agent is an AI agent a person registered and gave some of their own
// gate decisions to, through a key and grants; its decisions count as that
// person's (org-brain GLOSSARY.md). Every member may register their own; an
// admin also sees every member's, and may disable them or take their grants back.

/** What a grant lets a delegate agent do on a gate card. */
// run.answer, run.check and run.retry: answer a phase agent's question, and the run line's Check now and
// Try again (Org Brain lib/agent-delegation.mjs grants them; #1124 on the agent bus).
export type DelegateAction = "approve" | "reject" | "revise" | "run.answer" | "run.check" | "run.retry" | "design.restart" | "project.create";
export const DELEGATE_ACTIONS: readonly DelegateAction[] = ["approve", "reject", "revise", "run.answer", "run.check", "run.retry", "design.restart", "project.create"];
/** The gate decisions: a delegate agent makes them only when the person ticked them. */
export const GATE_DECISION_ACTIONS: readonly DelegateAction[] = ["approve", "reject", "revise"];
/** What a new grant starts with: no gate decision until the person ticks one (owner, 2026-12-19). */
export const NARROW_DEFAULT_ACTIONS: readonly DelegateAction[] = ["run.answer", "run.check"];
/** Org Brain gives these only on a grant for new projects (`newProjects: true`); on one project it answers 400. */
export const NEW_PROJECT_ACTIONS: readonly DelegateAction[] = ["project.create"];

export interface DelegateGrant {
  id: string;
  /** A grant given before 19 Dec 2026 that covers everything its owner may do, on every project
   * (Org Brain `covers: "all"`). Project, steps and actions then say nothing. New grants never do. */
  everything?: boolean;
  /** The one project the grant covers; null with `newProjects`. */
  project: { id: ProjectId; name: string } | null;
  /** Covers every project started after the grant was given. */
  newProjects: boolean;
  /** The steps covered; empty means every step. Org Brain step ids the web does not know are kept as given. */
  steps: (StageKey | string)[];
  actions: (DelegateAction | string)[];
  expiresAt: ISODateString | null;
  createdAt?: ISODateString;
  /** Set once the grant was taken back. */
  revokedAt?: ISODateString | null;
  /**
   * Owner, 19 Dec 2026: the steps of the grant's project marked "decided by a person only" that the
   * grant would otherwise give gate decisions on. The delegate agent may not decide them. Empty when none.
   */
  excludedPersonOnly: (StageKey | string)[];
}

/** One of an agent's latest decisions, or a decision Org Brain refused. */
export interface DelegateDecision {
  id: string;
  /** null when Org Brain sent no time: shown as unknown, never as 1 January 1970. */
  at: ISODateString | null;
  project: { id: ProjectId; name: string } | null;
  step: StageKey | string | null;
  action: DelegateAction | string | null;
  refused: boolean;
  /** Org Brain's reason for a refusal, shown as returned. */
  reason?: string;
}

export interface DelegateAgent {
  id: string;
  name: string;
  /** Who registered it; the person its decisions count as. */
  owner: { id: UserId; name: string } | null;
  disabled: boolean;
  createdAt?: ISODateString;
  grants: DelegateGrant[];
  /** The latest decisions and refusals, newest first (Org Brain sends up to 20). */
  decisions: DelegateDecision[];
}

/**
 * A new grant always names its actions (owner, 19 Dec 2026): there is no "everything" grant. The form's
 * "Select all" ticks every action Org Brain says the person may delegate (DelegableOption).
 */
export interface DelegateGrantInput {
  /** A project id, or "new" for every project started from now on. */
  project: ProjectId | "new";
  /** Empty for every step. */
  steps: StageKey[];
  /** Known actions, or an action Org Brain offered that this app has no words for yet (shown as named). */
  actions: (DelegateAction | string)[];
  expiresAt: ISODateString;
}

/**
 * What the person may delegate to their own delegate agent, from
 * `GET /web/agents/:agentId/delegable` (owner, 19 Dec 2026): one entry per action, and with a project and
 * named steps one per action on each step. Unknown is a value: an entry without `eligible: true` is
 * not eligible, and its reason is kept as Org Brain sent it (null when it sent none).
 */
export interface DelegableOption {
  action: DelegateAction | string;
  /** The step this entry is about; null when the entry is not about one step. */
  step: StageKey | string | null;
  eligible: boolean;
  reason: string | null;
}

/** The scope a "what may I delegate" read is about: a project (or "new") and its steps (empty: every step). */
export interface DelegableScope {
  project: ProjectId | "new";
  steps: StageKey[];
}

/**
 * The organization's stop switch for delegate agents (owner, 19 Dec 2026; org-brain GLOSSARY.md).
 * `GET /web/orgs/:orgId/delegation`. "unknown" when Org Brain did not say whether they are paused:
 * never read as running.
 */
export type DelegationState = "paused" | "active" | "unknown";
export interface DelegationPause {
  organization: { id: OrganizationId; name: string } | null;
  state: DelegationState;
  /** Who last switched it, and when; null when Org Brain sent none. */
  by: { id: UserId; name: string | null } | null;
  at: ISODateString | null;
  /** May this person switch it (an organization admin, or the platform owner). Missing means no. */
  mayChange: boolean;
}

/**
 * A project's steps marked "decided by a person only" (owner, 19 Dec 2026; org-brain GLOSSARY.md).
 * `known: false` when Org Brain's answer had no list: which steps are marked is then unknown,
 * never "none".
 */
export interface PersonOnlySteps {
  project: ProjectId;
  steps: (StageKey | string)[];
  known: boolean;
  /** May this person mark and unmark steps (whoever may change the project's approvers). Missing means no. */
  mayChange: boolean;
}

/** A key is returned once, when the agent is registered or a new key is issued, and never again. */
export interface DelegateKey {
  key: string;
}

/**
 * Platform agents: the named AI workers that build and run Org Brain itself
 * (org-brain GLOSSARY.md). Not the delegate agents an organization registers.
 * From `GET /web/platform-agents` (web-api.md §10).
 */
export type PlatformAgentState = "working" | "idle" | "silent" | "no_session";

export interface PlatformAgent {
  name: string;
  role: string | null;
  state: PlatformAgentState;
  /** The task it has claimed; null unless `state` is "working". */
  task: { id: string; title: string; url: string | null; since: ISODateString } | null;
  /** Its latest progress note on that task. */
  note: { text: string; at: ISODateString } | null;
  lastFinished: { title: string; at: ISODateString } | null;
  /** Since when it has had nothing claimed (idle) or has been gone (silent, no_session). */
  since: ISODateString | null;
  /** Tasks waiting in its queue, and tasks it put on hold. */
  waiting: number;
  onHold: number;
}

// ---------------------------------------------------------------------------
// Goals (first release step 4): the company's goals and the evidence each needs. Platform owners only.
// ---------------------------------------------------------------------------

export type GoalKind = "capability" | "deliverable" | "outcome";
export type EvidenceType = "run_result" | "artifact" | "human_judgment";
export type EvidenceState = "nothing_yet" | "produced" | "verified" | "rejected";

export interface GoalJudgment {
  verdict: "verified" | "rejected";
  note: string | null;
  at: ISODateString;
  by: string;
}

export interface GoalEvidence {
  position: number;
  statement: string;
  type: EvidenceType;
  /** Who is to produce it, e.g. "Mei". */
  producedBy: string | null;
  /** Who checks it, e.g. "owner". */
  checkedBy: string | null;
  state: EvidenceState;
  produced: { at: ISODateString; by: string; url: string | null; summary: string; eventId: string } | null;
  judgment: GoalJudgment | null;
}

export interface Goal {
  /** "goal-3" */
  key: string;
  number: number;
  name: string;
  kind: GoalKind;
  /** Free text, e.g. "Before Fri 18 Dec · 15:00". */
  deadline: string | null;
  verified: number;
  total: number;
  evidence: GoalEvidence[];
}

/** From GET /web/goals. */
export interface GoalsReport {
  goals: Goal[];
  /** False when Org Brain cannot read the agent bus, so evidence may be behind. */
  busConnected: boolean;
}

/** A message the owner sent a platform agent from the Platform agents page (first release step 3). */
export interface PlatformAgentMessage {
  id: string;
  /** The platform agent's name, e.g. "pia". */
  agent: string;
  text: string;
  sentAt: ISODateString;
}

export interface PlatformAgentsReport {
  updatedAt: ISODateString;
  agents: PlatformAgent[];
  /** Tasks on hold that wait for the owner. */
  needsYou: { id: string; title: string; url: string | null; agent: string; since: ISODateString | null; reason: string }[];
  /** Tasks in a queue that no session has taken. */
  unclaimed: { count: number; oldestAt: ISODateString | null };
}

// ---------------------------------------------------------------------------
// Spend (#142): what the company pays each vendor. Platform owners only.
// ---------------------------------------------------------------------------

/** A day in the billing calendar, `YYYY-MM-DD`. */
export type BillingDate = string;

export interface SpendForecastBound {
  amount: number;
  /** The assumption behind it, e.g. "7-day average holds". */
  rule: string;
}

export interface SpendVendorDay {
  date: BillingDate;
  total: number;
  byService?: Record<string, number>;
}

export interface SpendVendor {
  id: string;
  name: string;
  connected: boolean;
  spent?: number;
  /** 0 to 1. */
  share?: number;
  credit?: { included: number; usedUpOn: BillingDate | null } | null;
  daily?: SpendVendorDay[];
  estimated?: boolean;
  /** Neon (org-brain #634): what the period used, at Launch list prices. */
  usage?: { computeHours: number; storageGbMonth: number; transferGb: number; transferIncludedGbPerProject: number };
  /** Neon (org-brain #634): the spend split by database project. */
  projects?: { id: string; name: string; spent: number; transferGb: number }[];
}

/** From `GET /web/spend` (org-brain-ui #142). All amounts in US dollars. */
export interface SpendReport {
  updatedAt: ISODateString;
  period: { start: BillingDate; end: BillingDate; today: BillingDate };
  budget: number | null;
  total: {
    spent: number;
    forecast: { low: SpendForecastBound; high: SpendForecastBound };
    average10d: number;
    yesterday: number;
    /** The 10 days before yesterday, oldest first. */
    previous10: { date: BillingDate; amount: number }[];
    /** Daily-spend percentiles over the last `days` days (org-brain #637). */
    percentiles?: { days: number; from: BillingDate; to: BillingDate; p75: number; p90: number };
  };
  daily: { date: BillingDate; total: number; estimated: boolean }[];
  vendors: SpendVendor[];
  changes: { date: BillingDate; vendorId: string; text: string; amount: number | null }[];
  sources: { vendorId: string; source: string; estimated: boolean }[];
}

/**
 * The Report page (owner, 15 Dec 2026; Figma "R2 · Goal-first"): the owner's
 * goals, what needs the owner, and where model spend went.
 * From `GET /web/report` (org-brain lib/web-report.mjs). Platform owners only.
 */
export type ReportGoalStatusKind = "waits_owner" | "waits_agent" | "idle" | "moving" | "done" | "unknown";

export interface ReportGoal {
  id: string;
  name: string;
  priority: "P1" | "P2" | "P3" | null;
  deadline: string | null;
  /** Tasks closed out of all tasks for the goal (GitHub, at the reading's time). */
  closed: number;
  total: number;
  status: { kind: ReportGoalStatusKind | string; text: string };
  lastActivityAt: ISODateString | null;
  open: { ref: string; title: string; url: string | null }[];
}

export interface ReportSpendEntry {
  agent: string;
  calls: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  costUsd: number;
  pricedCalls: number;
}

export interface ReportSpendGroup {
  /** A phase agent, or "shared" for subagents that two phase agents use. */
  agent: string;
  costUsd: number;
  ownUsd: number;
  subagentUsd: number;
  calls: number;
  own?: ReportSpendEntry;
  subagents: ReportSpendEntry[];
}

export interface ReportView {
  updatedAt: ISODateString;
  since: ISODateString;
  until: ISODateString;
  /** Null when the agent bus can't be read: unknown, not "nothing". */
  needsYou: PlatformAgentsReport["needsYou"] | null;
  platformAgents: { states: Record<PlatformAgentState, number>; unclaimed: PlatformAgentsReport["unclaimed"] } | null;
  goals: { takenAt: ISODateString | null; active: ReportGoal[]; done: ReportGoal[] };
  spend: {
    totalUsd: number;
    calls: number;
    subagentUsd: number;
    subagentShare: number;
    byPhaseAgent: ReportSpendGroup[];
    drivers: { agent: string; costUsd: number; calls: number; inputTokens: number; cachedTokens: number }[];
    notCounted: string[];
  };
}

// ---------------------------------------------------------------------------
// Decisions (first release step 5)
// ---------------------------------------------------------------------------

export type DecisionType = "authority" | "acceptance" | "recovery" | "people" | "product" | "method" | "resources";

/** holds: still in force; did-not-take: it was recorded but nothing came of it; no-longer-holds: taken back or replaced. */
export type DecisionMark = "holds" | "did-not-take" | "no-longer-holds";

export interface DecisionEntry {
  id: string;
  at: ISODateString;
  /** YYYY-MM-DD in Bangkok time. */
  day: string;
  /** Written by Org Brain; shown as is. */
  text: string;
  type: DecisionType;
  scope: { kind: "project" | "new-projects" | "organization"; projectKey: string | null; name: string | null };
  by: { kind: "you" | "delegate-agent" | "claude-code" | "person"; name: string | null };
  effect: { used: number; approved: number; sentBack: number; rejected: number; answered: number; lastUsedAt: ISODateString | null } | null;
  mark: DecisionMark;
  withoutYou: boolean;
}

/** From GET /web/orgs/:orgId/decisions (organization admins only). Newest first. */
export interface DecisionsReport {
  organization: { id: OrganizationId; name: string };
  since: ISODateString;
  until: ISODateString;
  /** The earliest date Org Brain has decisions for. */
  dataSince: ISODateString | null;
  decisions: DecisionEntry[];
}
