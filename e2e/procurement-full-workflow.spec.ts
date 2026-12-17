import { test, expect, type Page } from "@playwright/test";

const email = process.env.SERVICEOS_E2E_EMAIL;
const password = process.env.SERVICEOS_E2E_PASSWORD;

test.skip(!email || !password, "Set SERVICEOS_E2E_EMAIL and SERVICEOS_E2E_PASSWORD to run authenticated Procurement E2E tests.");

type ApiResult<T = Record<string, unknown>> = { status: number; body: T & { error?: string; message?: string } };
type InventoryPart = { id: string; sku: string; name: string; stockLevels: { location: { id: string }; quantity: string }[] };
type Location = { id: string; name: string; isDefault: boolean };

function attachBrowserDiagnostics(page: Page) {
  page.on("pageerror", (error) => console.error("[E2E browser pageerror]", error.message));
  page.on("console", (message) => {
    if (message.type() === "error") console.error("[E2E browser console]", message.text());
  });
  page.on("requestfailed", (request) => {
    console.error("[E2E request failed]", request.method(), request.url(), request.failure()?.errorText ?? "unknown error");
  });
}

async function signIn(page: Page) {
  attachBrowserDiagnostics(page);
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Work email").fill(email!);
  await page.locator('input[type="password"]').fill(password!);

  const responsePromise = page.waitForResponse(
    (response) => response.url().includes("/api/auth/login") && response.request().method() === "POST",
    { timeout: 20_000 },
  );
  await page.getByRole("button", { name: /^sign in$/i }).click();

  let loginResponse;
  try {
    loginResponse = await responsePromise;
  } catch (error) {
    const alerts = await page.getByRole("alert").allTextContents().catch(() => []);
    throw new Error(`Login POST was not observed. URL=${page.url()}; alerts=${JSON.stringify(alerts)}. ` +
      `Check browser diagnostics above. Original: ${String(error)}`);
  }

  const loginBody = await loginResponse.json().catch(() => ({}));
  console.log("LOGIN API STATUS:", loginResponse.status());
  expect(loginResponse.status(), JSON.stringify(loginBody)).toBe(200);

  if (await page.getByRole("heading", { name: "Choose your workspace." }).isVisible().catch(() => false)) {
    const workspaceButtons = page.locator("form button[type='button']");
    await expect(workspaceButtons.first()).toBeVisible();
    await workspaceButtons.first().click();
    await page.getByRole("button", { name: /^continue to workspace$/i }).click();
  }
  await expect(page).toHaveURL(/\/overview(?:$|\?)/, { timeout: 20_000 });
}

async function api<T>(page: Page, tenantId: string, path: string, method = "GET", payload?: unknown): Promise<ApiResult<T>> {
  return page.evaluate(async ({ path, method, payload, tenantId }) => {
    const response = await fetch(path, {
      method,
      headers: { "content-type": "application/json", "x-tenant-id": tenantId },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const text = await response.text();
    let body: unknown;
    try { body = text ? JSON.parse(text) : {}; }
    catch { body = { error: text || "Non-JSON response" }; }
    return { status: response.status, body };
  }, { path, method, payload, tenantId }) as Promise<ApiResult<T>>;
}

test.describe("Procurement complete business workflow", () => {
  test("supplier -> purchase order -> partial/final receipt -> inventory -> supplier return", async ({ page }) => {
    // This test creates uniquely named records; it does not delete or reset existing data.
    let tenantId = "";
    page.on("request", (request) => {
      if (request.url().includes("/api/inventory?pageSize=100")) {
        tenantId = request.headers()["x-tenant-id"] ?? tenantId;
      }
    });

    await signIn(page);
    await page.goto("/procurement");
    await expect(page.getByRole("heading", { name: "Procurement & suppliers" })).toBeVisible();
    await expect.poll(() => tenantId, {
      message: "Procurement page should load inventory with the active tenant header",
      timeout: 20_000,
    }).not.toBe("");

    const partsResult = await api<{ data: InventoryPart[] }>(page, tenantId, "/api/inventory?pageSize=100");
    const locationsResult = await api<{ data: Location[] }>(page, tenantId, "/api/inventory/locations?pageSize=100");
    expect(partsResult.status, JSON.stringify(partsResult.body)).toBe(200);
    expect(locationsResult.status, JSON.stringify(locationsResult.body)).toBe(200);

    const part = partsResult.body.data?.[0];
    const location = locationsResult.body.data?.find((item) => item.isDefault) ?? locationsResult.body.data?.[0];
    test.skip(!part || !location,
      `Full workflow needs an active inventory part and stock location. Parts=${partsResult.body.data?.length ?? 0}; locations=${locationsResult.body.data?.length ?? 0}.`);

    const baselineStock = (part!.stockLevels ?? [])
      .filter((level) => level.location.id === location!.id)
      .reduce((sum, level) => sum + Number(level.quantity), 0);
    const unique = `${Date.now()}`;

    const supplierResult = await api<{ data: { id: string; supplierCode: string } }>(page, tenantId, "/api/procurement/suppliers", "POST", {
      supplierCode: `E2E-${unique}`,
      name: `E2E Supplier ${unique}`,
      contactName: "Automation",
      email: `procurement-e2e-${unique}@example.test`,
      phone: `9${unique.slice(-9).padStart(9, "0")}`,
      paymentTermsDays: 30,
    });
    expect(supplierResult.status, JSON.stringify(supplierResult.body)).toBe(201);
    const supplierId = supplierResult.body.data.id;

    const orderResult = await api<{ data: { id: string; status: string; items: { id: string }[] } }>(page, tenantId, "/api/procurement/purchase-orders", "POST", {
      supplierId,
      notes: `Automated E2E workflow ${unique}`,
      items: [{ partId: part!.id, quantity: 10, unitCost: 25, taxRate: 0 }],
    });
    expect(orderResult.status, JSON.stringify(orderResult.body)).toBe(201);
    const orderId = orderResult.body.data.id;
    const orderItemId = orderResult.body.data.items[0].id;
    expect(orderResult.body.data.status).toBe("DRAFT");

    const submitResult = await api<{ data: { status: string } }>(page, tenantId, `/api/procurement/purchase-orders/${orderId}`, "PATCH", { status: "SUBMITTED" });
    expect(submitResult.status, JSON.stringify(submitResult.body)).toBe(200);
    expect(submitResult.body.data.status).toBe("SUBMITTED");

    const approveResult = await api<{ data: { status: string } }>(page, tenantId, `/api/procurement/purchase-orders/${orderId}`, "PATCH", { status: "APPROVED" });
    expect(approveResult.status, JSON.stringify(approveResult.body)).toBe(200);
    expect(approveResult.body.data.status).toBe("APPROVED");

    const partialReceiptResult = await api<{ data: { id: string; items: { id: string; quantityAccepted: string }[] } }>(page, tenantId, `/api/procurement/purchase-orders/${orderId}/receipts`, "POST", {
      locationId: location!.id,
      notes: `Partial receipt ${unique}`,
      items: [{ purchaseOrderItemId: orderItemId, quantityReceived: 4, quantityAccepted: 3, quantityDamaged: 1 }],
    });
    expect(partialReceiptResult.status, JSON.stringify(partialReceiptResult.body)).toBe(201);
    expect(Number(partialReceiptResult.body.data.items[0].quantityAccepted)).toBe(3);

    const afterPartial = await api<{ data: InventoryPart[] }>(page, tenantId, `/api/inventory?pageSize=100&q=${encodeURIComponent(part!.sku)}`);
    expect(afterPartial.status, JSON.stringify(afterPartial.body)).toBe(200);
    const partialStock = (afterPartial.body.data[0].stockLevels ?? [])
      .filter((level) => level.location.id === location!.id)
      .reduce((sum, level) => sum + Number(level.quantity), 0);
    expect(partialStock - baselineStock).toBeCloseTo(3, 3);

    const finalReceiptResult = await api<{ data: { id: string; items: { id: string; quantityAccepted: string }[] } }>(page, tenantId, `/api/procurement/purchase-orders/${orderId}/receipts`, "POST", {
      locationId: location!.id,
      notes: `Final receipt ${unique}`,
      items: [{ purchaseOrderItemId: orderItemId, quantityReceived: 6, quantityAccepted: 6, quantityDamaged: 0 }],
    });
    expect(finalReceiptResult.status, JSON.stringify(finalReceiptResult.body)).toBe(201);
    const finalReceiptItemId = finalReceiptResult.body.data.items[0].id;

    const ordersResult = await api<{ data: { id: string; status: string }[] }>(page, tenantId, "/api/procurement/purchase-orders?pageSize=100");
    expect(ordersResult.status, JSON.stringify(ordersResult.body)).toBe(200);
    expect(ordersResult.body.data.find((order) => order.id === orderId)?.status).toBe("RECEIVED");

    const beforeReturn = await api<{ data: InventoryPart[] }>(page, tenantId, `/api/inventory?pageSize=100&q=${encodeURIComponent(part!.sku)}`);
    const stockBeforeReturn = (beforeReturn.body.data[0].stockLevels ?? [])
      .filter((level) => level.location.id === location!.id)
      .reduce((sum, level) => sum + Number(level.quantity), 0);
    expect(stockBeforeReturn - baselineStock).toBeCloseTo(9, 3);

    const returnResult = await api<{ data: { id: string; status: string; items: { quantity: string }[] } }>(page, tenantId, "/api/procurement/returns", "POST", {
      goodsReceiptId: finalReceiptResult.body.data.id,
      locationId: location!.id,
      reason: `Automated E2E supplier return ${unique}`,
      items: [{ goodsReceiptItemId: finalReceiptItemId, quantity: 2, reason: "E2E stock reconciliation" }],
    });
    expect(returnResult.status, JSON.stringify(returnResult.body)).toBe(201);
    expect(returnResult.body.data.status).toBe("POSTED");

    const afterReturn = await api<{ data: InventoryPart[] }>(page, tenantId, `/api/inventory?pageSize=100&q=${encodeURIComponent(part!.sku)}`);
    const finalStock = (afterReturn.body.data[0].stockLevels ?? [])
      .filter((level) => level.location.id === location!.id)
      .reduce((sum, level) => sum + Number(level.quantity), 0);
    expect(finalStock - baselineStock).toBeCloseTo(7, 3);

    const returnsResult = await api<{ data: { id: string; status: string }[] }>(page, tenantId, "/api/procurement/returns?pageSize=100");
    expect(returnsResult.status, JSON.stringify(returnsResult.body)).toBe(200);
    expect(returnsResult.body.data.some((item) => item.id === returnResult.body.data.id && item.status === "POSTED")).toBe(true);

    const receiptsResult = await api<{ data: { id: string }[] }>(page, tenantId, "/api/procurement/receipts?pageSize=100");
    expect(receiptsResult.status, JSON.stringify(receiptsResult.body)).toBe(200);
    expect(receiptsResult.body.data.some((item) => item.id === partialReceiptResult.body.data.id)).toBe(true);
    expect(receiptsResult.body.data.some((item) => item.id === finalReceiptResult.body.data.id)).toBe(true);
  });
});
