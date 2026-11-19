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
export type CredentialId = string;
export type ISODateString = string;

// ---------------------------------------------------------------------------
// Organization, users and access
// ---------------------------------------------------------------------------

export interface Organization {
  id: OrganizationId;
  name: string;
}

export interface User {
  id: UserId;
  name: string;
  email: string;
  initials: string;
}

export interface Role {
  id: RoleId;
  name: string;
  description: string;
}

export interface ProjectMember {
  userId: UserId;
  roleId: RoleId;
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
  | "design.instruct"
  | "credentials.manage"
  | "settings.view";

export interface ProjectAccess {
  projectId: ProjectId;
  userId: UserId;
  roleId: RoleId;
  capabilities: Capability[];
}

export interface CurrentSession {
  organization: Organization;
  user: User;
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export const STAGE_KEYS = [
  "intake",
  "planning",
  "requirements",
  "design",
  "implementation",
  "testing",
  "uat",
  "cicd",
  "handoff",
] as const;

export type StageKey = (typeof STAGE_KEYS)[number];

export type ProjectStatus =
  | "running"
  | "waiting_for_human"
  | "in_review"
  | "finalizing"
  | "completed"
  | "failed"
  | "cancelled";

export type StageStatus = "locked" | "active" | "completed";

export interface StageState {
  key: StageKey;
  /** 1-based position in the lifecycle. */
  number: number;
  status: StageStatus;
  startedAt?: ISODateString;
  completedAt?: ISODateString;
}

export type WorkspaceTab = "preview" | "code" | "deliverables";

export interface StageView extends StageState {
  /** Right-hand workspace tabs relevant for this stage, in display order. */
  tabs: WorkspaceTab[];
  /** Whether humans may initiate prototype-editing instructions (Stage 4 only). */
  allowsDesignInstructions: boolean;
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
  approvalPolicy: ApprovalPolicy;
  stages: StageState[];
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  members: ProjectMember[];
  repositories: ProjectRepositories;
  /** Approved initial Project Inputs folder structure. */
  inputs: StagedInputNode[];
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
  | "instruction"
  | "finalization";

export type MessageAuthor = { type: "ai" } | { type: "system" } | { type: "user"; userId: UserId };

export type QueueStatus = "queued" | "processing" | "done" | "not_applied";

export interface ComponentRef {
  screenId: string;
  componentId: string;
  label: string;
  componentType: string;
}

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
  /** Stage 4 human instructions only. */
  queueStatus?: QueueStatus;
  componentRefs?: ComponentRef[];
  /** Stage 9 finalization outcome messages. */
  finalization?: FinalizationState;
}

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
  | { type: "credentials.updated"; projectId: ProjectId }
  | { type: "handoff.updated"; projectId: ProjectId };

export interface DesignInstructionInput {
  text: string;
  componentRefs: ComponentRef[];
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export type QuestionType = "free_text" | "yes_no" | "single_choice" | "multi_choice";

export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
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
  answeredAt: ISODateString;
  /** Present when produced by mock simulation of another member, never by a real user. */
  simulated?: boolean;
}

export interface Comparison {
  prototype: { screenId: string; componentId: string; label: string; excerpt: string };
  specification: { documentId: DocumentId; section: string; excerpt: string };
}

export interface Question {
  id: QuestionId;
  projectId: ProjectId;
  stage: StageKey;
  /** Groups related questions posted together (e.g. design discrepancies). */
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
  comparison?: Comparison;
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

export type ReviewStatus = "pending" | "approved" | "rejected" | "superseded";

export type VerificationOutcome = "pass" | "warning" | "fail" | "info";

export interface VerificationResult {
  id: string;
  label: string;
  outcome: VerificationOutcome;
  detail?: string;
  /** External link (e.g. GitHub Actions run) when available. */
  url?: string;
}

export interface ReviewDecision {
  userId: UserId;
  decision: "approved" | "rejected";
  reason?: string;
  decidedAt: ISODateString;
  /** Present when the decision was produced by mock simulation, never by a real user. */
  simulated?: boolean;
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

export interface Review {
  id: ReviewId;
  projectId: ProjectId;
  stage: StageKey;
  kind: "stage" | "handoff";
  round: number;
  status: ReviewStatus;
  summary: string;
  requiredDocumentIds: DocumentId[];
  verification: VerificationResult[];
  unresolvedIssues: string[];
  /** Changes since previous round, highlighted during re-review. */
  changesSinceLastRound: string[];
  changedDocumentIds: DocumentId[];
  uatScenarios?: UatScenario[];
  policy: ApprovalPolicy;
  eligibleReviewerIds: UserId[];
  decisions: ReviewDecision[];
  createdAt: ISODateString;
}

/** Per-viewer review state returned alongside a review. */
export interface ReviewerContext {
  reviewId: ReviewId;
  canDecide: boolean;
  openedDocumentIds: DocumentId[];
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

/** Client-side staged node used during project setup before approval. */
export interface StagedInputNode {
  tempId: string;
  parentTempId: string | null;
  kind: "folder" | "file";
  name: string;
  mimeType?: string;
  size?: number;
  text?: string | null;
}

export type DuplicateStrategy = "replace" | "rename";

export interface UploadInputFile {
  name: string;
  mimeType: string;
  size: number;
  text: string | null;
}


// ---------------------------------------------------------------------------
// Preview & code
// ---------------------------------------------------------------------------

export type PreviewTarget = "design" | "application";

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
// Credentials (write-only secrets)
// ---------------------------------------------------------------------------

export type CredentialTargetSystem = "github_actions" | "aws_secrets_manager";

export interface CredentialEntry {
  id: CredentialId;
  name: string;
  description?: string;
  hasValue: boolean;
  targets: { system: CredentialTargetSystem; status: "configured" | "pending" | "not_configured" }[];
  updatedAt: ISODateString;
}

export interface CredentialRequirement {
  name: string;
  purpose: string;
  satisfied: boolean;
}

// ---------------------------------------------------------------------------
// Handoff
// ---------------------------------------------------------------------------

export type FinalizationState = "not_started" | "finalizing" | "completed" | "failed";

export interface HandoffRecord {
  projectId: ProjectId;
  state: FinalizationState;
  applicationRepository: RepositoryRef;
  isoRepository: RepositoryRef;
  commitSha?: string;
  /** Only present when an actual production release already exists. */
  releaseId?: string;
  ciVerification: VerificationResult[];
  publishedAt?: ISODateString;
  completedAt?: ISODateString;
  /** Documents included in the ISO publication (PDF + DOCX each). */
  publishedDocumentIds: DocumentId[];
  /** Number of stage approvals recorded during the factory run. */
  approvalCount?: number;
  /** Guides the next team needs, for the handoff summary. */
  guides?: { kind: "setup" | "infrastructure" | "release"; documentId: DocumentId }[];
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

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

export type ConnectionState = "online" | "unavailable";
