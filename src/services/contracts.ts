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
import type { PlaygroundBudget, PlaygroundCatalog, PlaygroundRun, PlaygroundStart } from "@/domain/playground";
import type { AccountKey } from "@/domain/account-keys";
import type {
  AgentRun,
  AttentionItem,
  WaitingItem,
  OrganizationMember,
  GoalJudgment,
  GoalsReport,
  DecisionsReport,
  PlatformAgentMessage,
  PlatformAgentsReport,
  SpendReport,
  ReportView,
  CodeFile,
  CodeTreeNode,
  CostRange,
  CostReport,
  InfraCostReport,
  ConnectionState,
  ConversationEvent,
  ApprovalsInput,
  CreateProjectInput,
  SetupConnections,
  CurrentSession,
  DelegableOption,
  DelegableScope,
  DelegateAgent,
  DelegateGrant,
  DelegateGrantInput,
  DelegateKey,
  DelegationPause,
  DeliverableStructure,
  DocumentContent,
  DocumentId,
  DocumentSummary,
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
  PersonOnlySteps,
  UserId,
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
  ReplyInput,
  RepositoryRole,
  RepositoryValidation,
  Review,
  ReviewId,
  ReviewerContext,
  Role,
  RunCheckResult,
  RunId,
  SaveDocumentInput,
  SlackSignInLinksResult,
  StageKey,
  StageView,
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
  /**
   * D6 (#24): set who approves each step and each step's policy. Needs project.manage. A card
   * already waiting follows the change (only approvals from people still named count) but is
   * never decided by it: the next Approve by a named approver finishes it.
   */
  updateApprovals(projectId: ProjectId, input: ApprovalsInput): Promise<Project>;
  /** Records access for "most recently accessed" sidebar ordering. */
  recordAccess(projectId: ProjectId): Promise<void>;
  /** Fires when the list of projects or their summaries change. */
  subscribeList(listener: () => void): Unsubscribe;
}

/** Setup (web-api §6): what must be connected before a project can be made. */
export interface SetupService {
  checkConnections(): Promise<SetupConnections>;
}

export interface MembershipService {
  getSession(): Promise<CurrentSession>;
  listOrganizationUsers(): Promise<User[]>;
  listRoles(): Promise<Role[]>;
  listMembers(projectId: ProjectId): Promise<ProjectMember[]>;
  /** Backend-computed capabilities for the current user in a project. */
  getAccess(projectId: ProjectId): Promise<ProjectAccess>;
  /** Work in another of the person's organizations from the next page load (real data only; #95). */
  chooseOrganization?(organizationId: string): void;
  /** The signed-in person sets their own name and email in Org Brain (PUT /web/me, org-brain #656). */
  updateProfile?(profile: { displayName?: string; email?: string }): Promise<void>;
}

/** Organization admins only (`org.manage`). The last admin can't be removed or demoted: ServiceError("conflict", …, { reason: "last_admin" }). */
export interface OrganizationMemberService {
  list(organizationId: OrganizationId): Promise<OrganizationMember[]>;
  update(organizationId: OrganizationId, userId: UserId, change: { jobRole?: JobRole | null; admin?: boolean }): Promise<OrganizationMember>;
  remove(organizationId: OrganizationId, userId: UserId): Promise<void>;
}

/** Agent Playground (#209): platform owners only (403 → hide the page). */
export interface PlaygroundService {
  catalog(): Promise<PlaygroundCatalog>;
  runs(ids?: string[]): Promise<{ runs: PlaygroundRun[]; budget: PlaygroundBudget }>;
  start(body: PlaygroundStart): Promise<{ run: PlaygroundRun; budget: PlaygroundBudget }>;
}

/** Account keys (#226, Org Brain CD-073): the signed-in person's own keys for the `ob` command line. */
export interface AccountKeyService {
  /** Newest first; never a secret. */
  list(): Promise<AccountKey[]>;
  /** The secret is in this answer only. */
  create(input: { name: string; expiresAt?: string }): Promise<{ key: AccountKey; secret: string }>;
  revoke(keyId: string): Promise<AccountKey>;
  /** CD-076: a new key with the same name; the old one works 24 more hours. The secret is in this answer only. */
  roll(keyId: string): Promise<{ key: AccountKey; replaces: string; secret: string }>;
}

export interface InvitationService {
  /**
   * Accept an invitation or sign-in link for the signed-in user. Throws
   * ServiceError("conflict", …, { reason: "invitation_closed" }) when the link
   * was used, has expired, or is for someone else.
   */
  accept(token: string, name?: string, email?: string): Promise<InvitationAcceptance>;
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

/**
 * Agent runs (D3). The run's state arrives through `getCurrent` and the
 * `run.updated` event; Check now and Try again need the `run.continue`
 * capability. Both are refused with conflict (reason `run_changed`) when the
 * run is no longer the step's current run, and Try again also when the run has
 * not failed or stopped before starting. Org Brain may refuse Try again with
 * conflict `not_started` and a message, which the UI shows as given.
 */
export interface RunService {
  /** The latest agent run of the project's current step, or null when there is none. */
  getCurrent(projectId: ProjectId): Promise<AgentRun | null>;
  /** "Check now" on a run that may have stopped: resumes it, or reports that it is still running. */
  checkNow(runId: RunId): Promise<RunCheckResult>;
  /** "Try again" on a failed run, or one that stopped before starting: the agent continues in a new run. */
  retry(runId: RunId): Promise<void>;
}

/**
 * Replies to the agent in the current step's conversation, with files (D4).
 * Requires `run.reply`. The reply appears in the conversation as the member's
 * message with its files; a reply to a run that may have stopped, failed or
 * replied without a card continues it (Slack's "continue").
 *
 * Refusals:
 * - conflict, reason `reply_blocked_by_card`: an approval card waits on this
 *   step; the message was not passed to the agent (the composer is off then;
 *   this is the server's backstop).
 * - conflict, reason `not_started` with a message: the agent could not be started.
 * - validation, reason `file_type` | `file_size` | `file_count`, with
 *   `details.files` naming each refused file; or `fieldErrors.text: required`.
 */
export interface ReplyService {
  send(projectId: ProjectId, input: ReplyInput): Promise<void>;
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
  /** Upload into the root-level "Human Answer Attachments" folder. */
  uploadAnswerAttachment(projectId: ProjectId, file: UploadInputFile): Promise<InputNode>;
  replaceFile(projectId: ProjectId, nodeId: InputNodeId, file: UploadInputFile): Promise<InputNode>;
  saveText(projectId: ProjectId, nodeId: InputNodeId, text: string): Promise<InputNode>;
  download(projectId: ProjectId, nodeId: InputNodeId): Promise<{ filename: string; blob: Blob }>;
}

export interface PreviewService {
  /** buildId: a specific verified build; omitted, the newest one. */
  get(projectId: ProjectId, target: PreviewTarget, buildId?: string): Promise<PreviewInfo>;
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

/**
 * Waiting on you (first release step 2): what waits on the signed-in person in
 * every organization they belong to. A question is answered here, as a reply to
 * its project's phase agent in the item's organization; an approval opens its card.
 */
export interface WaitingService {
  list(): Promise<WaitingItem[]>;
  subscribe(listener: () => void): Unsubscribe;
  answer(item: WaitingItem, text: string): Promise<void>;
}

/** Admins only (`org.manage`): the ISO workflow cost dashboard's figures. Real data only: the mock answers with an empty report. */
/** Who the Costs page is for, from Org Brain's own session (`GET /web/me`). */
export interface CostScope {
  organizationId: OrganizationId;
  organizationName: string;
  /** The org.manage capability: only admins may see costs. */
  canView: boolean;
  /** Every organization the user belongs to, for choosing which one's costs to see. */
  organizations: { id: OrganizationId; name: string }[];
}

export interface CostService {
  get(organizationId: OrganizationId, range?: CostRange): Promise<CostReport>;
  /**
   * Present when costs come from Org Brain while the rest of the app is on the mock
   * (NEXT_PUBLIC_WEWEBPLUS_HTTP_SERVICES=costs): the mock session's organization does
   * not exist in Org Brain, so the page asks Org Brain which organization it is for.
   */
  scope?(organizationId?: OrganizationId): Promise<CostScope>;
  /**
   * This organization's allocated share of the Vercel bill (Infrastructure tab).
   * Only Org Brain has it: the mock leaves it out, and the tab says so instead of
   * showing made-up figures.
   */
  infra?(organizationId: OrganizationId, range?: CostRange): Promise<InfraCostReport>;
}

/**
 * Delegate agents (#129): AI agents a person registered and gave some of their own
 * gate decisions to. Every member manages their own; `list` returns only the
 * caller's, or every member's for an admin. Refusals (403 and others) arrive as
 * ServiceError with Org Brain's message, which the page shows as returned.
 */
export interface DelegateAgentService {
  list(): Promise<DelegateAgent[]>;
  /** The key is returned here once and never again. */
  register(name: string): Promise<{ agent: DelegateAgent; key: string }>;
  /** A new key for the agent, returned once. */
  newKey(agentId: string): Promise<DelegateKey>;
  /**
   * What the person may delegate to their own delegate agent on this scope (owner, 19 Dec 2026): each
   * action, per named step, eligible or not with Org Brain's reason. The grant form's "Select all" ticks
   * the eligible ones.
   */
  delegable(agentId: string, scope: DelegableScope): Promise<DelegableOption[]>;
  grant(agentId: string, input: DelegateGrantInput): Promise<DelegateGrant>;
  revoke(grantId: string): Promise<void>;
  /** Permanent: the agent can decide nothing more and its keys stop working. */
  disable(agentId: string): Promise<void>;
}

/**
 * Two controls over delegate agents that only take authority away (owner, 19 Dec 2026; org-brain
 * lib/delegation-controls.mjs). Refusals arrive as ServiceError with Org Brain's message.
 */
export interface DelegationControlService {
  /** The organization's stop switch: any member may read it. */
  pause(organizationId: OrganizationId): Promise<DelegationPause>;
  /** Pause or resume every delegate agent of the organization (organization admins, the platform owner). */
  setPaused(organizationId: OrganizationId, paused: boolean): Promise<DelegationPause>;
  /** The project's steps marked "decided by a person only". */
  personOnly(projectId: ProjectId): Promise<PersonOnlySteps>;
  /** Mark or unmark one step (whoever may change the project's approvers). */
  setPersonOnly(projectId: ProjectId, step: StageKey, personOnly: boolean): Promise<PersonOnlySteps>;
}

/** Which platform agents are alive and what each is working on (every signed-in person). */
export interface PlatformAgentService {
  get(): Promise<PlatformAgentsReport>;
  /**
   * Message a platform agent on the agent bus; it reads it as the platform owner's own words.
   * Platform owners only (`permission` otherwise). `not_found`: no active platform agent by that name;
   * `unavailable`: the bus is not connected.
   */
  message(name: string, text: string): Promise<PlatformAgentMessage>;
}

/** The company's vendor spend (#142). Platform owners only: anyone else gets `permission`. */
export interface SpendService {
  get(): Promise<SpendReport>;
}

/** Read-only: the owner's Report page (platform owners only). */
/**
 * The company's goals and their evidence (first release step 4). Platform owners only (`permission` otherwise).
 * `judge` records the owner's judgment of one piece of evidence; a rejection needs a note (`validation`).
 */
export interface GoalService {
  list(): Promise<GoalsReport>;
  judge(goalKey: string, position: number, verdict: GoalJudgment["verdict"], note?: string): Promise<GoalJudgment>;
}

/** The organization's decision log (first release step 5). Organization admins only (`permission` otherwise). */
export interface DecisionService {
  list(organizationId: OrganizationId, range?: { since?: string; until?: string }): Promise<DecisionsReport>;
}

export interface ReportService {
  get(range?: { since?: string; until?: string }): Promise<ReportView>;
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
  /** Services served by Org Brain while `adapter` is "mock" (see services/index.ts). */
  live?: readonly ("costs" | "platformAgents" | "spend" | "report")[];
  projects: ProjectService;
  setup: SetupService;
  membership: MembershipService;
  invitations: InvitationService;
  orgMembers: OrganizationMemberService;
  playground: PlaygroundService;
  accountKeys: AccountKeyService;
  stages: StageService;
  conversation: ConversationService;
  questions: QuestionService;
  approvals: ApprovalService;
  runs: RunService;
  replies: ReplyService;
  documents: DocumentService;
  inputs: ProjectInputService;
  previews: PreviewService;
  code: CodeService;
  github: GitHubIntegrationService;
  handoff: HandoffService;
  attention: AttentionService;
  waiting: WaitingService;
  costs: CostService;
  delegates: DelegateAgentService;
  delegationControls: DelegationControlService;
  platformAgents: PlatformAgentService;
  spend: SpendService;
  report: ReportService;
  goals: GoalService;
  decisions: DecisionService;
  system: SystemService;
  localization: LocalizationService;
}
