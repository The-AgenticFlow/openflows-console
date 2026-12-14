// TanStack Query hooks for a tenant's backlog. Keys are scoped by organisation and
// tenant ID so cached data from one never renders in another. While the tenant
// runs the board refreshes every 10s so cards follow the agents; a stopped tenant
// shows its last report without polling. Mutations refresh the board when they
// settle, also on failure: a VERSION_CONFLICT means the board on screen is stale.
"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { backlogApi } from "./backlog-api";

export const backlogKey = (orgId: string, tenantId: string) => ["org", orgId, "tenant", tenantId, "backlog"] as const;

export const useBacklog = (orgId: string, tenantId: string, live: boolean) =>
  useQuery({ queryKey: backlogKey(orgId, tenantId), queryFn: () => backlogApi.list(orgId, tenantId), retry: false, refetchInterval: live ? 10_000 : false });

/** Open GitHub issues that can be added, page by page ("Load more"), fetched only while the add dialog is open. */
export const useBacklogCandidates = (orgId: string, tenantId: string, enabled: boolean) =>
  useInfiniteQuery({
    queryKey: [...backlogKey(orgId, tenantId), "candidates"] as const,
    queryFn: ({ pageParam }) => backlogApi.candidates(orgId, tenantId, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => last.next_page ?? undefined,
    enabled,
    retry: false,
  });

export function useBacklogMutation<V, R>(orgId: string, tenantId: string, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => void qc.invalidateQueries({ queryKey: backlogKey(orgId, tenantId) }) });
}
