// Tenant page: the backlog board (openflows#677). Agents only work on issues on
// this board, so the tests check that every card lands in the column Manager's
// progress implies (Done only for a merged PR, failures in the Closed lane),
// that adding issues goes through Manager and adds them paused by default, that
// an empty backlog explains why agents are idle, that moves are keyboard
// buttons, that the board is translated, and that tenant creation explains
// where agents get their work.
import { expect, type Page, test } from "@playwright/test";

import { ORG_SLUG, setLocale, signIn, TENANT_ID } from "../fixtures";

const TENANT_URL = `/o/${ORG_SLUG}/tenants/${TENANT_ID}`;
const BACKLOG_API = `**/api/v1/organizations/*/tenants/${TENANT_ID}/backlog`;

test.beforeEach(async ({ context }) => {
  await signIn(context);
  // The first-visit guided tour covers the page; these tests click, so mark it seen.
  await context.addInitScript(() => localStorage.setItem("of_tour_v1_done", "1"));
});

const column = (page: Page, name: RegExp) => page.getByRole("region", { name });

test("each issue sits in the column its progress implies", async ({ page }) => {
  await page.goto(TENANT_URL);
  await expect(page.getByRole("heading", { name: "Backlog", exact: true }).first()).toBeVisible();

  const backlog = column(page, /^Backlog/);
  await expect(backlog.getByRole("article", { name: "Add search to the dashboard" }).getByText("Ready")).toBeVisible();
  await expect(backlog.getByRole("article", { name: "Export reports as CSV" }).getByText("Paused")).toBeVisible();

  const progress = column(page, /^In progress/);
  await expect(progress.getByRole("article", { name: "Fix login redirect" })).toContainText("Forge is on it");

  const review = column(page, /^In review/);
  await expect(review.getByRole("link", { name: "PR #21" })).toHaveAttribute("href", "https://github.com/e2e-user/finewa/pull/21");

  const blocked = column(page, /^Needs input/);
  await expect(blocked.getByRole("article", { name: "Payments webhook" })).toContainText("needs a decision from a person");

  const done = column(page, /^Done/);
  await expect(done.getByRole("article")).toHaveCount(1);
  await expect(done.getByRole("article", { name: "Typo in footer" })).toContainText("Merged");

  // A failed run is not Done: it waits, collapsed, in the Closed lane with a retry.
  await page.getByText("Closed (1)").click();
  const failed = page.getByRole("article", { name: "Old migration" });
  await expect(failed).toContainText("tried several times");
  await expect(failed.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("queued items are reordered with labelled buttons, not by dragging", async ({ page }) => {
  await page.goto(TENANT_URL);
  const first = page.getByRole("article", { name: "Add search to the dashboard" });
  await expect(first.getByRole("button", { name: "Move #14 up" })).toBeDisabled();
  const moved = page.waitForRequest((r) => r.method() === "PATCH" && r.url().includes("/backlog/"));
  await first.getByRole("button", { name: "Move #14 down" }).click();
  expect((await moved).postDataJSON()).toEqual({ version: 1, move: { after: "00000000-0000-4000-8000-000000000015" } });
});

test("adding issues lists open issues and adds the chosen ones paused", async ({ page }) => {
  await page.goto(TENANT_URL);
  await page.getByRole("button", { name: "Add issues" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add issues to the backlog" });
  await expect(dialog.getByRole("checkbox", { name: /#14/ })).toBeDisabled();
  await expect(dialog.getByText("On the board")).toBeVisible();

  await dialog.getByRole("checkbox", { name: /Add audit log export/ }).check();
  const added = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/backlog"));
  await dialog.getByRole("button", { name: "Add 1 issue" }).click();
  const request = await added;
  expect(request.postDataJSON()).toEqual({ issue_number: 20, ready: false });
  expect(request.headers()["idempotency-key"]).toBeTruthy();
  await expect(page.getByText("1 issue added to the backlog")).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("an empty backlog explains why agents are idle and how to fix it", async ({ page }) => {
  await page.route(BACKLOG_API, (route) => route.fulfill({ json: { items: [], enforced: true, tenant_state: "running" } }));
  await page.goto(TENANT_URL);
  await expect(page.getByText("No work for the agents yet")).toBeVisible();
  await expect(page.getByText("Agents only pick up GitHub issues you add to this backlog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add issues" })).toHaveCount(2);
});

test("a Manager without backlogs shows the board as not available", async ({ page }) => {
  await page.route(BACKLOG_API, (route) => route.fulfill({ status: 404, json: { error: { code: "RESOURCE_NOT_FOUND", message: "not found", retryable: false } } }));
  await page.goto(TENANT_URL);
  await expect(page.getByText("Backlog not available")).toBeVisible();
  await expect(page.getByText("Agent activity")).toBeVisible();
});

test("the board is translated", async ({ page, context }) => {
  await setLocale(context, "fr");
  await page.goto(TENANT_URL);
  await expect(column(page, /^En revue/)).toBeVisible();
  await expect(column(page, /^Décision requise/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter des issues" })).toBeVisible();
});

test("creating a tenant explains that agents work from its backlog", async ({ page }) => {
  await page.goto(`/o/${ORG_SLUG}/tenants/new`);
  await expect(page.getByText("Agents work only on GitHub issues you add to the tenant's backlog")).toBeVisible();
});
