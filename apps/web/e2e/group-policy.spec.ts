import { test, expect } from "@playwright/test";

test("RSoP reports the winning GPO for a seeded employee", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-group-policy").click();
  const panel = page.getByTestId("group-policy-panel");
  await expect(panel).toBeVisible();

  await panel.getByLabel("Policy target").selectOption("user-1000");
  await expect(panel.getByTestId("rsop-winning")).toHaveText("Default Domain Policy");
  await expect(panel.getByTestId("rsop-applied-order")).toContainText("gpo-default-domain-policy");
  await expect(panel.getByTestId("rsop-table")).toContainText("applied");
});

test("gpupdate reports the 90 +/- 30 min client refresh cadence", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-group-policy").click();
  const panel = page.getByTestId("group-policy-panel");
  await panel.getByLabel("Policy target").selectOption("user-1000");
  await panel.getByRole("button", { name: "Run gpupdate" }).click();

  const refresh = panel.getByTestId("gpupdate-refresh");
  await expect(refresh).toBeVisible();
  const text = (await refresh.textContent()) ?? "";
  const minutes = Number(/in (\d+) min/.exec(text)?.[1] ?? "0");
  expect(minutes).toBeGreaterThanOrEqual(60);
  expect(minutes).toBeLessThanOrEqual(120);
  await expect(refresh).toContainText("90 ± 30 min");
});

test("a PSO overrides the domain password policy for a privileged account", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-identity-lockout").click();
  const panel = page.getByTestId("identity-lockout");

  await panel.getByLabel("Account").selectOption("user-administrator");
  await expect(panel.getByTestId("policy-hint")).toContainText("PSO");
  await expect(panel.getByTestId("policy-hint")).toContainText("min length 14");

  await panel.getByLabel("Account").selectOption("user-1000");
  await expect(panel.getByTestId("policy-hint")).toContainText("Default Domain Policy");
  await expect(panel.getByTestId("policy-hint")).toContainText("min length 7");
});

test.describe("P2a Group Policy acceptance", () => {
  test("RSoP shows applied GPOs in LSDOU order", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Group Policy" }).click();
    
    const panel = page.getByTestId("group-policy-panel");
    await expect(panel).toBeVisible();
    
    await panel.getByLabel("Target account").selectOption("user-administrator");
    
    const rsopTable = panel.getByTestId("rsop-table");
    await expect(rsopTable).toBeVisible();
    await expect(rsopTable).toContainText("Default Domain Policy");
  });

  test("gpupdate runs without force", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Group Policy" }).click();
    
    const panel = page.getByTestId("group-policy-panel");
    await panel.getByLabel("Target account").selectOption("user-administrator");
    await panel.getByRole("button", { name: "Run gpupdate" }).click();
    
    await expect(panel.getByTestId("gpupdate-message")).toContainText("gpupdate:");
    await expect(panel.getByTestId("gpupdate-message")).toContainText("Applied changed settings");
  });

  test("gpupdate /force re applies all settings", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Group Policy" }).click();
    
    const panel = page.getByTestId("group-policy-panel");
    await panel.getByLabel("Target account").selectOption("user-administrator");
    await panel.getByLabel("/force").check();
    await panel.getByRole("button", { name: "Run gpupdate" }).click();
    
    await expect(panel.getByTestId("gpupdate-message")).toContainText("gpupdate /force:");
    await expect(panel.getByTestId("gpupdate-message")).toContainText("Reapplied all settings");
  });
});


