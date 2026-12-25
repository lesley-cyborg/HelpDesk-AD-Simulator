import { test, expect } from "@playwright/test";

test("LDAP search returns Finance users and disabled users via bit-AND", async ({ page }) => {
  await page.goto("/");
  
  // Wait for the sidebar tree to load
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByText("ACTIVE DIRECTORY")).toBeVisible();

  // Brief acceptance: (&(objectClass=user)(department=Finance))
  const findBox = sidebar.getByPlaceholder("(objectClass=user)");
  await findBox.fill("(&(objectClass=user)(department=Finance))");
  await sidebar.getByRole("button", { name: "Search" }).click();
  
  // Should show 10 results
  await expect(sidebar.getByText("10 results")).toBeVisible();

  // Disabled users via bit-AND: (userAccountControl:1.2.840.113556.1.4.803:=2)
  await findBox.fill("(userAccountControl:1.2.840.113556.1.4.803:=2)");
  await sidebar.getByRole("button", { name: "Search" }).click();
  await expect(sidebar.getByText("2 results")).toBeVisible();
  
  // Check for Guest and krbtgt in the search results list (not the tree)
  const searchResults = sidebar.locator("ul.space-y-1").last();
  await expect(searchResults.getByText("Guest", { exact: true })).toBeVisible();
  await expect(searchResults.getByText("krbtgt", { exact: true })).toBeVisible();
});