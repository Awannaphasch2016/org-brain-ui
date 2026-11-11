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
  ConnectionState,
  ConversationEvent,
  CreateProjectInput,
  CredentialEntry,
  CredentialRequirement,
  CurrentSession,
  DeliverableStructure,
  DesignInstructionInput,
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
  Message,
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

export interface StageService {
  list(projectId: ProjectId): Promise<StageView[]>;
  get(projectId: ProjectId, stage: StageKey): Promise<StageView>;
}

export interface ConversationService {
  listMessages(projectId: ProjectId, stage: StageKey): Promise<Message[]>;
  /** Project-scoped live event stream (messages, questions, stage, files…). */
  subscribe(projectId: ProjectId, listener: (event: ConversationEvent) => void): Unsubscribe;
  /**
   * Stage 4 only: human-initiated design instruction. Returned message starts
   * with queueStatus "queued"; the backend decides when it is processed.
   */
  sendDesignInstruction(projectId: ProjectId, input: DesignInstructionInput): Promise<Message>;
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

export interface ApprovalService {
  get(reviewId: ReviewId): Promise<Review>;
  listForStage(projectId: ProjectId, stage: StageKey): Promise<Review[]>;
  getReviewerContext(reviewId: ReviewId): Promise<ReviewerContext>;
  /** Called when the reviewer opens a deliverable document. */
  recordDocumentOpened(projectId: ProjectId, documentId: DocumentId): Promise<void>;
  approve(reviewId: ReviewId): Promise<Review>;
  reject(reviewId: ReviewId, reason: string): Promise<Review>;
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

export interface CredentialService {
  list(projectId: ProjectId): Promise<CredentialEntry[]>;
  /** Credentials identified as needed by the factory (names only). */
  listRequirements(projectId: ProjectId): Promise<CredentialRequirement[]>;
  create(projectId: ProjectId, input: { name: string; description?: string; value: string }): Promise<CredentialEntry>;
  /** Write-only: replaces the secret value. Values are never returned. */
  replaceValue(projectId: ProjectId, credentialId: string, value: string): Promise<CredentialEntry>;
  remove(projectId: ProjectId, credentialId: string): Promise<void>;
}

export interface HandoffService {
  get(projectId: ProjectId): Promise<HandoffRecord>;
}

export interface AttentionService {
  list(): Promise<AttentionItem[]>;
  subscribe(listener: () => void): Unsubscribe;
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
  stages: StageService;
  conversation: ConversationService;
  questions: QuestionService;
  approvals: ApprovalService;
  documents: DocumentService;
  inputs: ProjectInputService;
  previews: PreviewService;
  code: CodeService;
  github: GitHubIntegrationService;
  credentials: CredentialService;
  handoff: HandoffService;
  attention: AttentionService;
  system: SystemService;
  localization: LocalizationService;
}
