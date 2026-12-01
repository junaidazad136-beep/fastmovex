-- Deal prices are looked up by variant on every cart and product page; a seller's coupons by seller.
CREATE INDEX IF NOT EXISTS "CampaignProduct_variantId_idx" ON "CampaignProduct"("variantId");
CREATE INDEX IF NOT EXISTS "Coupon_sellerId_idx" ON "Coupon"("sellerId");
