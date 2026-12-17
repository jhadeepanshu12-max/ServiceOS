import { test, expect, type Page } from "@playwright/test";

const email = process.env.SERVICEOS_E2E_EMAIL;
const password = process.env.SERVICEOS_E2E_PASSWORD;

function attachBrowserDiagnostics(page: Page) {
  page.on("pageerror", (error) => {
    console.error("[E2E browser pageerror]", error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      console.error("[E2E browser console]", message.text());
    }
  });
  page.on("requestfailed", (request) => {
    console.error(
      "[E2E request failed]",
      request.method(),
      request.url(),
      request.failure()?.errorText ?? "unknown error",
    );
  });
}

async function signIn(page: Page) {
  if (!email || !password) {
    test.skip(true, "Set SERVICEOS_E2E_EMAIL and SERVICEOS_E2E_PASSWORD first.");
  }

  attachBrowserDiagnostics(page);
  await page.goto("/login", { waitUntil: "domcontentloaded" });

  const emailInput = page.getByLabel("Work email");
  const passwordInput = page.locator('input[type="password"]');
  const signInButton = page.getByRole("button", { name: /^sign in$/i });

  await expect(emailInput).toBeVisible();
  await expect(passwordInput).toBeVisible();
  await emailInput.fill(email!);
  await passwordInput.fill(password!);
  await expect(signInButton).toBeEnabled();

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/login") &&
      response.request().method() === "POST",
    { timeout: 20_000 },
  );

  await signInButton.click();

  let response;
  try {
    response = await responsePromise;
  } catch (error) {
    const currentUrl = page.url();
    const visibleAlert = await page.getByRole("alert").allTextContents().catch(() => []);
    throw new Error(
      `Login POST was not observed. URL=${currentUrl}; alerts=${JSON.stringify(visibleAlert)}. ` +
      `Check browser diagnostics above for hydration/runtime errors. Original: ${String(error)}`,
    );
  }

  const payload = await response.json().catch(() => ({}));
  console.log("LOGIN API STATUS:", response.status());
  console.log("LOGIN API MESSAGE:", payload.message ?? payload.error ?? "No message");
  expect(response.status(), JSON.stringify(payload)).toBe(200);

  // The app asks the user to choose a workspace when the account has multiple memberships.
  const workspaceHeading = page.getByRole("heading", { name: "Choose your workspace." });
  if (await workspaceHeading.isVisible().catch(() => false)) {
    const workspaceButtons = page.locator("form button[type='button']");
    await expect(workspaceButtons.first()).toBeVisible();
    await workspaceButtons.first().click();
    await page.getByRole("button", { name: /^continue to workspace$/i }).click();
  }

  await expect(page).toHaveURL(/\/overview(?:$|\?)/, { timeout: 20_000 });
}

test("login and load core operational modules", async ({ page }) => {
  test.skip(!email || !password, "Set E2E credentials first.");
  await signIn(page);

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
