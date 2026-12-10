// TenantDetail puts agent work and the latest operation first. The backlog board
// (what agents may work on) spans the page under the header, from provisioning on,
// so a new tenant can be given work before it runs. Runtime diagnostics sit
// alongside that work, with support identifiers and lifecycle help in disclosures.
// Operation progress comes from Manager so it survives reloads. A missing tenant
// shows a terminal state after deletion.
"use client";

import { useState } from "react";

import type { ConsoleError } from "@/lib/client/api";
import { useRepositoryNames, useTenant, useTenantStatus } from "@/lib/client/queries";
import { canOperate, isOperationActive, type TenantAction } from "@/lib/manager/contract";
import { useT } from "@/lib/preferences/client";

import { OperationProgress } from "../operation-progress";
import { useConsole } from "../shell/console-context";
import { LinkButton } from "../ui/button";
import { IconActivity, IconGithub, IconTerminal } from "../ui/icons";
import { Card, CardHeader, EmptyState, ErrorNotice, Field, Skeleton } from "../ui/primitives";
import { AgentActivityCard } from "./agent-activity";
import { BacklogBoard } from "./backlog-board";
import { RuntimeHealthCard } from "./runtime-health";
import { TenantActions } from "./tenant-actions";
import { StateBadge, useStateName } from "./tenant-status";

const ACTIONS: TenantAction[] = ["start", "stop", "clean", "delete"];

export function TenantDetail({ tenantId }: Readonly<{ tenantId: string }>) {
  const { org, orgId, role } = useConsole();
  const { t } = useT();
  const stateName = useStateName();
  const tenant = useTenant(orgId, tenantId);
  const status = useTenantStatus(orgId, tenantId);
  const repoNames = useRepositoryNames(orgId);
  const [started, setStarted] = useState<string | null>(null);
  const listHref = `/o/${org.slug}/tenants`;

  if (tenant.isPending) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-28 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      </div>
    );
  }
  if (tenant.error) {
    const e = tenant.error as ConsoleError;
    if (e.status === 404 || e.code === "RESOURCE_NOT_FOUND") {
      return <Card><EmptyState title={t.tenant.notFound} description={t.tenant.notFoundBody} action={<LinkButton href={listHref}>{t.tenant.backToTenants}</LinkButton>} /></Card>;
    }
    return <ErrorNotice error={e} onRetry={() => void tenant.refetch()} />;
  }

  const tn = tenant.data;
  const operationId = started ?? status.data?.latest_operation?.id ?? null;
  const workspaces = status.data?.workspaces ?? [];
  const totalWorkspaces = workspaces.reduce((n, w) => n + w.count, 0);
  const repoName = repoNames.get(String(tn.github_repository_id));

  return (
    <div className="space-y-6">
      <section className="border-b border-border pb-4">
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-semibold tracking-tight">{tn.slug}</h1>
                <StateBadge tenant={tn} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                {repoName ? (
                  <a href={`https://github.com/${repoName}`} target="_blank" rel="noopener noreferrer" title={t.tenant.openOnGithub} className="inline-flex items-center gap-1.5 font-mono text-[13px] text-foreground hover:underline">
                    <IconGithub size={14} /> {repoName}
                  </a>
                ) : null}
              </p>
            </div>
          </div>
          <TenantActions tenant={tn} busy={!!status.data?.latest_operation && isOperationActive(status.data.latest_operation.state)} onStarted={(id) => setStarted(id)} />
        </div>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {[[t.tenant.desired, stateName(tn.desired_state)], [t.tenant.fleetSize, tn.fleet_size], [t.tenant.workspaces, status.data ? totalWorkspaces : "—"]].map(([label, value]) => (
            <div key={label} className="flex gap-2"><dt className="text-muted">{label}</dt><dd className="font-medium">{value}</dd></div>
          ))}
        </dl>
      </section>

      {tn.observed_state !== "deleting" && tn.observed_state !== "deleted" ? <BacklogBoard tenant={tn} /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6 empty:hidden">
          {tn.observed_state === "running" ? <AgentActivityCard tenantId={tn.id} repoName={repoName} /> : null}
          {operationId ? (
            <Card>
              <CardHeader title={t.tenant.latestOperation} description={t.tenant.latestOperationBody} icon={<IconActivity size={15} />} />
              <div className="p-5"><OperationProgress key={operationId} operationId={operationId} canRetry={canOperate(role)} /></div>
            </Card>
          ) : null}

        </div>

        <div className="min-w-0 space-y-4">
          {tn.observed_state === "running" ? <RuntimeHealthCard tenantId={tn.id} runtime={status.data?.runtime} /> : null}
          <Card>
            <CardHeader title={t.tenant.runtime} description={t.tenant.runtimeBody} icon={<IconTerminal size={15} />} />
            {workspaces.length === 0 ? (
              <EmptyState title={t.tenant.noWorkspaces} description={t.tenant.noWorkspacesBody} />
            ) : (
              <ul className="divide-y divide-border">
                {workspaces.map((w) => (
                  <li key={w.state} className="flex items-center justify-between px-5 py-3 text-sm">
                    <span>{stateName(w.state)}</span>
                    <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-xs tabular-nums">{w.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <details className="rounded-md border border-border bg-surface">
            <summary className="cursor-pointer px-5 py-3 text-sm font-medium">{t.tenant.details}</summary>
            <dl className="divide-y divide-border px-5 py-4">
              <Field label={t.tenant.tenantId} copy={tn.id} mono>{tn.id.slice(0, 13)}…</Field>
              {repoName ? <Field label={t.tenant.repository} mono>{repoName}</Field> : null}
              <Field label={t.tenant.repositoryId} copy={String(tn.github_repository_id)} mono>{String(tn.github_repository_id)}</Field>
              <Field label={t.tenant.organisation}>{org.display_name}</Field>
            </dl>
          </details>

          <details className="rounded-md border border-border bg-surface">
            <summary className="cursor-pointer px-5 py-3 text-sm font-medium">{t.tenant.lifecycle}</summary>
            <dl className="divide-y divide-border">
              {ACTIONS.map((a) => (
                <div key={a} className="px-5 py-3">
                  <dt className={`text-sm font-medium ${a === "delete" ? "text-danger" : ""}`}>{t.tenant.actions[a].label}</dt>
                  <dd className="mt-0.5 text-[13px] leading-relaxed text-muted">{t.tenant.actions[a].effect}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      </div>
    </div>
  );
}
