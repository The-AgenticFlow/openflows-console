// AddIssueDialog: choose open GitHub issues to put on a tenant's backlog. It
// lists the repository's open issues page by page from Manager (pull requests
// are already excluded there), marks the ones already on the board, filters by
// title or number, and adds the selected ones in order. Adding is not
// dispatching: items arrive paused unless the person ticks "mark ready", so an
// agent never starts on something by accident. Each issue keeps one
// Idempotency-Key across retries, so a double-submit cannot add it twice; a
// partial failure keeps retryable issues selected and explains why; an issue
// already added by another operator counts as satisfied. Built on
// the native <dialog> like ConfirmDialog (focus trap and Escape for free).
"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { ConsoleError } from "@/lib/client/api";
import { backlogApi } from "@/lib/client/backlog-api";
import { backlogKey, useBacklogCandidates } from "@/lib/client/backlog-queries";
import { useT } from "@/lib/preferences/client";

import { useConsole } from "../shell/console-context";
import { Button } from "../ui/button";
import { EmptyState, ErrorNotice, SearchInput, Skeleton } from "../ui/primitives";
import { useToast } from "../ui/toast";

export function AddIssueDialog({ tenantId, open, onClose }: Readonly<{ tenantId: string; open: boolean; onClose: () => void }>) {
  const { orgId } = useConsole();
  const { t } = useT();
  const d = t.backlog.dialog;
  const toast = useToast();
  const qc = useQueryClient();
  const ref = useRef<HTMLDialogElement>(null);
  const keysByIssue = useRef(new Map<number, string>());
  const candidates = useBacklogCandidates(orgId, tenantId, open);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ConsoleError | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const all = useMemo(() => candidates.data?.pages.flatMap((p) => p.items) ?? [], [candidates.data]);
  const needle = filter.trim().toLowerCase().replace(/^#/, "");
  const shown = needle ? all.filter((c) => c.title.toLowerCase().includes(needle) || String(c.number).startsWith(needle)) : all;
  const addable = all.filter((c) => !c.in_backlog);

  const reset = () => {
    setSelected(new Set());
    setFilter("");
    setReady(false);
    setError(null);
  };

  const toggle = (n: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  async function add() {
    setPending(true);
    setError(null);
    const failed = new Set<number>();
    let firstError: ConsoleError | null = null;
    let ok = 0;
    for (const n of [...selected].sort((a, b) => a - b)) {
      if (!keysByIssue.current.has(n)) keysByIssue.current.set(n, crypto.randomUUID());
      try {
        await backlogApi.add(orgId, tenantId, { issue_number: n, ready }, keysByIssue.current.get(n));
        keysByIssue.current.delete(n);
        ok += 1;
      } catch (e) {
        if (e instanceof ConsoleError && e.code === "BACKLOG_DUPLICATE") {
          keysByIssue.current.delete(n);
          continue;
        }
        failed.add(n);
        firstError ??= e instanceof ConsoleError ? e : new ConsoleError({
          code: "SERVICE_UNAVAILABLE", message: "Cannot reach OpenFlows.", status: 0,
          retryable: true, recovery: "Check your connection and try again.",
        });
        if (!(e instanceof ConsoleError) || !e.retryable) keysByIssue.current.delete(n);
      }
    }
    await qc.invalidateQueries({ queryKey: backlogKey(orgId, tenantId) });
    setPending(false);
    if (failed.size === 0) {
      if (ok > 0) toast.show({ kind: "success", title: d.added(ok) });
      reset();
      onClose();
      return;
    }
    if (ok > 0) toast.show({ kind: "info", title: d.partial(ok, failed.size) });
    setSelected(failed);
    setError(firstError);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="add-issues-title"
      aria-describedby="add-issues-desc"
      onClose={() => { reset(); onClose(); }}
      onCancel={(e) => { if (pending) e.preventDefault(); }}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-overlay"
    >
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); if (selected.size > 0 && !pending) void add(); }} className="flex max-h-[min(40rem,calc(100vh-4rem))] flex-col">
        <div className="space-y-3 border-b border-border p-5">
          <div>
            <h2 id="add-issues-title" className="text-base font-semibold">{d.title}</h2>
            <p id="add-issues-desc" className="mt-1 text-sm text-muted">{d.body}</p>
          </div>
          {all.length > 0 ? <SearchInput value={filter} onChange={setFilter} placeholder={d.searchPlaceholder} label={d.search} /> : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {candidates.isPending ? (
            <div className="space-y-2 p-5" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 rounded-lg" />)}</div>
          ) : candidates.error ? (
            <div className="p-5"><ErrorNotice error={candidates.error as ConsoleError} onRetry={() => void candidates.refetch()} /></div>
          ) : addable.length === 0 && !candidates.hasNextPage ? (
            <EmptyState title={d.none} description={d.noneBody} />
          ) : shown.length === 0 ? (
            <p className="p-5 text-sm text-muted">{d.noMatch}</p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((c) => (
                <li key={c.number}>
                  <label className={`flex items-start gap-3 px-5 py-2.5 text-sm ${c.in_backlog ? "opacity-60" : "cursor-pointer hover:bg-surface-muted"}`}>
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[var(--accent)]"
                      disabled={c.in_backlog || pending}
                      checked={selected.has(c.number)}
                      onChange={() => toggle(c.number)}
                    />
                    <span className="w-12 shrink-0 font-mono text-xs leading-5 text-muted">#{c.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block leading-5">{c.title}</span>
                      {c.labels && c.labels.length > 0 ? <span className="mt-0.5 block truncate text-xs text-subtle">{c.labels.join(" · ")}</span> : null}
                    </span>
                    {c.in_backlog ? <span className="shrink-0 text-xs text-muted">{d.inBacklog}</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {candidates.hasNextPage ? (
            <div className="border-t border-border px-5 py-3">
              <Button variant="ghost" loading={candidates.isFetchingNextPage} onClick={() => void candidates.fetchNextPage()}>{d.more}</Button>
            </div>
          ) : null}
        </div>

        <div className="space-y-3 border-t border-border p-5">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" checked={ready} disabled={pending} onChange={(e) => setReady(e.target.checked)} />
            <span>
              <span className="block font-medium">{d.markReady}</span>
              <span className="block text-xs text-muted">{d.markReadyHint}</span>
            </span>
          </label>
          {error ? <ErrorNotice error={error} /> : null}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose} disabled={pending}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary" loading={pending} disabled={selected.size === 0}>{selected.size > 0 ? d.add(selected.size) : t.backlog.add}</Button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
