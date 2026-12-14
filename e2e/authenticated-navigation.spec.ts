import { test, expect } from "@playwright/test";

test("login and load core operational modules", async ({ page }) => {
  const email = process.env.SERVICEOS_E2E_EMAIL;
  const password = process.env.SERVICEOS_E2E_PASSWORD;

  if (!email || !password) {
    test.skip(true, "Set E2E credentials first.");
    return;
  }

  await page.goto("/login");

  const emailInput = page.getByLabel("Work email");
  const passwordInput = page.locator('input[type="password"]');

  await expect(emailInput).toBeVisible();
  await emailInput.fill(email);
  await passwordInput.fill(password);

  const [response] = await Promise.all([
    page.waitForResponse(
      r => r.url().includes("/api/auth/login") && r.request().method() === "POST"
    ),
    page.getByRole("button", { name: /^sign in$/i }).click(),
  ]);

  const payload = await response.json().catch(() => ({}));

  console.log("LOGIN API STATUS:", response.status());
  console.log("LOGIN API MESSAGE:", payload.message ?? payload.error ?? "No message");

  expect(response.status()).toBe(200);

  await expect(page).toHaveURL(/\/overview/, { timeout: 20000 });

  for (const [path, heading] of [
    ["/customers", "Customers"],
    ["/assets", "Assets"],
    ["/service-requests", "Service requests"],
    ["/jobs", "Jobs & scheduling"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(/workspace unavailable/i)).toHaveCount(0);
    console.log("PASSED:", path);
  }
});
