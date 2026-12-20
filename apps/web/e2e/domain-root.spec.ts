import { test, expect } from "@playwright/test";

// P0 acceptance: DB -> API -> web round-trip. Scoped to <main> and exact where
// needed, because the sidebar tree also renders "novatide.local" text.
test("UI renders the domain root fetched from the API", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("nav-domain-root")).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "novatide.local" })).toBeVisible();
  await expect(main.getByText("NOVATIDE", { exact: true })).toBeVisible();
  await expect(main.getByText("DC=novatide,DC=local")).toBeVisible();
});

// P1a slice: selecting a directory object opens its properties (DN/SID/UAC).
test("clicking a directory object opens its properties", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Administrator" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Object Properties" })).toBeVisible();
  await expect(main.getByText(/S-1-5-21-/)).toBeVisible();
  await expect(main.getByText("DONT_EXPIRE_PASSWORD")).toBeVisible();
});

test("identity simulator records a successful logon and its audit event", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-identity-lockout").click();
  const panel = page.getByTestId("identity-lockout");
  await expect(panel).toBeVisible();
  await panel.getByLabel("Account").selectOption("user-administrator");
  await panel.getByLabel("Domain controller").selectOption("dc-nvt-dc01");
  await panel.getByRole("button", { name: "Simulate valid credential" }).click();
  await expect(panel.getByTestId("logon-result")).toHaveText("Logon succeeded.");
  await expect(panel.getByText(/Event 4624/).first()).toBeVisible();
  await expect(panel.getByTestId("replication-metadata").getByText(/lastLogonTimestamp/).first()).toBeVisible();
});