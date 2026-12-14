// Backlog client tests with a stubbed fetch: changes go to the tenant's backlog with
// Manager's CSRF token, a kept idempotency key and the item version, and a stale edit
// comes back as a ConsoleError carrying Manager's VERSION_CONFLICT code (the UI shows
// the translated copy for that code).
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { ConsoleError, resetCsrfCache } from "./api.ts";
import { backlogApi } from "./backlog-api.ts";

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let script: Array<() => Response> = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  resetCsrfCache();
  calls = [];
  script = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const next = script.shift();
    if (!next) throw new Error(`unexpected fetch ${init.method ?? "GET"} ${url}`);
    return next();
  }) as typeof fetch;
});

test("reads the backlog and the candidate issues without CSRF or an idempotency key", async () => {
  script = [() => json({ items: [], enforced: true }), () => json({ items: [], next_page: null })];
  await backlogApi.list("o 1", "t/1");
  await backlogApi.candidates("o 1", "t/1", 2);
  assert.equal(calls[0].url, "/api/v1/organizations/o%201/tenants/t%2F1/backlog");
  assert.equal(calls[1].url, "/api/v1/organizations/o%201/tenants/t%2F1/backlog/candidates?page=2");
  assert.equal((calls[0].init.headers as Record<string, string>)["x-csrf-token"], undefined);
});

test("changes go to the tenant's backlog with CSRF, a kept idempotency key and the item version", async () => {
  script = [
    () => json({ csrf_token: "t" }),
    () => json({ id: "item1", issue_number: 7, version: 1 }, 201),
    () => json({ id: "item1", issue_number: 7, version: 2 }),
    () => json({ id: "item1", issue_number: 7, version: 3 }),
  ];
  await backlogApi.add("o1", "t1", { issue_number: 7, ready: false }, "add-key-1");
  await backlogApi.update("o1", "t1", "item1", { version: 1, readiness: "ready" });
  await backlogApi.remove("o1", "t1", "item1");
  const [, add, patch, del] = calls;
  assert.equal(add.url, "/api/v1/organizations/o1/tenants/t1/backlog");
  assert.equal((add.init.headers as Record<string, string>)["idempotency-key"], "add-key-1");
  assert.deepEqual(JSON.parse(add.init.body as string), { issue_number: 7, ready: false });
  assert.equal(patch.init.method, "PATCH");
  assert.equal(patch.url, "/api/v1/organizations/o1/tenants/t1/backlog/item1");
  assert.deepEqual(JSON.parse(patch.init.body as string), { version: 1, readiness: "ready" });
  assert.equal(del.init.method, "DELETE");
  assert.equal((del.init.headers as Record<string, string>)["x-csrf-token"], "t");
});

test("a stale edit surfaces Manager's VERSION_CONFLICT as a ConsoleError", async () => {
  script = [
    () => json({ csrf_token: "t" }),
    () => json({ error: { code: "VERSION_CONFLICT", message: "item changed", request_id: "r1", retryable: false } }, 409),
  ];
  await assert.rejects(backlogApi.update("o1", "t1", "item1", { version: 1, readiness: "paused" }), (e: ConsoleError) =>
    e instanceof ConsoleError && e.code === "VERSION_CONFLICT" && e.status === 409 && e.requestId === "r1");
});
