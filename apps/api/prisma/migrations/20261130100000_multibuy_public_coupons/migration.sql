-- "Buy 2, save 10%" per product (seller-funded)
ALTER TABLE "Product" ADD COLUMN "multiBuyMinQty" INTEGER;
ALTER TABLE "Product" ADD COLUMN "multiBuyBps" INTEGER;
ALTER TABLE "Product" ADD CONSTRAINT "Product_multiBuy_check"
  CHECK (("multiBuyMinQty" IS NULL AND "multiBuyBps" IS NULL)
      OR ("multiBuyMinQty" BETWEEN 2 AND 20 AND "multiBuyBps" BETWEEN 100 AND 5000));

-- coupons every shopper may see ("My coupons", the cart); existing codes stay private
ALTER TABLE "Coupon" ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT false;
