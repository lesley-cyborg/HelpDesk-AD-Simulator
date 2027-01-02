import { test, expect, type Page } from "@playwright/test";

// TreeView starts expanded only to depth 2 and onClick TOGGLES, so clicking an
// ancestor collapses it. Navigate with the Find dialog instead: it selects by
// id and has no expansion state to reason about.
async function openObjectByCn(page: Page, cn: string) {
  await page.getByTitle("Find Custom Search...").click();
  await page.getByPlaceholder("Value").fill(cn);
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("button", { name: "Find Now" }).click();
  await page.getByRole("cell", { name: cn, exact: true }).click();
}

test.describe("P2b Delegation UI", () => {
  test("shows tier badge for Tier-0 admin", async ({ page }) => {
    await page.goto("/");
    await openObjectByCn(page, "Tier0 Admin");

    const detail = page.getByTestId("object-detail");
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId("tier-badge")).toContainText("Tier 0");
    await expect(detail.getByText(/Protected account/i)).toBeVisible();
  });

  test("shows tier badge for Tier-1 help desk", async ({ page }) => {
    await page.goto("/");
    await openObjectByCn(page, "Help Desk Tier1");

    const detail = page.getByTestId("object-detail");
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId("tier-badge")).toContainText("Tier 1");
  });

  test("shows delegation section for Finance OU", async ({ page }) => {
    await page.goto("/");
    await openObjectByCn(page, "Finance");

    const detail = page.getByTestId("object-detail");
    await expect(detail).toBeVisible();

    const delegation = detail.getByTestId("delegation-section");
    await expect(delegation).toBeVisible();
    await expect(delegation).toContainText("resetPassword");
    await expect(delegation).toContainText("unlockAccount");
    await expect(delegation).toContainText("user-hd-tier1");
  });

  test("flags a Tier-0 credential on a Tier-2 workstation", async ({ page }) => {
    await page.goto("/");
    await openObjectByCn(page, "NVT-WS01");

    const detail = page.getByTestId("object-detail");
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId("tier-badge")).toContainText("Tier 2");

    const section = detail.getByTestId("tier-check-section");
    await section.getByLabel("Credential").selectOption("user-tier0-admin");
    await section.getByRole("button", { name: "Check tier crossing" }).click();

    const result = section.getByTestId("tier-check-result");
    await expect(result).toContainText("FLAGGED", { timeout: 30_000 });
    await expect(result).toContainText("credential exposure risk");

    // Same-tier credential on the same host is permitted.
    await section.getByLabel("Credential").selectOption("user-ws-tier2");
    await section.getByRole("button", { name: "Check tier crossing" }).click();
    await expect(result).toContainText("PERMITTED", { timeout: 30_000 });
  });
});