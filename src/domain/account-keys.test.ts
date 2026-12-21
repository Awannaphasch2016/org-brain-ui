import { test } from "node:test";
import assert from "node:assert/strict";
import { dopplerName, endOfBangkokDay, expiryRange, isKeyName } from "@/domain/account-keys";

test("a key's Doppler name is OB_KEY_ and its name in capitals, dashes as underscores", () => {
  assert.equal(dopplerName("zoe"), "OB_KEY_ZOE");
  assert.equal(dopplerName("zoe-cli"), "OB_KEY_ZOE_CLI");
});

test("a key name is lowercase letters, digits and dashes, starting with a letter", () => {
  for (const ok of ["zoe", "zoe-cli", "a1"]) assert.ok(isKeyName(ok), ok);
  for (const bad of ["", "Zoe", "1zoe", "-zoe", "zoe_cli", "zoe cli"]) assert.ok(!isKeyName(bad), bad);
});

test("an expiry date means the end of that day in Bangkok", () => {
  assert.equal(endOfBangkokDay("2027-01-31"), "2027-01-31T16:59:59.999Z");
});

test("the expiry range runs from today to within 365 days, in Bangkok", () => {
  const now = new Date("2026-12-21T20:00:00Z"); // 22 Dec, 03:00 in Bangkok
  const { min, max } = expiryRange(now);
  assert.equal(min, "2026-12-22");
  assert.ok(Date.parse(endOfBangkokDay(max)) - now.getTime() <= 365 * 86_400_000);
});
