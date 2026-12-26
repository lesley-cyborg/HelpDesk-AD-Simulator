import { test, expect } from "@playwright/test";

test("LDAP search returns Finance users and disabled users via bit-AND", async ({ page }) => {
  await page.goto("/");
  
  // Wait for the sidebar tree to load
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByText("ACTIVE DIRECTORY")).toBeVisible();

  // Open the Find dialog
  await page.getByRole("button", { name: "🔍 Find..." }).click();
  const dialog = page.getByRole("dialog").or(page.locator(".fixed.inset-0"));
  await expect(dialog).toBeVisible();

  // 1. Custom Search: Department is exactly Finance
  await dialog.getByRole("combobox").first().selectOption("department"); // Field
  await dialog.getByRole("combobox").nth(1).selectOption("equals");      // Condition
  await dialog.getByPlaceholder("Value").fill("Finance");                 // Value
  await dialog.getByRole("button", { name: "Add" }).click();
  await dialog.getByRole("button", { name: "Find Now" }).click();
  
  await expect(dialog.getByText("10 item(s) found")).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "Finance" }).first()).toBeVisible();
  
  // Should show 10 results
  await expect(dialog.getByText("10 item(s) found")).toBeVisible();

  // 2. Clear and do a bitwise AND for disabled users
  await dialog.getByRole("button", { name: "Clear" }).click();
  await dialog.getByRole("combobox").first().selectOption("userAccountControl");
  await dialog.getByRole("combobox").nth(1).selectOption("bitAnd");
  await dialog.getByPlaceholder("Value").fill("2"); // ACCOUNTDISABLE bit
  await dialog.getByRole("button", { name: "Add" }).click();
  await dialog.getByRole("button", { name: "Find Now" }).click();
  
  await expect(dialog.getByText("2 item(s) found")).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "Guest", exact: true })).toBeVisible();
  await expect(dialog.getByRole("cell", { name: "krbtgt", exact: true })).toBeVisible();
  
  // Check for Guest and krbtgt in the search results list (not the tree)
  //const searchResults = sidebar.locator("ul.space-y-1").last();
  //await expect(searchResults.getByText("Guest", { exact: true })).toBeVisible();
  //await expect(searchResults.getByText("krbtgt", { exact: true })).toBeVisible();
});