-- Ads attribution for guests and across sign-in: a hash of the browser's random id on clicks and orders,
-- and "other products from the shop" (halo) sales per campaign and day.
ALTER TABLE "AdClick" ADD COLUMN "device" VARCHAR(48);
CREATE INDEX "AdClick_device_createdAt_idx" ON "AdClick"("device", "createdAt");
ALTER TABLE "Order" ADD COLUMN "adDevice" VARCHAR(48);
ALTER TABLE "AdDay" ADD COLUMN "haloOrders" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AdDay" ADD COLUMN "haloSalesMinor" BIGINT NOT NULL DEFAULT 0;
