import { MAX_ACTIVE_KEYS, MAX_EXPIRY_DAYS, isKeyName, type AccountKey } from "@/domain/account-keys";
import { ServiceError } from "../errors";

/** MOCK: account keys in memory, refused the way Org Brain refuses them (#226). */
const keys: AccountKey[] = [
  { id: "key_demo_1", name: "zoe", createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), expiresAt: null, revokedAt: null, status: "active" },
  { id: "key_demo_2", name: "ivy", createdAt: new Date(Date.now() - 85 * 86_400_000).toISOString(), expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), revokedAt: null, status: "active" },
  { id: "key_demo_0", name: "hugo", createdAt: new Date(Date.now() - 20 * 86_400_000).toISOString(), expiresAt: null, revokedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(), status: "revoked" },
];

// Two keys made in the same millisecond must not share an id, or revoke and roll over would hit the wrong one.
let made = 0;
const nextId = () => `key_${Date.now()}_${++made}`;

const fresh = (k: AccountKey): AccountKey =>
  k.status === "active" && k.expiresAt && Date.parse(k.expiresAt) <= Date.now() ? { ...k, status: "expired" } : k;

export function mockListKeys(): AccountKey[] {
  return keys.map(fresh).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function mockCreateKey({ name, expiresAt }: { name: string; expiresAt?: string }): { key: AccountKey; secret: string } {
  if (!isKeyName(name)) throw new ServiceError("validation", "Name the key for the platform agent that will use it: lowercase letters, digits and dashes, such as zoe.");
  if (expiresAt !== undefined) {
    const at = Date.parse(expiresAt);
    if (Number.isNaN(at)) throw new ServiceError("validation", "The expiry is not a date.");
    if (at <= Date.now()) throw new ServiceError("validation", "The expiry is in the past.");
    if (at - Date.now() > MAX_EXPIRY_DAYS * 86_400_000) throw new ServiceError("validation", "The expiry is more than 365 days away.");
  }
  if (mockListKeys().filter((k) => k.status === "active").length >= MAX_ACTIVE_KEYS) throw new ServiceError("conflict", "You have 20 active keys. Revoke one you no longer use first.");
  const key: AccountKey = { id: nextId(), name, createdAt: new Date().toISOString(), expiresAt: expiresAt ?? null, revokedAt: null, status: "active" };
  keys.push(key);
  return { key, secret: `obk_mock_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}` };
}

export function mockRevokeKey(id: string): AccountKey {
  const i = keys.findIndex((k) => k.id === id);
  if (i < 0 || fresh(keys[i]).status !== "active") throw new ServiceError("not_found", "There is no such active key on your account.");
  keys[i] = { ...keys[i], status: "revoked", revokedAt: new Date().toISOString() };
  return keys[i];
}

export function mockRollKey(id: string): { key: AccountKey; replaces: string; secret: string } {
  const i = keys.findIndex((k) => k.id === id);
  if (i < 0 || fresh(keys[i]).status !== "active" || keys[i].replacedBy)
    throw new ServiceError("not_found", "There is no such active key on your account to roll over. Make a new key with the same name instead.");
  const old = keys[i];
  const now = Date.now();
  const life = old.expiresAt ? Date.parse(old.expiresAt) - Date.parse(old.createdAt) : null;
  const key: AccountKey = { id: nextId(), name: old.name, createdAt: new Date(now).toISOString(), expiresAt: life === null ? null : new Date(now + life).toISOString(), revokedAt: null, status: "active", replacedBy: null };
  const grace = now + 24 * 3600_000;
  keys[i] = { ...old, replacedBy: key.id, expiresAt: new Date(old.expiresAt ? Math.min(Date.parse(old.expiresAt), grace) : grace).toISOString() };
  keys.push(key);
  return { key, replaces: old.id, secret: `obk_mock_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}` };
}
