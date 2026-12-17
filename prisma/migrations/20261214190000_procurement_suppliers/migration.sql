-- Additive Procurement & Suppliers module. Existing rows are untouched.
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT','SUBMITTED','APPROVED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED');
CREATE TYPE "GoodsReceiptStatus" AS ENUM ('POSTED','VOID');
CREATE TYPE "PurchaseReturnStatus" AS ENUM ('POSTED','VOID');

CREATE TABLE "suppliers" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "supplierCode" TEXT NOT NULL,
  "name" TEXT NOT NULL, "contactName" TEXT, "email" TEXT, "phone" TEXT NOT NULL,
  "gstin" TEXT, "address" TEXT, "paymentTermsDays" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "purchase_orders" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "supplierId" TEXT NOT NULL, "poNumber" TEXT NOT NULL,
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT', "orderDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expectedDate" TIMESTAMP(3), "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0, "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(12,2) NOT NULL DEFAULT 0, "notes" TEXT, "createdByUserId" TEXT NOT NULL,
  "approvedByUserId" TEXT, "approvedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "purchase_order_items" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "purchaseOrderId" TEXT NOT NULL, "partId" TEXT NOT NULL,
  "description" TEXT NOT NULL, "quantity" DECIMAL(12,3) NOT NULL, "receivedQuantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "unitCost" DECIMAL(12,2) NOT NULL, "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0, "lineTotal" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "goods_receipts" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "purchaseOrderId" TEXT NOT NULL, "supplierId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL, "receiptNumber" TEXT NOT NULL, "status" "GoodsReceiptStatus" NOT NULL DEFAULT 'POSTED',
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT, "receivedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "goods_receipt_items" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "goodsReceiptId" TEXT NOT NULL, "purchaseOrderItemId" TEXT NOT NULL,
  "partId" TEXT NOT NULL, "quantityReceived" DECIMAL(12,3) NOT NULL, "quantityAccepted" DECIMAL(12,3) NOT NULL,
  "quantityDamaged" DECIMAL(12,3) NOT NULL DEFAULT 0, "unitCost" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "goods_receipt_items_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "purchase_returns" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "goodsReceiptId" TEXT NOT NULL, "purchaseOrderId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL, "locationId" TEXT NOT NULL, "returnNumber" TEXT NOT NULL,
  "status" "PurchaseReturnStatus" NOT NULL DEFAULT 'POSTED', "reason" TEXT NOT NULL,
  "returnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "purchase_return_items" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "purchaseReturnId" TEXT NOT NULL, "goodsReceiptItemId" TEXT NOT NULL,
  "partId" TEXT NOT NULL, "quantity" DECIMAL(12,3) NOT NULL, "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "suppliers_tenantId_id_key" ON "suppliers"("tenantId","id");
CREATE UNIQUE INDEX "suppliers_tenantId_supplierCode_key" ON "suppliers"("tenantId","supplierCode");
CREATE INDEX "suppliers_tenantId_name_idx" ON "suppliers"("tenantId","name");
CREATE INDEX "suppliers_tenantId_isActive_idx" ON "suppliers"("tenantId","isActive");
CREATE UNIQUE INDEX "purchase_orders_tenantId_id_key" ON "purchase_orders"("tenantId","id");
CREATE UNIQUE INDEX "purchase_orders_tenantId_poNumber_key" ON "purchase_orders"("tenantId","poNumber");
CREATE INDEX "purchase_orders_tenantId_status_orderDate_idx" ON "purchase_orders"("tenantId","status","orderDate");
CREATE INDEX "purchase_orders_tenantId_supplierId_idx" ON "purchase_orders"("tenantId","supplierId");
CREATE UNIQUE INDEX "purchase_order_items_tenantId_id_key" ON "purchase_order_items"("tenantId","id");
CREATE INDEX "purchase_order_items_tenantId_purchaseOrderId_idx" ON "purchase_order_items"("tenantId","purchaseOrderId");
CREATE INDEX "purchase_order_items_tenantId_partId_idx" ON "purchase_order_items"("tenantId","partId");
CREATE UNIQUE INDEX "goods_receipts_tenantId_id_key" ON "goods_receipts"("tenantId","id");
CREATE UNIQUE INDEX "goods_receipts_tenantId_receiptNumber_key" ON "goods_receipts"("tenantId","receiptNumber");
CREATE INDEX "goods_receipts_tenantId_receivedAt_idx" ON "goods_receipts"("tenantId","receivedAt");
CREATE INDEX "goods_receipts_tenantId_purchaseOrderId_idx" ON "goods_receipts"("tenantId","purchaseOrderId");
CREATE UNIQUE INDEX "goods_receipt_items_tenantId_id_key" ON "goods_receipt_items"("tenantId","id");
CREATE INDEX "goods_receipt_items_tenantId_goodsReceiptId_idx" ON "goods_receipt_items"("tenantId","goodsReceiptId");
CREATE INDEX "goods_receipt_items_tenantId_purchaseOrderItemId_idx" ON "goods_receipt_items"("tenantId","purchaseOrderItemId");
CREATE UNIQUE INDEX "purchase_returns_tenantId_id_key" ON "purchase_returns"("tenantId","id");
CREATE UNIQUE INDEX "purchase_returns_tenantId_returnNumber_key" ON "purchase_returns"("tenantId","returnNumber");
CREATE INDEX "purchase_returns_tenantId_returnedAt_idx" ON "purchase_returns"("tenantId","returnedAt");
CREATE UNIQUE INDEX "purchase_return_items_tenantId_id_key" ON "purchase_return_items"("tenantId","id");
CREATE INDEX "purchase_return_items_tenantId_purchaseReturnId_idx" ON "purchase_return_items"("tenantId","purchaseReturnId");
CREATE INDEX "purchase_return_items_tenantId_goodsReceiptItemId_idx" ON "purchase_return_items"("tenantId","goodsReceiptItemId");

ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_tenantId_supplierId_fkey" FOREIGN KEY ("tenantId","supplierId") REFERENCES "suppliers"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_tenantId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId","purchaseOrderId") REFERENCES "purchase_orders"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_tenantId_partId_fkey" FOREIGN KEY ("tenantId","partId") REFERENCES "inventory_parts"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_tenantId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId","purchaseOrderId") REFERENCES "purchase_orders"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_tenantId_supplierId_fkey" FOREIGN KEY ("tenantId","supplierId") REFERENCES "suppliers"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_tenantId_locationId_fkey" FOREIGN KEY ("tenantId","locationId") REFERENCES "inventory_locations"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_tenantId_goodsReceiptId_fkey" FOREIGN KEY ("tenantId","goodsReceiptId") REFERENCES "goods_receipts"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_tenantId_purchaseOrderItemId_fkey" FOREIGN KEY ("tenantId","purchaseOrderItemId") REFERENCES "purchase_order_items"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_tenantId_partId_fkey" FOREIGN KEY ("tenantId","partId") REFERENCES "inventory_parts"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenantId_goodsReceiptId_fkey" FOREIGN KEY ("tenantId","goodsReceiptId") REFERENCES "goods_receipts"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenantId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId","purchaseOrderId") REFERENCES "purchase_orders"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenantId_supplierId_fkey" FOREIGN KEY ("tenantId","supplierId") REFERENCES "suppliers"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenantId_locationId_fkey" FOREIGN KEY ("tenantId","locationId") REFERENCES "inventory_locations"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenantId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId","purchaseReturnId") REFERENCES "purchase_returns"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenantId_goodsReceiptItemId_fkey" FOREIGN KEY ("tenantId","goodsReceiptItemId") REFERENCES "goods_receipt_items"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenantId_partId_fkey" FOREIGN KEY ("tenantId","partId") REFERENCES "inventory_parts"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
