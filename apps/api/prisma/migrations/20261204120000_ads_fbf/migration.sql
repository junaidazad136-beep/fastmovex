-- Sponsored products (ads) and Fulfilled by FastMoveX (stock kept and shipped by FastMoveX).
ALTER TABLE "Warehouse" ADD COLUMN "fmxRun" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "AdCampaign" (
    "id" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    "dailyBudgetMinor" BIGINT NOT NULL,
    "bidMinor" BIGINT NOT NULL,
    "currencyCode" CHAR(3) NOT NULL,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "stopReason" TEXT,
    "budgetHitAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AdCampaign_status_idx" ON "AdCampaign"("status");
CREATE INDEX "AdCampaign_sellerId_idx" ON "AdCampaign"("sellerId");
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdProduct" (
    "campaignId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    CONSTRAINT "AdProduct_pkey" PRIMARY KEY ("campaignId","productId")
);
CREATE INDEX "AdProduct_productId_idx" ON "AdProduct"("productId");
ALTER TABLE "AdProduct" ADD CONSTRAINT "AdProduct_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdDay" (
    "campaignId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "spendMinor" BIGINT NOT NULL DEFAULT 0,
    "orders" INTEGER NOT NULL DEFAULT 0,
    "salesMinor" BIGINT NOT NULL DEFAULT 0,
    "chargedAt" TIMESTAMP(3),
    CONSTRAINT "AdDay_pkey" PRIMARY KEY ("campaignId","day")
);
ALTER TABLE "AdDay" ADD CONSTRAINT "AdDay_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdClick" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "visitor" VARCHAR(64) NOT NULL,
    "userId" UUID,
    "day" DATE NOT NULL,
    "costMinor" BIGINT NOT NULL,
    "orderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdClick_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdClick_campaignId_productId_visitor_day_key" ON "AdClick"("campaignId", "productId", "visitor", "day");
CREATE INDEX "AdClick_userId_createdAt_idx" ON "AdClick"("userId", "createdAt");
ALTER TABLE "AdClick" ADD CONSTRAINT "AdClick_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FbfShipment" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "sellerId" UUID NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(500),
    "sentAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "receivedById" UUID,
    "staffNote" VARCHAR(500),
    "feeMinor" BIGINT NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FbfShipment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FbfShipment_number_key" ON "FbfShipment"("number");
CREATE INDEX "FbfShipment_sellerId_status_idx" ON "FbfShipment"("sellerId", "status");
CREATE INDEX "FbfShipment_status_idx" ON "FbfShipment"("status");
ALTER TABLE "FbfShipment" ADD CONSTRAINT "FbfShipment_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FbfLine" (
    "id" UUID NOT NULL,
    "shipmentId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "received" INTEGER,
    "damaged" INTEGER,
    CONSTRAINT "FbfLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FbfLine_shipmentId_variantId_key" ON "FbfLine"("shipmentId", "variantId");
ALTER TABLE "FbfLine" ADD CONSTRAINT "FbfLine_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "FbfShipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
