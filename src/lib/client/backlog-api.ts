// Browser client for a tenant's backlog (openflows#676): the GitHub issues agents
// may work on. It sits on api.ts's `request`, so it inherits the same-origin proxy,
// Manager's session-bound CSRF token on writes, a per-action Idempotency-Key and the
// ConsoleError shape. Writes send the item `version` the caller last saw; Manager
// answers a stale one with VERSION_CONFLICT. Kept in its own file, apart from the
// organisation and tenant calls in api.ts, because it is a separate domain.
import type { BacklogItem, BacklogList, BacklogUpdate, CandidatePage } from "../manager/backlog.ts";
import { request } from "./api.ts";

const backlog = (orgId: string, tenantId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/tenants/${encodeURIComponent(tenantId)}/backlog`;

export const backlogApi = {
  list: (orgId: string, tenantId: string) => request<BacklogList>("GET", backlog(orgId, tenantId)),
  candidates: (orgId: string, tenantId: string, page = 1) =>
    request<CandidatePage>("GET", `${backlog(orgId, tenantId)}/candidates?page=${page}`),
  add: (orgId: string, tenantId: string, input: { issue_number: number; ready: boolean }, key?: string) =>
    request<BacklogItem>("POST", backlog(orgId, tenantId), input, key),
  update: (orgId: string, tenantId: string, itemId: string, patch: BacklogUpdate, key?: string) =>
    request<BacklogItem>("PATCH", `${backlog(orgId, tenantId)}/${encodeURIComponent(itemId)}`, patch, key),
  remove: (orgId: string, tenantId: string, itemId: string) =>
    request<BacklogItem>("DELETE", `${backlog(orgId, tenantId)}/${encodeURIComponent(itemId)}`),
};
