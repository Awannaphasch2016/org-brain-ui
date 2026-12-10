const KEY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** One idempotency key per decision press: 32 random [A-Za-z0-9] characters (web-api.md §3). */
export function newIdempotencyKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => KEY_CHARS[b % KEY_CHARS.length]).join("");
}
