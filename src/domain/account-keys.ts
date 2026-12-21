/**
 * Account keys (org-brain-ui #226, Org Brain CD-073, PR #723): a signed-in person mints keys that
 * let a platform agent run the `ob` command line as them, with their own permissions, in every
 * organisation they belong to. The secret is shown once, when the key is made, and never again.
 */

export type AccountKeyStatus = "active" | "expired" | "revoked";

export interface AccountKey {
  id: string;
  /** Also who the key acts as in `ob`: the platform agent's own name, such as "zoe". */
  name: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: AccountKeyStatus;
  /** Set once the key was rolled over (CD-076): the id of its replacement. It keeps working for 24 hours. */
  replacedBy?: string | null;
}

/** Lowercase letters, digits and dashes, starting with a letter (Org Brain refuses anything else). */
export const KEY_NAME = /^[a-z][a-z0-9-]*$/;
export const MAX_ACTIVE_KEYS = 20;
export const MAX_EXPIRY_DAYS = 365;
/** A live key this close to its expiry is marked "Expires soon", with Roll over suggested. */
export const EXPIRES_SOON_DAYS = 7;

/** Roll over is offered for a live key that hasn't been replaced yet. */
export const canRoll = (k: AccountKey) => k.status === "active" && !k.replacedBy;

/** A live, unreplaced key that expires within EXPIRES_SOON_DAYS. */
export const expiresSoon = (k: AccountKey, now = Date.now()) =>
  canRoll(k) && !!k.expiresAt && Date.parse(k.expiresAt) - now <= EXPIRES_SOON_DAYS * 86_400_000;

export const isKeyName = (name: string) => KEY_NAME.test(name) && name.length <= 64;

/** The Doppler secret a platform owner saves the key as: `zoe-cli` → `OB_KEY_ZOE_CLI`. */
export const dopplerName = (name: string) => `OB_KEY_${name.toUpperCase().replace(/-/g, "_")}`;

/** A date picked as YYYY-MM-DD means the end of that day in Bangkok, sent as ISO. */
export const endOfBangkokDay = (date: string) => new Date(`${date}T23:59:59.999+07:00`).toISOString();

/** Today and one year from today, as YYYY-MM-DD in Bangkok: the date picker's range. */
export function expiryRange(now = new Date()): { min: string; max: string } {
  const day = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  // A year minus one day, so the end of the last day is still within 365 days.
  return { min: day(now), max: day(new Date(now.getTime() + (MAX_EXPIRY_DAYS - 1) * 86_400_000)) };
}
