// Backlog board rules: which column each reported progress lands in (Done only
// for a merged PR), rank order and archived items, the neighbour a move is
// relative to, when an item can be retried, and when the agents have nothing
// to pick up.
import assert from "node:assert/strict";
import test from "node:test";

import { backlogColumn, type BacklogItem, canRequeue, groupBacklog, moveAmong, noEligibleWork } from "./backlog.ts";

const item = (over: Partial<BacklogItem>): BacklogItem => ({
  id: "i", issue_number: 1, issue_url: "https://github.com/acme/app/issues/1", title: "t",
  readiness: "ready", rank: 0, progress: "queued", version: 1, ...over,
});

test("each reported progress has one column; only a merged PR is Done", () => {
  assert.equal(backlogColumn(item({ progress: "queued" })), "backlog");
  assert.equal(backlogColumn(item({ progress: "claimed" })), "in_progress");
  assert.equal(backlogColumn(item({ progress: "in_progress", phase: "building" })), "in_progress");
  assert.equal(backlogColumn(item({ progress: "in_progress", phase: "blocked" })), "blocked");
  assert.equal(backlogColumn(item({ progress: "in_review" })), "in_review");
  assert.equal(backlogColumn(item({ progress: "needs_input" })), "blocked");
  assert.equal(backlogColumn(item({ progress: "done" })), "done");
  assert.equal(backlogColumn(item({ progress: "failed" })), "closed");
  assert.equal(backlogColumn(item({ progress: "closed_upstream" })), "closed", "closed without a merge is not Done");
  assert.equal(backlogColumn(item({ progress: "something_new" })), "in_progress", "unknown progress stays visible");
});

test("groups keep backlog rank order and leave archived items out", () => {
  const g = groupBacklog([
    item({ id: "c", rank: 2048 }),
    item({ id: "a", rank: -1024 }),
    item({ id: "b", rank: 0 }),
    item({ id: "gone", rank: 1, archived_at: "2026-12-10T00:00:00Z" }),
    item({ id: "r", progress: "in_review" }),
  ]);
  assert.deepEqual(g.backlog.map((i) => i.id), ["a", "b", "c"]);
  assert.deepEqual(g.in_review.map((i) => i.id), ["r"]);
  assert.equal(Object.values(g).flat().some((i) => i.id === "gone"), false);
});

test("moves are relative to the neighbour, and stop at the edges", () => {
  const q = [item({ id: "a" }), item({ id: "b" }), item({ id: "c" })];
  assert.deepEqual(moveAmong(q, q[1], "up"), { before: "a" });
  assert.deepEqual(moveAmong(q, q[1], "down"), { after: "c" });
  assert.equal(moveAmong(q, q[0], "up"), null);
  assert.equal(moveAmong(q, q[2], "down"), null);
  assert.equal(moveAmong(q, item({ id: "x" }), "up"), null);
});

test("only failed or closed items nobody holds can be retried", () => {
  assert.equal(canRequeue(item({ progress: "failed" })), true);
  assert.equal(canRequeue(item({ progress: "closed_upstream" })), true);
  assert.equal(canRequeue(item({ progress: "failed", claim_expires_at: "2099-01-01T00:00:00Z" })), false);
  assert.equal(canRequeue(item({ progress: "failed", claim_expires_at: "2020-01-01T00:00:00Z", stale: true })), true);
  assert.equal(canRequeue(item({ progress: "in_review" })), false);
});

test("the board knows when agents have nothing to pick up", () => {
  assert.equal(noEligibleWork([]), true);
  assert.equal(noEligibleWork([item({ readiness: "paused" })]), true);
  assert.equal(noEligibleWork([item({ progress: "done" })]), true);
  assert.equal(noEligibleWork([item({ readiness: "ready" })]), false);
  assert.equal(noEligibleWork([item({ readiness: "paused" }), item({ progress: "in_progress" })]), false);
});
