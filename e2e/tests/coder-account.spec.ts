// Verify the mobile overview leads to the signed-in user's Manager-provided Coder deployment.
import { expect, test } from "@playwright/test";

import { ORG_SLUG, signIn } from "../fixtures";

test("opens the linked Coder deployment from the organisation overview", async ({ page, context }) => {
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  const deployment = "https://coder.example.test/";
  await page.route("**/api/v1/auth/coder", (route) => route.fulfill({
    json: { configured: true, account: { id: "linked-user", deployment } },
  }));
  await page.route(deployment, (route) => route.fulfill({ body: "Coder" }));

  await page.goto(`/o/${ORG_SLUG}`);
  await page.getByRole("link", { name: "Coder account", exact: true }).click();
  await expect(page).toHaveURL(/\/account#coder$/);
  await page.getByRole("link", { name: "Open Coder console" }).click();
  await expect(page).toHaveURL(deployment);
});
