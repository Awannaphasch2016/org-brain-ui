/**
 * WeWebPlus frontend service contracts.
 *
 * UI components depend ONLY on these interfaces. Two families of adapters
 * implement them:
 *   - src/services/mock/*  — stateful browser-side simulation (development)
 *   - src/services/http/*  — real backend clients (production target)
 *
 * All methods are async. Failures are reported by throwing `ServiceError`
 * (see ./errors.ts) with code validation | permission | not_found | conflict |
 * unavailable. Subscriptions return an unsubscribe function.
 */
import type {
  AttentionItem,
  CodeFile,
  CodeTreeNode,
  CostRange,
  CostReport,
  ConnectionState,
  ConversationEvent,
  CreateProjectInput,
  CurrentSession,
  DeliverableStructure,
  DocumentContent,
  DocumentId,
  DocumentSummary,
  DuplicateStrategy,
  GitHubConnection,
  GitHubRepository,
  HandoffRecord,
  InputFileContent,
  InputNode,
  InputNodeId,
  InvitationAcceptance,
  InvitationLink,
  JobRole,
  Message,
  OrganizationId,
  PreviewInfo,
  PreviewTarget,
  Project,
  ProjectAccess,
  ProjectId,
  ProjectMember,
  ProjectSummary,
  Question,
  QuestionDraft,
  QuestionId,
  RepositoryRole,
  RepositoryValidation,
  Review,
  ReviewId,
  ReviewerContext,
  Role,
  SaveDocumentInput,
  SlackSignInLinksResult,
  StageKey,
  StageView,
  StagedInputNode,
  SubmitAnswerInput,
  UploadInputFile,
  User,
} from "@/domain/types";

export type Unsubscribe = () => void;

export interface ProjectService {
  list(): Promise<ProjectSummary[]>;
  get(projectId: ProjectId): Promise<Project>;
  create(input: CreateProjectInput): Promise<Project>;
  /** Permanently cancel an unfinished project. Irreversible. */
  cancel(projectId: ProjectId): Promise<Project>;
  /** Records access for "most recently accessed" sidebar ordering. */
  recordAccess(projectId: ProjectId): Promise<void>;
  /** Fires when the list of projects or their summaries change. */
  subscribeList(listener: () => void): Unsubscribe;
}

export interface MembershipService {
  getSession(): Promise<CurrentSession>;
  listOrganizationUsers(): Promise<User[]>;
  listRoles(): Promise<Role[]>;
  listMembers(projectId: ProjectId): Promise<ProjectMember[]>;
  /** Backend-computed capabilities for the current user in a project. */
  getAccess(projectId: ProjectId): Promise<ProjectAccess>;
}

export interface InvitationService {
  /**
   * Accept an invitation or sign-in link for the signed-in user. Throws
   * ServiceError("conflict", …, { reason: "invitation_closed" }) when the link
   * was used, has expired, or is for someone else.
   */
  accept(token: string, name?: string): Promise<InvitationAcceptance>;
  /** Admins only (`org.manage`): an open link for someone new. */
  createLink(organizationId: OrganizationId, jobRole?: JobRole): Promise<InvitationLink>;
  /** Admins only (`org.manage`): sends every Slack member their personal sign-in link. */
  sendSlackSignInLinks(organizationId: OrganizationId): Promise<SlackSignInLinksResult>;
}

export interface StageService {
  list(projectId: ProjectId): Promise<StageView[]>;
  get(projectId: ProjectId, stage: StageKey): Promise<StageView>;
}

export interface ConversationService {
  listMessages(projectId: ProjectId, stage: StageKey): Promise<Message[]>;
  /** Project-scoped live event stream (messages, questions, stage, files…). */
  subscribe(projectId: ProjectId, listener: (event: ConversationEvent) => void): Unsubscribe;
}

export interface QuestionService {
  get(questionId: QuestionId): Promise<Question>;
  listForStage(projectId: ProjectId, stage: StageKey): Promise<Question[]>;
  submitAnswer(questionId: QuestionId, input: SubmitAnswerInput): Promise<Question>;
  /** Personal, per-user draft. */
  getDraft(questionId: QuestionId): Promise<QuestionDraft | null>;
  saveDraft(questionId: QuestionId, draft: Omit<QuestionDraft, "savedAt">): Promise<void>;
  clearDraft(questionId: QuestionId): Promise<void>;
}

/**
 * One idempotency key per decision press (D8). A repeated key returns the
 * earlier result instead of recording the decision twice.
 */
export interface DecisionOptions {
  idempotencyKey?: string;
}

/**
 * Decisions on a card that is no longer open are refused with conflict reason
 * `card_closed` (decided, or closed) or `card_replaced` (a newer card replaced
 * it), with `newestCardId` when there is a newer card to use.
 */
export interface ApprovalService {
  get(reviewId: ReviewId): Promise<Review>;
  listForStage(projectId: ProjectId, stage: StageKey): Promise<Review[]>;
  getReviewerContext(reviewId: ReviewId): Promise<ReviewerContext>;
  /** Refused with conflict (reason `not_ready`) while checks run, a check failed or open items are due. */
  approve(reviewId: ReviewId, options?: DecisionOptions): Promise<Review>;
  /** Sends the step back to the AI (reason required); a new review round follows. */
  requestRevision(reviewId: ReviewId, reason: string, options?: DecisionOptions): Promise<Review>;
  /** Terminal: closes the pull request and stops the project (reason required). Nothing is merged. Not on the Project plan card. */
  reject(reviewId: ReviewId, reason: string, options?: DecisionOptions): Promise<Review>;
  /** Project plan card only (in place of Reject): closes the draft without stopping the project; the AI drafts the plan again. */
  rejectDraft(reviewId: ReviewId, reason?: string, options?: DecisionOptions): Promise<Review>;
}

export interface DocumentService {
  getStructure(projectId: ProjectId): Promise<DeliverableStructure>;
  list(projectId: ProjectId): Promise<DocumentSummary[]>;
  get(projectId: ProjectId, documentId: DocumentId): Promise<DocumentContent>;
  save(projectId: ProjectId, documentId: DocumentId, input: SaveDocumentInput): Promise<DocumentContent>;
  download(projectId: ProjectId, documentId: DocumentId): Promise<{ filename: string; blob: Blob }>;
}

export interface ProjectInputService {
  list(projectId: ProjectId): Promise<InputNode[]>;
  get(projectId: ProjectId, nodeId: InputNodeId): Promise<InputFileContent>;
  createFolder(projectId: ProjectId, parentId: InputNodeId | null, name: string): Promise<InputNode>;
  /**
   * Upload files. Throws ServiceError("conflict", …, { conflictId }) when a
   * file with the same name exists and no strategy was given.
   */
  upload(
    projectId: ProjectId,
    parentId: InputNodeId | null,
    files: UploadInputFile[],
    strategy?: DuplicateStrategy,
  ): Promise<InputNode[]>;
  /** Upload into the root-level "Human Answer Attachments" folder. */
  uploadAnswerAttachment(projectId: ProjectId, file: UploadInputFile): Promise<InputNode>;
  rename(projectId: ProjectId, nodeId: InputNodeId, name: string): Promise<InputNode>;
  move(projectId: ProjectId, nodeId: InputNodeId, newParentId: InputNodeId | null): Promise<InputNode>;
  /** Deleting a folder removes its contents. */
  remove(projectId: ProjectId, nodeId: InputNodeId): Promise<void>;
  replaceFile(projectId: ProjectId, nodeId: InputNodeId, file: UploadInputFile): Promise<InputNode>;
  saveText(projectId: ProjectId, nodeId: InputNodeId, text: string): Promise<InputNode>;
  download(projectId: ProjectId, nodeId: InputNodeId): Promise<{ filename: string; blob: Blob }>;
  /** Setup only: one-time AI organization of loose files into a proposed tree. */
  proposeOrganization(files: StagedInputNode[]): Promise<StagedInputNode[]>;
}

export interface PreviewService {
  get(projectId: ProjectId, target: PreviewTarget): Promise<PreviewInfo>;
}

export interface CodeService {
  getTree(projectId: ProjectId): Promise<CodeTreeNode[]>;
  getFile(projectId: ProjectId, path: string): Promise<CodeFile>;
}

export interface GitHubIntegrationService {
  getConnection(): Promise<GitHubConnection>;
  /** Starts GitHub App authorization. Mock adapter simulates success. */
  connect(): Promise<GitHubConnection>;
  listRepositories(): Promise<GitHubRepository[]>;
  createRepository(name: string): Promise<GitHubRepository>;
  validateRepository(
    repositoryId: string,
    role: RepositoryRole,
    applicationRepositoryName?: string,
  ): Promise<RepositoryValidation>;
}

export interface HandoffService {
  get(projectId: ProjectId): Promise<HandoffRecord>;
}

export interface AttentionService {
  list(): Promise<AttentionItem[]>;
  subscribe(listener: () => void): Unsubscribe;
}

/** Admins only (`org.manage`): the ISO workflow cost dashboard's figures. Real data only: the mock answers with an empty report. */
export interface CostService {
  get(organizationId: OrganizationId, range?: CostRange): Promise<CostReport>;
}

export interface SystemService {
  getConnectionState(): ConnectionState;
  subscribeConnection(listener: (state: ConnectionState) => void): Unsubscribe;
}

export type Locale = "en" | "th";

export interface LocalizationService {
  getLocale(): Locale;
  setLocale(locale: Locale): void;
  supportedLocales(): Locale[];
}

export interface WeWebPlusServices {
  adapter: "mock" | "http";
  projects: ProjectService;
  membership: MembershipService;
  invitations: InvitationService;
  stages: StageService;
  conversation: ConversationService;
  questions: QuestionService;
  approvals: ApprovalService;
  documents: DocumentService;
  inputs: ProjectInputService;
  previews: PreviewService;
  code: CodeService;
  github: GitHubIntegrationService;
  handoff: HandoffService;
  attention: AttentionService;
  costs: CostService;
  system: SystemService;
  localization: LocalizationService;
}
