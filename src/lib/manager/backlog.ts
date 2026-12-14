// Tenant backlog types and the board's column rule (openflows#676/#677).
//
// A tenant's backlog is the only source of new agent work: people add open
// GitHub issues, mark them ready or paused and order them; the tenant's
// controller claims ready items and reports progress. These types mirror what
// Manager serves from `/organizations/{org}/tenants/{tenant}/backlog`
// (snake_case JSON). Following ADR-0005 they are defensive: optional fields
// may be absent on older Managers and unknown progress values still map to a
// column.
//
// Column placement is decided once, here (ADR-0004/ADR-0007), never in
// components. GitHub stays authoritative for review and merge: an item is
// `done` only when Manager reports `progress: "done"` (its PR merged), never
// because an issue was closed or a card looks finished.

/** How far the agents got with one backlog item, as Manager reports it. */
export type BacklogProgress =
  | "queued"
  | "claimed"
  | "in_progress"
  | "in_review"
  | "needs_input"
  | "failed"
  | "done"
  | "closed_upstream";

export interface BacklogItem {
  id: string;
  issue_number: number;
  issue_url: string;
  /** Display copy of the GitHub title; GitHub is authoritative. */
  title: string;
  /** `ready` (agents may claim it) or `paused`. */
  readiness: "ready" | "paused" | string;
  rank: number;
  archived_at?: string | null;
  progress: BacklogProgress | string;
  phase?: string | null;
  /** Stable code (e.g. `HUMAN_INPUT_REQUIRED`), never upstream text. */
  blocked_reason?: string | null;
  ticket_id?: string | null;
  active_role?: string | null;
  pr_number?: number | null;
  pr_state?: "open" | "merged" | "closed" | string | null;
  issue_state?: "open" | "closed" | string | null;
  claim_expires_at?: string | null;
  /** A controller held the item and stopped renewing its claim. */
  stale?: boolean;
  /** Send back on every change; a stale value is refused with VERSION_CONFLICT. */
  version: number;
  last_runtime_report_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface BacklogList {
  items: BacklogItem[];
  /** False until the tenant's runtime enforces the backlog (older runtimes). */
  enforced?: boolean;
  tenant_state?: string;
}

/** One open GitHub issue that can be added (pull requests are excluded). */
export interface BacklogCandidate {
  number: number;
  title: string;
  html_url: string;
  labels?: string[];
  /** Already on the board. */
  in_backlog: boolean;
}

export interface CandidatePage {
  items: BacklogCandidate[];
  next_page: number | null;
}

export interface BacklogUpdate {
  version: number;
  readiness?: "ready" | "paused";
  move?: { before: string } | { after: string };
  requeue?: boolean;
}

/** Board columns, left to right. `closed` is a collapsed lane under the board. */
export const BACKLOG_COLUMNS = ["backlog", "in_progress", "in_review", "blocked", "done"] as const;
export type BacklogColumn = (typeof BACKLOG_COLUMNS)[number] | "closed";

/**
 * Where an item sits on the board. Queued work waits in Backlog; claimed and
 * running work is In progress (a blocked phase moves it to Blocked); an open
 * pull request is In review; a human decision parks it in Blocked; a merged PR
 * is Done; a failed run or an issue closed without a merge leaves the board for
 * the Closed lane, where it can be requeued.
 */
export function backlogColumn(item: Pick<BacklogItem, "progress" | "phase" | "blocked_reason">): BacklogColumn {
  switch (item.progress) {
    case "queued":
      return "backlog";
    case "claimed":
    case "in_progress":
      return item.phase === "blocked" || item.blocked_reason === "BLOCKED" ? "blocked" : "in_progress";
    case "in_review":
      return "in_review";
    case "needs_input":
      return "blocked";
    case "done":
      return "done";
    case "failed":
    case "closed_upstream":
      return "closed";
    default:
      // Unknown progress from a newer Manager: show it as work in flight rather than hide it.
      return "in_progress";
  }
}

/** Items grouped by column, each column in backlog rank order. Archived items are left out. */
export function groupBacklog(items: readonly BacklogItem[]): Record<BacklogColumn, BacklogItem[]> {
  const groups: Record<BacklogColumn, BacklogItem[]> = {
    backlog: [], in_progress: [], in_review: [], blocked: [], done: [], closed: [],
  };
  for (const item of [...items].sort((a, b) => a.rank - b.rank)) {
    if (item.archived_at) continue;
    groups[backlogColumn(item)].push(item);
  }
  return groups;
}

/** Only failed or closed items, with no agent holding them, can go back in the queue. */
export const canRequeue = (item: Pick<BacklogItem, "progress" | "claim_expires_at" | "stale">) =>
  (item.progress === "failed" || item.progress === "closed_upstream") && (!item.claim_expires_at || !!item.stale);

/**
 * The move that places `item` one step up or down among the queued items it is
 * listed with, or null at the edge. Manager reorders relative to a neighbour.
 */
export function moveAmong(queued: readonly BacklogItem[], item: BacklogItem, direction: "up" | "down"): BacklogUpdate["move"] | null {
  const i = queued.findIndex((x) => x.id === item.id);
  if (i < 0) return null;
  if (direction === "up") return i > 0 ? { before: queued[i - 1].id } : null;
  return i < queued.length - 1 ? { after: queued[i + 1].id } : null;
}

/** True when the board has nothing agents can pick up right now. */
export const noEligibleWork = (items: readonly BacklogItem[]) =>
  !items.some((i) => !i.archived_at && i.readiness === "ready" && i.progress === "queued") &&
  !items.some((i) => !i.archived_at && ["claimed", "in_progress", "in_review", "needs_input"].includes(i.progress));
