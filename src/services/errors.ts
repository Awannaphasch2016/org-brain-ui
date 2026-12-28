/**
 * Errors every service adapter (mock or real) must use, so UI components can
 * handle failures uniformly without knowing which adapter is active.
 */
export type ServiceErrorCode =
  | "validation" // input rejected; see fieldErrors
  | "unauthenticated" // not signed in, or the sign-in expired (HTTP 401): sign in again
  | "permission" // signed in, but lacks the capability for this operation (HTTP 403)
  | "not_found" // target does not exist or is not visible to the caller
  | "conflict" // e.g. duplicate file name, stale document version, locked file
  | "unavailable"; // backend unreachable

/** What a ServiceError can carry besides its code and message. */
export interface ServiceErrorDetails {
  fieldErrors?: Record<string, string>;
  /** For conflict: id of the conflicting entity. */
  conflictId?: string;
  /**
   * Machine-readable reason from the backend, e.g. not_ready, card_closed,
   * card_replaced, slack_account_needed, no_thread,
   * reply_blocked_by_card, file_type, file_size, file_count.
   */
  reason?: string;
  /** With card_replaced: the newest card for the same step. */
  newestCardId?: string;
  /** Replies (D4): the files refused, each with its reason (file_type, file_size, file_count). */
  files?: { name: string; reason: string }[];
  /** Setup (TR-SU-26): with reason name_taken, a free name the server suggests instead. */
  suggestedName?: string;
  /** D6: the member whose ticks were refused, and the steps left with no approver. */
  userId?: string;
  stages?: string[];
  /** Approvals (CD-050): the step a reason_required or card_waiting answer is about (a web step key). */
  step?: string;
  /** Org Brain's own `error.code`, when its body had one. A 404 without it is a route Org Brain does not serve. */
  backendCode?: string;
}

// Fields are declared one by one, not as constructor parameter properties, so Node can run this file in tests.
export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  readonly details?: ServiceErrorDetails;
  constructor(code: ServiceErrorCode, message: string, details?: ServiceErrorDetails) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.details = details;
  }
}

export function isServiceError(e: unknown, code?: ServiceErrorCode): e is ServiceError {
  return e instanceof ServiceError && (code === undefined || e.code === code);
}

export function hasErrorReason(e: unknown, reason: string): e is ServiceError {
  return e instanceof ServiceError && e.details?.reason === reason;
}
