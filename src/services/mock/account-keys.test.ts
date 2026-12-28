import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ACTIVE_KEYS } from "@/domain/account-keys";
import { ServiceError } from "../errors";
import { mockCreateKey, mockListKeys, mockRevokeKey, mockRollKey } from "./account-keys";

/** The mock must refuse the way Org Brain refuses (#226), since the Keys page shows these messages as they are. */
const refused = (fn: () => unknown, code: string, message: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof ServiceError && e.code === code && message.test(e.message));

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

test("a bad key name is refused and nothing is made", () => {
  const before = mockListKeys().length;
  for (const name of ["", "Zoe", "1zoe", "zoe cli", "zoe_cli"]) refused(() => mockCreateKey({ name }), "validation", /lowercase letters, digits and dashes/);
  assert.equal(mockListKeys().length, before);
});

test("an expiry that is not a date, in the past, or over 365 days away is refused", () => {
  refused(() => mockCreateKey({ name: "t", expiresAt: "soon" }), "validation", /not a date/);
  refused(() => mockCreateKey({ name: "t", expiresAt: days(-1) }), "validation", /in the past/);
  refused(() => mockCreateKey({ name: "t", expiresAt: days(366) }), "validation", /more than 365 days/);
});

test("a made key is active, listed, and its secret is only in the answer", () => {
  const { key, secret } = mockCreateKey({ name: "sweep-a", expiresAt: days(30) });
  assert.equal(key.status, "active");
  assert.ok(secret.length > 10);
  const listed = mockListKeys();
  assert.ok(listed.some((k) => k.id === key.id));
  assert.ok(!JSON.stringify(listed).includes(secret));
});

test("revoking stops a key at once; revoking it again or an unknown key is refused", () => {
  const { key } = mockCreateKey({ name: "sweep-b" });
  const gone = mockRevokeKey(key.id);
  assert.equal(gone.status, "revoked");
  assert.ok(gone.revokedAt);
  refused(() => mockRevokeKey(key.id), "not_found", /no such active key/);
  refused(() => mockRevokeKey("key_missing"), "not_found", /no such active key/);
});

test("rolling over keeps the name and lifetime, leaves the old key 24 hours, and cannot be done twice", () => {
  const { key: old } = mockCreateKey({ name: "sweep-c", expiresAt: days(30) });
  const { key, replaces, secret } = mockRollKey(old.id);
  assert.equal(replaces, old.id);
  assert.equal(key.name, "sweep-c");
  assert.ok(secret);
  const life = Date.parse(key.expiresAt!) - Date.parse(key.createdAt);
  assert.ok(Math.abs(life - 30 * 86_400_000) < 5_000);
  const after = mockListKeys().find((k) => k.id === old.id)!;
  assert.equal(after.replacedBy, key.id);
  assert.equal(after.status, "active");
  assert.ok(Math.abs(Date.parse(after.expiresAt!) - Date.now() - 24 * 3600_000) < 5_000);
  refused(() => mockRollKey(old.id), "not_found", /to roll over/);
  refused(() => mockRollKey("key_missing"), "not_found", /to roll over/);
  mockRevokeKey(old.id); // a replaced key can still be revoked at once
});

test("a key with no expiry rolls over to one with no expiry; a revoked key cannot be rolled over", () => {
  const { key: old } = mockCreateKey({ name: "sweep-d" });
  assert.equal(mockRollKey(old.id).key.expiresAt, null);
  const { key: dead } = mockCreateKey({ name: "sweep-e" });
  mockRevokeKey(dead.id);
  refused(() => mockRollKey(dead.id), "not_found", /to roll over/);
});

test("the 21st active key is refused", () => {
  let n = 0;
  while (mockListKeys().filter((k) => k.status === "active").length < MAX_ACTIVE_KEYS) {
    mockCreateKey({ name: `fill-${n++}` });
  }
  refused(() => mockCreateKey({ name: "one-too-many" }), "conflict", /20 active keys/);
});

test("keys made in the same instant get different ids", () => {
  mockRevokeKey(mockListKeys().find((k) => k.status === "active")!.id);
  mockRevokeKey(mockListKeys().find((k) => k.status === "active")!.id);
  const a = mockCreateKey({ name: "same-a" }).key;
  const b = mockCreateKey({ name: "same-b" }).key;
  assert.notEqual(a.id, b.id);
  assert.equal(mockRevokeKey(b.id).name, "same-b");
});
