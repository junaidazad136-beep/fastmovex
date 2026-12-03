-- Seller Central team: people who work in a seller's shop with their own login and limited areas.
CREATE TABLE "SellerMember" (
    "id" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "userId" UUID,
    "name" VARCHAR(80) NOT NULL,
    "areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" VARCHAR(12) NOT NULL DEFAULT 'INVITED',
    "inviteHash" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "invitedById" UUID NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SellerMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SellerMember_inviteHash_key" ON "SellerMember"("inviteHash");
CREATE UNIQUE INDEX "SellerMember_sellerId_userId_key" ON "SellerMember"("sellerId", "userId");
CREATE INDEX "SellerMember_userId_status_idx" ON "SellerMember"("userId", "status");
ALTER TABLE "SellerMember" ADD CONSTRAINT "SellerMember_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SellerMember" ADD CONSTRAINT "SellerMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
