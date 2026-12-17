// fetchWithRetry: a blip is absorbed, a real answer is never retried.
import assert from "node:assert/strict";
import test from "node:test";

import { fetchWithRetry } from "./transient-retry.ts";

const res = (status: number) => new Response("{}", { status });

function script(...steps: Array<number | Error>) {
  let calls = 0;
  const doFetch = async () => {
    const step = steps[Math.min(calls++, steps.length - 1)];
    if (step instanceof Error) throw step;
    return res(step);
  };
  return { doFetch, calls: () => calls };
}

test("returns a good response without retrying", async () => {
  const s = script(200);
  assert.equal((await fetchWithRetry("http://m", {}, 0, s.doFetch)).status, 200);
  assert.equal(s.calls(), 1);
});

test("does not retry an answer from Manager itself", async () => {
  for (const status of [401, 404, 500]) {
    const s = script(status, 200);
    assert.equal((await fetchWithRetry("http://m", {}, 0, s.doFetch)).status, status);
    assert.equal(s.calls(), 1);
  }
});

test("retries once after a network failure", async () => {
  const s = script(new TypeError("fetch failed"), 200);
  assert.equal((await fetchWithRetry("http://m", {}, 0, s.doFetch)).status, 200);
  assert.equal(s.calls(), 2);
});

test("retries once after a gateway error", async () => {
  const s = script(503, 200);
  assert.equal((await fetchWithRetry("http://m", {}, 0, s.doFetch)).status, 200);
  assert.equal(s.calls(), 2);
});

test("gives up after one retry and keeps the gateway answer", async () => {
  const s = script(502, new TypeError("fetch failed"));
  assert.equal((await fetchWithRetry("http://m", {}, 0, s.doFetch)).status, 502);
  assert.equal(s.calls(), 2);
});

test("throws the network error when both attempts fail", async () => {
  const s = script(new TypeError("fetch failed"));
  await assert.rejects(fetchWithRetry("http://m", {}, 0, s.doFetch), TypeError);
  assert.equal(s.calls(), 2);
});
