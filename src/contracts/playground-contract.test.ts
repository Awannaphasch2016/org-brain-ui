// The Playground's web contract (org-brain-ui #209): Org Brain publishes it as JSON Schema
// (org-brain #694, docs/contracts/playground.schema.json; Ivy posted it on #209) and tests
// every real answer against it. Here the web's catalog fixture and mock answers meet the
// same schema, so a shape the page assumes but Org Brain does not send fails a test.
// When Ivy posts a new version on #209, replace playground.schema.json with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020Module from "ajv/dist/2020.js";
import { catalog } from "@/domain/playground.fixture";
import { mockPlaygroundCatalog, mockPlaygroundRuns } from "@/services/mock/playground";

const schema = JSON.parse(readFileSync(new URL("./playground.schema.json", import.meta.url), "utf8"));
const Ajv2020 = (Ajv2020Module as unknown as { default?: typeof Ajv2020Module }).default ?? Ajv2020Module;
const ajv = new Ajv2020({ allErrors: true, strict: false });
const check = (route: string, status: string, answer: unknown) => {
  const validate = ajv.compile(schema.routes[route][status]);
  const ok = validate(answer);
  assert.ok(ok, `${route} ${status}: ${ajv.errorsText(validate.errors)}`);
};

test("the catalog fixture matches Org Brain's catalog contract", () => {
  check("GET /web/playground/catalog", "200", catalog);
});

test("the mock catalog matches Org Brain's catalog contract", () => {
  check("GET /web/playground/catalog", "200", mockPlaygroundCatalog());
});

test("the mock runs answer matches Org Brain's runs contract", () => {
  check("GET /web/playground/runs", "200", mockPlaygroundRuns());
});
