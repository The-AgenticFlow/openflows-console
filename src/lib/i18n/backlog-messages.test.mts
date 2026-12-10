// Backlog copy parity: every column, progress value and blocked-reason code the
// board can show has text in both languages, and tenant creation says where
// agents get their work. The reason codes are the stable ones openflows' controller
// reports (agent-nexus/src/backlog.rs).
import assert from "node:assert/strict";
import test from "node:test";

import { BACKLOG_COLUMNS } from "../manager/backlog.ts";
import { en } from "./en.ts";
import { fr } from "./fr.ts";

const PROGRESS = ["queued", "claimed", "in_progress", "in_review", "needs_input", "failed", "done", "closed_upstream"];
const REASONS = ["HUMAN_INPUT_REQUIRED", "RETRYING", "BLOCKED", "ATTEMPTS_EXHAUSTED", "NO_PULL_REQUEST", "ISSUE_GONE", "RECOVERED"];
const ERRORS = ["ISSUE_NOT_FOUND", "ISSUE_CLOSED", "ISSUE_IS_PULL_REQUEST", "BACKLOG_DUPLICATE", "VERSION_CONFLICT", "BACKLOG_ITEM_ACTIVE", "BACKLOG_ITEM_ARCHIVED"];

test("every backlog column, progress, reason and error has copy in both languages", () => {
  for (const [name, dict] of [["en", en], ["fr", fr]] as const) {
    for (const c of BACKLOG_COLUMNS) assert.ok(dict.backlog.columns[c], `${name} column ${c}`);
    for (const p of PROGRESS) assert.ok(dict.backlog.progress[p], `${name} progress ${p}`);
    for (const r of REASONS) assert.ok(dict.backlog.reasons[r]?.length > 15, `${name} reason ${r}`);
    for (const e of ERRORS) assert.ok(dict.errors[e], `${name} error ${e}`);
  }
});

test("tenant creation says agents work from the backlog", () => {
  assert.match(en.wizard.whatHappens3, /backlog/);
  assert.match(fr.wizard.whatHappens3, /backlog/);
});
