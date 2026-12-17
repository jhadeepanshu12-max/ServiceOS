import { test, expect, type Page } from "@playwright/test";

const email = process.env.SERVICEOS_E2E_EMAIL;
const password = process.env.SERVICEOS_E2E_PASSWORD;

test.skip(!email || !password, "Set SERVICEOS_E2E_EMAIL and SERVICEOS_E2E_PASSWORD to run authenticated Procurement UI tests.");

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email!);
  await page.locator('input[type="password"]').fill(password!);

  const [loginResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/auth/login") && response.request().method() === "POST"),
    page.getByRole("button", { name: /^sign in$/i }).click(),
  ]);
  expect(loginResponse.status()).toBe(200);

  // Accounts with multiple workspaces are asked to choose one after credentials are accepted.
  const workspaceChoice = page.locator("button").filter({ has: page.locator("svg") }).first();
  if (await page.getByText("Choose your workspace.").isVisible().catch(() => false)) {
    await workspaceChoice.click();
    await page.getByRole("button", { name: /^continue$/i }).click();
  }
  await expect(page).toHaveURL(/\/overview/, { timeout: 20_000 });
}

test.describe("Procurement UI smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await page.goto("/procurement");
    await expect(page.getByRole("heading", { name: "Procurement & suppliers" })).toBeVisible();
    await expect(page.getByText(/workspace unavailable/i)).toHaveCount(0);
    await expect(page.getByRole("navigation").getByRole("button", { name: "Purchase orders" })).toBeVisible();
  });

  test("renders all procurement registers and switches between tabs", async ({ page }) => {
    const tabs = ["Purchase orders", "Suppliers", "Goods receipts", "Purchase returns"];
    for (const tab of tabs) {
      await page.getByRole("navigation").getByRole("button", { name: tab }).click();
      await expect(page.getByRole("navigation").getByRole("button", { name: tab })).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "Supplier return register" })).toBeVisible();
  });

  test("opens supplier creation form and exposes required fields", async ({ page }) => {
    await page.getByRole("navigation").getByRole("button", { name: "Suppliers" }).click();
    await page.getByRole("button", { name: "Add supplier" }).click();
    await expect(page.getByRole("heading", { name: "Add supplier" })).toBeVisible();
    await expect(page.getByLabel("Supplier code")).toBeVisible();
    await expect(page.getByLabel("Supplier name")).toBeVisible();
    await expect(page.getByLabel("Phone")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: "Add supplier" })).toHaveCount(0);
  });

  test("opens purchase order form with supplier, part and quantity inputs", async ({ page }) => {
    await page.getByRole("button", { name: "Create purchase order" }).click();
    await expect(page.getByRole("heading", { name: "Create purchase order" })).toBeVisible();
    await expect(page.getByLabel("Supplier")).toBeVisible();
    await expect(page.getByLabel("Part")).toBeVisible();
    await expect(page.getByLabel("Quantity")).toBeVisible();
    await expect(page.getByLabel("Unit cost")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
  });
});
