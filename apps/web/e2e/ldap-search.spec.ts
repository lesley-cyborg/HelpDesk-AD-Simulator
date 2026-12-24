import { test, expect } from "@playwright/test";

test("LDAP search returns Finance users and disabled users via bit-AND", async ({ page }) => {
  await page.goto("/");
  const panel = page.getByTestId("identity-lockout");
  await expect(panel).toBeVisible();

  // Brief acceptance: (&(objectClass=user)(department=Finance))
  await panel.getByLabel("LDAP filter").fill("(&(objectClass=user)(department=Finance))");
  await panel.getByRole("button", { name: "Search" }).click();
  await expect(panel.getByText("10 results")).toBeVisible();

  // Disabled users via bit-AND: (userAccountControl:1.2.840.113556.1.4.803:=2)
  await panel.getByLabel("LDAP filter").fill("(userAccountControl:1.2.840.113556.1.4.803:=2)");
  await panel.getByRole("button", { name: "Search" }).click();
  await expect(panel.getByText("2 results")).toBeVisible();
  await expect(panel.getByText("Guest")).toBeVisible();
  await expect(panel.getByText("krbtgt")).toBeVisible();
});