# ADR-0007 — Tenant backlog board

**Status:** Accepted
**Date:** 2026-12-10
**Supersedes:** the column source in [ADR-0004](./0004-kanban-data-reconciliation.md)

## Context

OpenFlows agents used to pick up every open GitHub issue of a tenant's
repository. openflows#675 gives each tenant an internal backlog instead: people
choose which issues agents may work on, mark them ready or paused and order
them; the tenant's controller claims ready items and reports progress. Manager
serves the backlog at `/organizations/{org}/tenants/{tenant}/backlog`
(openflows#676), with one `progress` value per item reported by the controller.
GitHub stays authoritative for issue content, pull-request review and merge.

ADR-0004 derived Kanban columns from two Redis status models. The Console no
longer reads Redis (ADR-0006), and Manager now reports a single progress value.

## Decision

- The tenant page shows a **backlog board** spanning the page under the header,
  from provisioning on, so a new tenant can be given work before it runs.
- **Columns come from Manager's `progress`**, through one pure function in the
  data layer (`backlogColumn` in `src/lib/manager/backlog.ts`), never from
  dragging: Backlog (`queued`) → In progress (`claimed`, `in_progress`) → In
  review (`in_review`) → Needs input (`needs_input`, or a `blocked` phase) →
  Done (`done`, i.e. the pull request merged). `failed` and `closed_upstream`
  go to a collapsed **Closed** lane, where an item can be retried. An issue
  closed on GitHub without a merge is never shown as Done.
- **Order and readiness are buttons** (Mark ready / Pause, Move up / Move down,
  Retry, Remove), not drag-only, so the board works from the keyboard and with
  screen readers. Every change sends the item `version`; a stale edit gets
  `VERSION_CONFLICT` and the board refreshes.
- **Adding is not dispatching.** The add dialog lists open issues from Manager
  (pull requests excluded), marks those already on the board, and adds the
  chosen ones paused unless the person ticks "mark ready". Each issue keeps one
  `Idempotency-Key` across retries.
- **The board explains idleness.** An empty board says agents only pick up
  issues added here; a board with nothing ready says so; a stopped tenant shows
  its last report; a runtime that predates the backlog (`enforced: false`) gets
  a warning. Tenant creation says agents work from the backlog, which starts
  empty.
- The board refreshes every 10 seconds while the tenant runs. Viewers read it;
  admins and developers change it (Manager enforces the same rule). A Manager
  without the endpoint gets a "not available" card, not an error.

## Consequences

- One place decides columns; components stay presentational.
- The board reflects GitHub through the controller's reports. While a tenant is
  stopped nothing reports, so the board can lag GitHub until it runs again
  (issue and pull-request webhooks in Manager are a planned follow-up).
- User-defined columns and cross-repository boards stay out of scope.
