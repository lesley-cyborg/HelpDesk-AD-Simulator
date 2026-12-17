import { test, expect } from "@playwright/test";

// P0 acceptance: the walking skeleton round-trips data from DB -> API -> web.
// Playwright's webServer (playwright.config.ts) boots API + web before the test.
test("UI renders the domain root fetched from the API", async ({ page }) => {
  await page.goto("/");
  // Sidebar item is enabled (clickable); the card shows the seeded DNS name.
  await expect(page.getByTestId("nav-domain-root")).toBeVisible();
  await expect(page.getByRole("heading", { name: "novatide.local" })).toBeVisible();
  await expect(page.getByText("NOVATIDE")).toBeVisible();
  await expect(page.getByText("DC=novatide,DC=local")).toBeVisible();
});