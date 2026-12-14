// BacklogCard: one backlog item on the board. It shows the GitHub issue (number,
// title, link), whether it is ready or paused, what the agents are doing with it
// (progress, phase, active role, translated blocked reason) and its pull request,
// which links to GitHub where review and merge happen. Operators can mark a
// queued or active item ready or paused, move queued items up or down, retry
// a failed or closed one, or ask to remove it (the board confirms removal).
// Every change sends the version the card was rendered with; a stale card gets
// VERSION_CONFLICT and the board refreshes. Moves are buttons, not drag-only, so
// the board works from the keyboard and with screen readers.
"use client";

import type { ConsoleError } from "@/lib/client/api";
import { backlogApi } from "@/lib/client/backlog-api";
import { useBacklogMutation } from "@/lib/client/backlog-queries";
import { errorCopy } from "@/lib/i18n";
import { type BacklogColumn, type BacklogItem, type BacklogUpdate, canRequeue, moveAmong } from "@/lib/manager/backlog";
import { useT } from "@/lib/preferences/client";

import { useConsole } from "../shell/console-context";
import { Button } from "../ui/button";
import { IconAlert, IconChevronRight, IconGitPullRequest, IconPlay, IconRefresh, IconX } from "../ui/icons";
import { Badge, type Tone } from "../ui/primitives";
import { useToast } from "../ui/toast";

const PROGRESS_TONE: Record<string, Tone> = {
  queued: "neutral",
  claimed: "info",
  in_progress: "info",
  in_review: "info",
  needs_input: "warning",
  failed: "danger",
  done: "success",
  closed_upstream: "neutral",
};

const iconButton = "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

export function BacklogCard({
  tenantId,
  item,
  column,
  queued,
  canEdit,
  onRemove,
}: Readonly<{
  tenantId: string;
  item: BacklogItem;
  column: BacklogColumn;
  /** The queued items shown with this one, in order, for moving up and down. */
  queued: readonly BacklogItem[];
  canEdit: boolean;
  onRemove: (item: BacklogItem) => void;
}>) {
  const { orgId } = useConsole();
  const { t } = useT();
  const b = t.backlog;
  const toast = useToast();
  const update = useBacklogMutation(orgId, tenantId, (patch: BacklogUpdate) => backlogApi.update(orgId, tenantId, item.id, patch));

  const change = (patch: Omit<BacklogUpdate, "version">) =>
    update.mutate(
      { version: item.version, ...patch },
      {
        onError: (e) => {
          const copy = errorCopy(t, (e as ConsoleError).code) ?? errorCopy(t, "generic");
          toast.show({ kind: "error", title: copy?.message ?? "", body: copy?.recovery });
        },
      },
    );

  const up = moveAmong(queued, item, "up");
  const down = moveAmong(queued, item, "down");
  const ready = item.readiness === "ready";
  const role = item.active_role ? t.agents.roles[item.active_role] ?? item.active_role : null;
  const working = role && ["claimed", "in_progress", "in_review"].includes(item.progress);
  const reason = item.blocked_reason ? b.reasons[item.blocked_reason] : null;
  const titleId = `backlog-${item.id}`;

  return (
    <li>
      <article aria-labelledby={titleId} aria-busy={update.isPending || undefined} className="space-y-2 rounded-lg border border-border bg-surface-raised p-3 text-sm shadow-sm shadow-shadow">
        <div className="flex items-start justify-between gap-2">
          <a href={item.issue_url} target="_blank" rel="noopener noreferrer" aria-label={b.openIssue(item.issue_number)} className="font-mono text-xs text-muted hover:text-foreground hover:underline">
            #{item.issue_number}
          </a>
          {column === "backlog" ? (
            <Badge dot tone={ready ? "success" : "neutral"}>{ready ? b.ready : b.paused}</Badge>
          ) : (
            <Badge dot live={item.progress === "in_progress" || item.progress === "claimed"} tone={PROGRESS_TONE[item.progress] ?? "neutral"}>
              {b.progress[item.progress] ?? item.progress}
            </Badge>
          )}
        </div>
        <h4 id={titleId} className="line-clamp-3 font-medium leading-snug">{item.title}</h4>

        {item.phase && column !== "backlog" && column !== "done" ? (
          <p className="text-xs text-muted">{b.phases[item.phase] ?? item.phase}</p>
        ) : null}
        {working ? <p className="text-xs text-muted">{b.working(role)}</p> : null}
        {item.pr_number ? (
          <a
            href={item.issue_url.replace(/\/issues\/\d+$/, `/pull/${item.pr_number}`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs hover:underline"
          >
            <IconGitPullRequest size={13} /> {b.pr(item.pr_number)}
          </a>
        ) : null}
        {reason ? (
          <p className={`flex items-start gap-1.5 text-xs leading-relaxed ${column === "blocked" ? "text-warning" : "text-muted"}`}>
            <IconAlert size={13} className="mt-0.5" />
            <span>{reason}</span>
          </p>
        ) : null}
        {item.stale && column !== "done" && column !== "closed" ? (
          <p className="flex items-start gap-1.5 text-xs leading-relaxed text-warning">
            <IconAlert size={13} className="mt-0.5" />
            <span>{b.stale}</span>
          </p>
        ) : null}

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
            {column !== "done" && column !== "closed" ? (
              <Button variant={ready ? "ghost" : "secondary"} className="h-7 px-2.5 text-xs" loading={update.isPending && update.variables?.readiness !== undefined} onClick={() => change({ readiness: ready ? "paused" : "ready" })}>
                {ready ? null : <IconPlay size={12} />}
                {ready ? b.pause : b.markReady}
              </Button>
            ) : null}
            {column === "backlog" ? (
              <span className="inline-flex">
                <button type="button" className={iconButton} aria-label={b.moveUp(item.issue_number)} title={b.moveUp(item.issue_number)} disabled={!up || update.isPending} onClick={() => up && change({ move: up })}>
                  <IconChevronRight size={14} className="-rotate-90" />
                </button>
                <button type="button" className={iconButton} aria-label={b.moveDown(item.issue_number)} title={b.moveDown(item.issue_number)} disabled={!down || update.isPending} onClick={() => down && change({ move: down })}>
                  <IconChevronRight size={14} className="rotate-90" />
                </button>
              </span>
            ) : null}
            {column === "closed" && canRequeue(item) ? (
              <Button variant="secondary" className="h-7 px-2.5 text-xs" loading={update.isPending} onClick={() => change({ requeue: true })}>
                <IconRefresh size={12} /> {b.retry}
              </Button>
            ) : null}
            <button type="button" className={`${iconButton} ml-auto`} aria-label={`${b.remove} #${item.issue_number}`} title={b.remove} onClick={() => onRemove(item)}>
              <IconX size={14} />
            </button>
          </div>
        ) : null}
      </article>
    </li>
  );
}
