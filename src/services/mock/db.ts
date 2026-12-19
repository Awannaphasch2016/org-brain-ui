/**
 * MOCK ONLY — centralized browser persistence for the simulated backend.
 *
 * The whole simulated backend state lives in one JSON document stored in
 * localStorage. Writes are throttled. Other tabs pick up changes through the
 * `storage` event. Nothing here is imported by UI components.
 */
import {
  STAGE_KEYS,
  type AgentRun,
  type Capability,
  type CodeFile,
  type DelegateAgent,
  type ConversationEvent,
  type DocumentContent,
  type GitHubRepository,
  type HandoffRecord,
  type InputNode,
  type Message,
  type Organization,
  type Project,
  type ProjectId,
  type Question,
  type QuestionDraft,
  type Review,
  type Role,
  type StageKey,
  type User,
} from "@/domain/types";
import type { DesignModel } from "./design-model";
import type { EngineState } from "./engine-types";

export const STORAGE_KEY = "wewebplus.mock.v1";

/** A question plus the scenario key it was created from (backend-side, stripped from service responses). */
export interface MockQuestion extends Question {
  specKey?: string;
}

export interface MockMessage extends Message {
  /**
   * While `streaming`, the (possibly bilingual) `content` is revealed in
   * proportion to elapsed time between these two epoch-ms timestamps.
   */
  streamStartAt?: number;
  streamEndAt?: number;
}

/**
 * Stored review. The gate (canApprove, approveBlockedBy, autoFixesLeft,
 * allowsRejectDraft) is computed on read, as the server would.
 */
export type MockReview = Omit<Review, "canApprove" | "approveBlockedBy" | "autoFixesLeft" | "allowsRejectDraft"> & {
  /** Epoch ms when the simulated checks started; they finish one by one after it. */
  checksStartAt?: number;
  /** Scripted check outcomes, applied as each running check finishes. */
  finalVerification?: Review["verification"];
  /** Simulated: the first check fails when it finishes. */
  failCheck?: boolean;
  /** Automatic send-backs already used for this step when the review was created. */
  autoFixesUsed?: number;
};

/**
 * Stored agent run (D3). `paused` is set while the run is forced into
 * may_have_stopped by the development helper: "stopped" — the agent really
 * stopped (Check now starts it again); "quiet" — it was only quiet (Check now
 * reports it is still running).
 */
export interface MockRun extends AgentRun {
  paused?: "stopped" | "quiet";
}

export interface MockDocument extends DocumentContent {
  folderId: string;
}

export interface MockInputNode extends InputNode {
  text?: string | null;
  /** Small binary uploads only (data URL); large binaries keep metadata only. */
  dataUrl?: string;
  binary?: boolean;
  deleted?: boolean;
  /** Simulated ingestion completes at this epoch ms. */
  readyAt?: number;
  /** Ingestion failed after recovery; escalated to the administrator (simulated). */
  escalated?: boolean;
}

export interface MockFolder {
  id: string;
  parentId: string | null;
  name: string;
  description?: string;
  order: number;
}

export interface PreviewBuild {
  buildId: string;
  verifiedAt: string;
  model: DesignModel;
}

export interface MockDb {
  version: 10;
  organization: Organization;
  currentUserId: string;
  users: User[];
  roles: Role[];
  /** Users with the organization-level `org.manage` capability. Absent in older stored data: u_nida. */
  orgAdmins?: string[];
  /** Users whose role may start a project (`project.create`; PM by default in Slack). Absent in older stored data: everyone. */
  projectCreators?: string[];
  /** Setup's connection check (SU-01). Absent in older stored data: both connected. */
  /** Setup's connection check (mock helper setSetupConnection): false marks one failed. */
  setupConnections?: Partial<Record<"slack" | "github" | "knowledge", boolean>>;
  /** Setup's Create idempotency keys (TR-SU-24): the project each key made. */
  createKeys?: Record<string, ProjectId>;
  /** Mock helper: the next Create fails once (SU-12). */
  failNextCreate?: boolean;
  /** Invitation links made by createLink (#50): each works once, until it expires. */
  invites?: Record<string, { expiresAt: string; usedAt?: string }>;
  /** Backend-side authorization table. Never consulted by UI code. */
  roleCapabilities: Record<string, Capability[]>;
  projects: Record<ProjectId, Project>;
  messages: Record<string, MockMessage>;
  questions: Record<string, MockQuestion>;
  drafts: Record<string, QuestionDraft>;
  reviews: Record<string, MockReview>;
  documents: Record<string, MockDocument>;
  deliverableFolders: Record<ProjectId, MockFolder[]>;
  inputs: Record<string, MockInputNode>;
  github: { connected: boolean; login?: string; installationId?: string; repositories: GitHubRepository[] };
  /** application: the latest verified build; builds: every verified build, oldest first (one preview deployment per Build). */
  previews: Record<ProjectId, { application?: PreviewBuild; applicationBuilding?: boolean; builds?: PreviewBuild[] }>;
  code: Record<ProjectId, Record<string, CodeFile>>;
  handoff: Record<ProjectId, HandoffRecord>;
  engine: Record<ProjectId, EngineState>;
  /** Agent runs (D3), one or more per step; the engine state names the current one. */
  runs: Record<string, MockRun>;
  /** Decision idempotency keys (D8): the result recorded for each key, returned again on a repeat. */
  decisionKeys: Record<string, { reviewId: string; result: Review }>;
  /** Delegate agents (#129). Absent in older stored data: seeded on first read. Keys are never stored, as in Org Brain. */
  delegates?: DelegateAgent[];
  /** The organization's stop switch for delegate agents (owner, 19 Dec 2026). Absent: not paused. */
  delegationPause?: { paused: boolean; by: { id: string; name: string } | null; at: string | null };
  /** Each project's steps marked "decided by a person only" (owner, 19 Dec 2026). Absent: none. */
  personOnly?: Record<ProjectId, StageKey[]>;
  seq: number;
}

type DbListener = (event: ConversationEvent | { type: "projects.changed" } | { type: "db.reloaded" }) => void;

let db: MockDb | null = null;
let seedFactory: (() => MockDb) | null = null;
const listeners = new Set<DbListener>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function registerSeed(factory: () => MockDb) {
  seedFactory = factory;
}

function load(): MockDb {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockDb;
        if (parsed.version === 10) return parsed;
      }
    } catch {
      // Corrupt or unavailable storage: fall back to a fresh seed.
    }
  }
  if (!seedFactory) throw new Error("Mock seed not registered");
  return seedFactory();
}

export function getDb(): MockDb {
  if (!db) {
    db = load();
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (e) => {
        if (e.key === STORAGE_KEY && e.newValue) {
          try {
            db = JSON.parse(e.newValue) as MockDb;
            emit({ type: "db.reloaded" });
          } catch {
            /* ignore */
          }
        }
      });
      window.addEventListener("beforeunload", flush);
    }
  }
  return db;
}

export function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (db && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Quota exceeded — keep running in memory.
    }
  }
}

/** Mark state dirty; persisted with a short throttle. */
export function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(flush, 250);
}

export function resetDb() {
  if (!seedFactory) return;
  db = seedFactory();
  flush();
  emit({ type: "db.reloaded" });
}

export function subscribeDb(listener: DbListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emit(event: Parameters<DbListener>[0]) {
  for (const l of listeners) l(event);
}

export function nextId(prefix: string) {
  const d = getDb();
  d.seq += 1;
  return `${prefix}_${d.seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function stageIndex(stage: StageKey) {
  return STAGE_KEYS.indexOf(stage);
}
