/**
 * Errors every service adapter (mock or real) must use, so UI components can
 * handle failures uniformly without knowing which adapter is active.
 */
export type ServiceErrorCode =
  | "validation" // input rejected; see fieldErrors
  | "permission" // caller lacks the capability for this operation
  | "not_found" // target does not exist or is not visible to the caller
  | "conflict" // e.g. duplicate file name, stale document version, locked file
  | "unavailable"; // backend unreachable

export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
    public readonly details?: {
      fieldErrors?: Record<string, string>;
      /** For conflict: id of the conflicting entity. */
      conflictId?: string;
      /** Machine-readable refusal reason from the backend, e.g. "invitation_closed". */
      reason?: string;
    },
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export function isServiceError(e: unknown, code?: ServiceErrorCode): e is ServiceError {
  return e instanceof ServiceError && (code === undefined || e.code === code);
}

export function hasErrorReason(e: unknown, reason: string): e is ServiceError {
  return e instanceof ServiceError && e.details?.reason === reason;
}
