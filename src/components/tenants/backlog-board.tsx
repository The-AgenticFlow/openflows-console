// BacklogBoard: the tenant's internal backlog as a board (openflows#677). Agents
// only start work on issues placed here and marked ready, so this card explains
// that up front, tells a new tenant why its agents are idle, and offers "Add
// issues". Columns (Backlog, In progress, In review, Needs input, Done) come from
// Manager's reported progress through `groupBacklog` (ADR-0007), never from
// dragging: a card is Done only when its pull request merged. Failed runs and
// issues closed without a merge sit in a collapsed Closed lane where they can be
// retried. While the tenant runs the board refreshes every 10s; a stopped
// tenant shows its last report with a banner. Viewers can read it; admins and
// developers change it. An older Manager without the endpoint gets an honest
// "not available" card rather than an error.
"use client";

import { type ReactNode, useState } from "react";

import type { ConsoleError } from "@/lib/client/api";
import { backlogApi } from "@/lib/client/backlog-api";
import { useBacklog, useBacklogMutation } from "@/lib/client/backlog-queries";
import { relativeTime } from "@/lib/i18n";
import { BACKLOG_COLUMNS, type BacklogItem, groupBacklog, noEligibleWork } from "@/lib/manager/backlog";
import { canOperate, isUnsupported, type Tenant } from "@/lib/manager/contract";
import { useT } from "@/lib/preferences/client";

import { useConsole } from "../shell/console-context";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { IconAlert, IconCircleDot, IconInfo, IconPlus } from "../ui/icons";
import { Card, CardHeader, EmptyState, ErrorNotice, NotAvailable, Skeleton } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { AddIssueDialog } from "./add-issue-dialog";
import { BacklogCard } from "./backlog-card";

function Notice({ tone, children }: Readonly<{ tone: "info" | "warning"; children: ReactNode }>) {
  const Icon = tone === "warning" ? IconAlert : IconInfo;
  return (
    <p role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px] leading-relaxed ${tone === "warning" ? "border-warning/20 bg-warning-soft text-warning" : "border-info/20 bg-info-soft text-info"}`}>
      <Icon size={14} className="mt-0.5" />
      <span>{children}</span>
    </p>
  );
}

export function BacklogBoard({ tenant }: Readonly<{ tenant: Tenant }>) {
  const { orgId, role } = useConsole();
  const { t, locale } = useT();
  const b = t.backlog;
  const toast = useToast();
  const running = tenant.observed_state === "running";
  const q = useBacklog(orgId, tenant.id, running);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<BacklogItem | null>(null);
  const remove = useBacklogMutation(orgId, tenant.id, (item: BacklogItem) => backlogApi.remove(orgId, tenant.id, item.id));
  const canEdit = canOperate(role);

  if (q.error && isUnsupported(q.error)) {
    return <Card><NotAvailable title={b.unavailableTitle} description={b.unavailableBody} /></Card>;
  }

  const items = (q.data?.items ?? []).filter((i) => !i.archived_at);
  const groups = groupBacklog(items);
  const lastReport = items.map((i) => i.last_runtime_report_at).filter(Boolean).sort().at(-1);
  const addButton = canEdit ? (
    <Button variant="primary" onClick={() => setAdding(true)}><IconPlus size={14} /> {b.add}</Button>
  ) : null;

  return (
    <Card>
      <CardHeader title={b.title} description={b.body} icon={<IconCircleDot size={15} />} action={addButton} />
      {q.isPending ? (
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-5" aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28 rounded-lg" />)}</div>
      ) : q.error ? (
        <div className="p-5"><ErrorNotice error={q.error as ConsoleError} onRetry={() => void q.refetch()} /></div>
      ) : (
        <div className="space-y-4 p-5">
          {q.data.enforced === false ? <Notice tone="warning">{b.notEnforced}</Notice> : null}
          {tenant.observed_state === "stopped" || tenant.observed_state === "paused" ? (
            <Notice tone="info">{b.stopped}{lastReport ? ` ${b.lastReport(relativeTime(lastReport, locale, t))}.` : ""}</Notice>
          ) : null}

          {items.length === 0 ? (
            <EmptyState title={b.emptyTitle} description={canEdit ? b.emptyBody : `${b.emptyBody} ${b.viewerHint}`} action={addButton} />
          ) : (
            <>
              {running && noEligibleWork(items) ? <Notice tone="info"><strong className="font-semibold">{b.idleTitle}.</strong> {b.idleBody}</Notice> : null}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" role="group" aria-label={b.board}>
                {BACKLOG_COLUMNS.map((column) => (
                  <section key={column} aria-labelledby={`col-${column}`} className="flex min-w-0 flex-col rounded-lg bg-surface-muted/60 p-2">
                    <h3 id={`col-${column}`} className="flex items-center justify-between px-1.5 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted">
                      <span>{b.columns[column]}</span>
                      <span className="rounded-md bg-surface px-1.5 py-0.5 font-mono tabular-nums" aria-label={b.count(groups[column].length)}>{groups[column].length}</span>
                    </h3>
                    {groups[column].length === 0 ? (
                      <p className="px-1.5 py-3 text-xs text-subtle">{b.columnEmpty}</p>
                    ) : (
                      <ul className="space-y-2">
                        {groups[column].map((item) => (
                          <BacklogCard key={item.id} tenantId={tenant.id} item={item} column={column} queued={groups.backlog} canEdit={canEdit} onRemove={setRemoving} />
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
              {groups.closed.length > 0 ? (
                <details className="rounded-lg border border-border">
                  <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">{b.closed(groups.closed.length)}</summary>
                  <div className="space-y-3 border-t border-border p-3">
                    <p className="text-xs text-muted">{b.closedBody}</p>
                    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                      {groups.closed.map((item) => (
                        <BacklogCard key={item.id} tenantId={tenant.id} item={item} column="closed" queued={[]} canEdit={canEdit} onRemove={setRemoving} />
                      ))}
                    </ul>
                  </div>
                </details>
              ) : null}
            </>
          )}
        </div>
      )}

      {canEdit ? <AddIssueDialog tenantId={tenant.id} open={adding} onClose={() => setAdding(false)} /> : null}
      <ConfirmDialog
        open={removing !== null}
        title={removing ? b.removeTitle(removing.issue_number) : ""}
        description={b.removeBody}
        confirmLabel={b.remove}
        danger
        pending={remove.isPending}
        error={(remove.error as ConsoleError | null) ?? null}
        onClose={() => { setRemoving(null); remove.reset(); }}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing, {
            onSuccess: () => {
              toast.show({ kind: "info", title: b.removed(removing.issue_number) });
              setRemoving(null);
            },
          });
        }}
      />
    </Card>
  );
}
