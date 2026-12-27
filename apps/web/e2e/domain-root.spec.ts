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
// Read-only: safe to use Administrator here.
test("clicking a directory object opens its properties", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Administrator" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Object Properties" })).toBeVisible();
  await expect(main.getByText(/S-1-5-21-/)).toBeVisible();
  await expect(main.getByText("DONT_EXPIRE_PASSWORD")).toBeVisible();
});

// FIX 1: own fixture. Tests 4 and 5 mutate Administrator's password state, so
// this test uses a seeded employee that no other spec touches. Without this it
// inherits pwdLastSet=0 from the previous run and fails at the must-change gate.
test("identity simulator records a successful logon and its audit event", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-identity-lockout").click();
  const panel = page.getByTestId("identity-lockout");
  await expect(panel).toBeVisible();
  await panel.getByLabel("Account").selectOption("user-1000");
  await panel.getByLabel("Domain controller").selectOption("dc-nvt-dc01");
  await panel.getByRole("button", { name: "Simulate valid credential" }).click();
  await expect(panel.getByTestId("logon-result")).toHaveText("Logon succeeded.");
  await expect(panel.getByText(/Event 4624/).first()).toBeVisible();
  await expect(panel.getByTestId("replication-metadata").getByText(/lastLogonTimestamp/).first()).toBeVisible();
});

// Self-cleaning: ends with a change, which sets pwdLastSet to "now".
test("help desk reset forces a password change before logon succeeds", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-identity-lockout").click();
  const panel = page.getByTestId("identity-lockout");
  await panel.getByLabel("Account").selectOption("user-administrator");
  await panel.getByLabel("Domain controller").selectOption("dc-nvt-dc01");

  await panel.getByLabel("Identity verification note").fill("Verified employee ID and manager callback");
  await panel.getByRole("button", { name: "Reset password (4724)" }).click();
  await expect(panel.getByTestId("action-message")).toContainText("4724");

  // Correct credential, but pwdLastSet=0 => must change (0xC0000224).
  await panel.getByRole("button", { name: "Simulate valid credential" }).click();
  await expect(panel.getByTestId("logon-result")).toContainText("must be changed");

  await panel.getByRole("button", { name: "User changes password (4723)" }).click();
  await expect(panel.getByTestId("action-message")).toContainText("4723");

  await panel.getByRole("button", { name: "Simulate valid credential" }).click();
  await expect(panel.getByTestId("logon-result")).toHaveText("Logon succeeded.");
});

test("password policy rejects a weak reset and accepts a compliant one", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-identity-lockout").click();
  const panel = page.getByTestId("identity-lockout");
  await panel.getByLabel("Account").selectOption("user-administrator");
  await panel.getByLabel("Domain controller").selectOption("dc-nvt-dc01");
  await panel.getByLabel("Identity verification note").fill("Verified employee ID and manager callback");

  // Too short: admin reset still enforces minimum length.
  await panel.getByLabel("New password").fill("abc");
  await panel.getByRole("button", { name: "Reset password (4724)" }).click();
  // Administrator is in Domain Admins, so the privileged PSO raises the minimum to 14.
  await expect(panel.getByTestId("action-error")).toContainText("at least 14");

  // Compliant: accepted, and forces a change at next logon.
  await panel.getByLabel("New password").fill("Str0ng!Passphrase");
  await panel.getByRole("button", { name: "Reset password (4724)" }).click();
  await expect(panel.getByTestId("action-message")).toContainText("4724");

  await panel.getByRole("button", { name: "Simulate valid credential" }).click();
  await expect(panel.getByTestId("logon-result")).toContainText("must be changed");

  // FIX 2: teardown. Clear the must-change flag so the next run starts clean.
  // A change with NO new password touches only pwdLastSet — no hash, no history
  // row — so repeated runs never collide with password history.
  await panel.getByLabel("New password").fill("");
  await panel.getByRole("button", { name: "User changes password (4723)" }).click();
  await expect(panel.getByTestId("action-message")).toContainText("4723");
});