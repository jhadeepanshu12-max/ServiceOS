CREATE TYPE "InventoryMovementType" AS ENUM ('RECEIVE', 'ISSUE', 'RETURN', 'ADJUSTMENT');

CREATE TABLE "inventory_parts" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT,
  "unit" TEXT NOT NULL DEFAULT 'pcs',
  "costPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "sellingPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "reorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_parts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_parts_tenantId_id_key" ON "inventory_parts"("tenantId", "id");
CREATE UNIQUE INDEX "inventory_parts_tenantId_sku_key" ON "inventory_parts"("tenantId", "sku");
CREATE INDEX "inventory_parts_tenantId_name_idx" ON "inventory_parts"("tenantId", "name");
CREATE INDEX "inventory_parts_tenantId_category_idx" ON "inventory_parts"("tenantId", "category");
ALTER TABLE "inventory_parts" ADD CONSTRAINT "inventory_parts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "inventory_locations" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_locations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_locations_tenantId_id_key" ON "inventory_locations"("tenantId", "id");
CREATE UNIQUE INDEX "inventory_locations_tenantId_code_key" ON "inventory_locations"("tenantId", "code");
CREATE INDEX "inventory_locations_tenantId_isActive_idx" ON "inventory_locations"("tenantId", "isActive");
ALTER TABLE "inventory_locations" ADD CONSTRAINT "inventory_locations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "inventory_balances" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "partId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_balances_tenantId_partId_locationId_key" ON "inventory_balances"("tenantId", "partId", "locationId");
CREATE INDEX "inventory_balances_tenantId_locationId_idx" ON "inventory_balances"("tenantId", "locationId");
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenantId_partId_fkey" FOREIGN KEY ("tenantId", "partId") REFERENCES "inventory_parts"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_tenantId_locationId_fkey" FOREIGN KEY ("tenantId", "locationId") REFERENCES "inventory_locations"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "inventory_movements" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "partId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "movementType" "InventoryMovementType" NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "jobId" TEXT,
  "note" TEXT,
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_movements_tenantId_id_key" ON "inventory_movements"("tenantId", "id");
CREATE INDEX "inventory_movements_tenantId_createdAt_idx" ON "inventory_movements"("tenantId", "createdAt");
CREATE INDEX "inventory_movements_tenantId_partId_createdAt_idx" ON "inventory_movements"("tenantId", "partId", "createdAt");
CREATE INDEX "inventory_movements_tenantId_jobId_idx" ON "inventory_movements"("tenantId", "jobId");
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenantId_partId_fkey" FOREIGN KEY ("tenantId", "partId") REFERENCES "inventory_parts"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenantId_locationId_fkey" FOREIGN KEY ("tenantId", "locationId") REFERENCES "inventory_locations"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenantId_jobId_fkey" FOREIGN KEY ("tenantId", "jobId") REFERENCES "service_jobs"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
