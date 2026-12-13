-- Deeper categories (Shoes / Fashion / Bags / Baby & kids) with a short name for tabs and circles.
-- Additive only: existing products stay in their category; nothing is moved or renamed.
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "shortName" VARCHAR(40);
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "shortNameAr" VARCHAR(40);

INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-shoes', 'Men''s shoes', 'أحذية رجالية', 'Men', 'رجالي', p."path" || '/' || 'men-shoes', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-shoes', 'Women''s shoes', 'أحذية نسائية', 'Women', 'نسائي', p."path" || '/' || 'women-shoes', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-shoes', 'Kids'' shoes', 'أحذية أطفال', 'Kids', 'أطفال', p."path" || '/' || 'kids-shoes', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'baby-shoes', 'Baby shoes', 'أحذية رضّع', 'Baby', 'رضّع', p."path" || '/' || 'baby-shoes', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'baby-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-sneakers', 'Men''s sneakers', 'سنيكرز رجالي', 'Sneakers', 'سنيكرز', p."path" || '/' || 'men-sneakers', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-sneakers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-formal-shoes', 'Men''s formal shoes', 'أحذية رسمية رجالية', 'Formal', 'رسمية', p."path" || '/' || 'men-formal-shoes', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-formal-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-sports-shoes', 'Men''s sports and running shoes', 'أحذية رياضية رجالية', 'Sports', 'رياضية', p."path" || '/' || 'men-sports-shoes', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-sports-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-sandals', 'Men''s sandals and slippers', 'صنادل وشباشب رجالية', 'Sandals', 'صنادل', p."path" || '/' || 'men-sandals', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-sandals');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-loafers', 'Men''s loafers', 'لوفر رجالي', 'Loafers', 'لوفر', p."path" || '/' || 'men-loafers', p."depth" + 1, 50, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-loafers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-boots', 'Men''s boots', 'بوت رجالي', 'Boots', 'بوت', p."path" || '/' || 'men-boots', p."depth" + 1, 60, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-boots');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-heels', 'Women''s heels', 'كعب عالٍ نسائي', 'Heels', 'كعب', p."path" || '/' || 'women-heels', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-heels');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-flats', 'Women''s flats', 'أحذية مسطحة نسائية', 'Flats', 'مسطحة', p."path" || '/' || 'women-flats', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-flats');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-sneakers', 'Women''s sneakers', 'سنيكرز نسائي', 'Sneakers', 'سنيكرز', p."path" || '/' || 'women-sneakers', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-sneakers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-sports-shoes', 'Women''s sports and running shoes', 'أحذية رياضية نسائية', 'Sports', 'رياضية', p."path" || '/' || 'women-sports-shoes', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-sports-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-sandals', 'Women''s sandals and slippers', 'صنادل وشباشب نسائية', 'Sandals', 'صنادل', p."path" || '/' || 'women-sandals', p."depth" + 1, 50, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-sandals');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-boots', 'Women''s boots', 'بوت نسائي', 'Boots', 'بوت', p."path" || '/' || 'women-boots', p."depth" + 1, 60, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-boots');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'boys-shoes', 'Boys'' shoes', 'أحذية أولاد', 'Boys', 'أولاد', p."path" || '/' || 'boys-shoes', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'boys-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'girls-shoes', 'Girls'' shoes', 'أحذية بنات', 'Girls', 'بنات', p."path" || '/' || 'girls-shoes', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'girls-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-school-shoes', 'School shoes', 'أحذية مدرسية', 'School', 'مدرسية', p."path" || '/' || 'kids-school-shoes', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-school-shoes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-sandals', 'Kids'' sandals', 'صنادل أطفال', 'Sandals', 'صنادل', p."path" || '/' || 'kids-sandals', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-sandals');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'baby-first-walkers', 'First walkers', 'أحذية الخطوات الأولى', 'First walkers', 'الخطوات الأولى', p."path" || '/' || 'baby-first-walkers', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'baby-shoes' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'baby-first-walkers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-fashion', 'Men''s fashion', 'أزياء رجالية', 'Men', 'رجالي', p."path" || '/' || 'men-fashion', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-fashion');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-fashion', 'Women''s fashion', 'أزياء نسائية', 'Women', 'نسائي', p."path" || '/' || 'women-fashion', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-fashion');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-fashion', 'Kids'' fashion', 'أزياء أطفال', 'Kids', 'أطفال', p."path" || '/' || 'kids-fashion', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-fashion');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'baby-clothing', 'Baby clothing (0–2 years)', 'ملابس رضّع (0–2 سنة)', 'Baby', 'رضّع', p."path" || '/' || 'baby-clothing', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'baby-clothing');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-thobes', 'Thobes', 'ثياب رجالية', 'Thobes', 'ثياب', p."path" || '/' || 'men-thobes', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-thobes');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-ghutra', 'Ghutra and shemagh', 'غتر وشماغ', 'Ghutra', 'غترة وشماغ', p."path" || '/' || 'men-ghutra', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-ghutra');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-shirts', 'Men''s shirts', 'قمصان رجالية', 'Shirts', 'قمصان', p."path" || '/' || 'men-shirts', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-shirts');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-tshirts', 'Men''s T-shirts and polos', 'تيشيرتات وبولو رجالية', 'T-shirts', 'تيشيرتات', p."path" || '/' || 'men-tshirts', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-tshirts');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-trousers', 'Men''s trousers and jeans', 'بناطيل وجينز رجالية', 'Trousers', 'بناطيل', p."path" || '/' || 'men-trousers', p."depth" + 1, 50, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-trousers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-sportswear', 'Men''s sportswear', 'ملابس رياضية رجالية', 'Sportswear', 'رياضية', p."path" || '/' || 'men-sportswear', p."depth" + 1, 60, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'men-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-sportswear');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-abayas', 'Abayas', 'عبايات', 'Abayas', 'عبايات', p."path" || '/' || 'women-abayas', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-abayas');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-jalabiyas', 'Jalabiyas', 'جلابيات', 'Jalabiyas', 'جلابيات', p."path" || '/' || 'women-jalabiyas', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-jalabiyas');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-dresses', 'Dresses', 'فساتين', 'Dresses', 'فساتين', p."path" || '/' || 'women-dresses', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-dresses');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-tops', 'Women''s tops and blouses', 'بلوزات وتوبات نسائية', 'Tops', 'بلوزات', p."path" || '/' || 'women-tops', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-tops');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-trousers', 'Women''s trousers and jeans', 'بناطيل وجينز نسائية', 'Trousers', 'بناطيل', p."path" || '/' || 'women-trousers', p."depth" + 1, 50, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-trousers');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-hijabs', 'Hijabs and scarves', 'حجابات وشالات', 'Hijabs', 'حجابات', p."path" || '/' || 'women-hijabs', p."depth" + 1, 60, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-hijabs');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-sportswear', 'Women''s sportswear', 'ملابس رياضية نسائية', 'Sportswear', 'رياضية', p."path" || '/' || 'women-sportswear', p."depth" + 1, 70, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'women-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-sportswear');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'boys-clothing', 'Boys'' clothing', 'ملابس أولاد', 'Boys', 'أولاد', p."path" || '/' || 'boys-clothing', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'boys-clothing');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'girls-clothing', 'Girls'' clothing', 'ملابس بنات', 'Girls', 'بنات', p."path" || '/' || 'girls-clothing', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'girls-clothing');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-school-uniform', 'School uniform', 'زي مدرسي', 'School', 'مدرسي', p."path" || '/' || 'kids-school-uniform', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'kids-fashion' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-school-uniform');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'handbags', 'Handbags', 'حقائب يد', 'Handbags', 'حقائب يد', p."path" || '/' || 'handbags', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'handbags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'backpacks', 'Backpacks', 'حقائب ظهر', 'Backpacks', 'حقائب ظهر', p."path" || '/' || 'backpacks', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'backpacks');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'travel-bags', 'Travel bags and luggage', 'حقائب سفر', 'Travel', 'سفر', p."path" || '/' || 'travel-bags', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'travel-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'wallets', 'Wallets and card holders', 'محافظ وحافظات بطاقات', 'Wallets', 'محافظ', p."path" || '/' || 'wallets', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'wallets');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'tote-bags', 'Tote bags', 'حقائب توت', 'Tote', 'توت', p."path" || '/' || 'tote-bags', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'handbags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'tote-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'shoulder-bags', 'Shoulder bags', 'حقائب كتف', 'Shoulder', 'كتف', p."path" || '/' || 'shoulder-bags', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'handbags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'shoulder-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'crossbody-bags', 'Crossbody bags', 'حقائب كروس', 'Crossbody', 'كروس', p."path" || '/' || 'crossbody-bags', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'handbags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'crossbody-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'clutches', 'Clutches and evening bags', 'كلتش وحقائب سهرة', 'Clutch', 'كلتش', p."path" || '/' || 'clutches', p."depth" + 1, 40, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'handbags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'clutches');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'school-bags', 'School bags', 'حقائب مدرسية', 'School', 'مدرسية', p."path" || '/' || 'school-bags', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'backpacks' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'school-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'laptop-backpacks', 'Laptop backpacks', 'حقائب ظهر للابتوب', 'Laptop', 'لابتوب', p."path" || '/' || 'laptop-backpacks', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'backpacks' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'laptop-backpacks');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'everyday-backpacks', 'Everyday backpacks', 'حقائب ظهر يومية', 'Everyday', 'يومية', p."path" || '/' || 'everyday-backpacks', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'backpacks' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'everyday-backpacks');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'luggage', 'Trolley luggage', 'حقائب سفر بعجلات', 'Trolley', 'بعجلات', p."path" || '/' || 'luggage', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'travel-bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'luggage');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'duffel-bags', 'Duffel and gym bags', 'حقائب رياضية وسفر', 'Duffel', 'رياضية', p."path" || '/' || 'duffel-bags', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'travel-bags' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'duffel-bags');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'men-wallets', 'Men''s wallets', 'محافظ رجالية', 'Men', 'رجالية', p."path" || '/' || 'men-wallets', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'wallets' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'men-wallets');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'women-wallets', 'Women''s wallets', 'محافظ نسائية', 'Women', 'نسائية', p."path" || '/' || 'women-wallets', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'wallets' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'women-wallets');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'card-holders', 'Card holders', 'حافظات بطاقات', 'Card holders', 'بطاقات', p."path" || '/' || 'card-holders', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'wallets' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'card-holders');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'baby-0-2', 'Baby (0–2 years)', 'رضّع (0–2 سنة)', '0–2 years', '0–2 سنة', p."path" || '/' || 'baby-0-2', p."depth" + 1, 10, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'baby-kids' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'baby-0-2');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-3-7', 'Kids (3–7 years)', 'أطفال (3–7 سنوات)', '3–7 years', '3–7 سنوات', p."path" || '/' || 'kids-3-7', p."depth" + 1, 20, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'baby-kids' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-3-7');
INSERT INTO "Category" ("id","parentId","slug","name","nameAr","shortName","shortNameAr","path","depth","sortOrder","isActive","faq","createdAt","updatedAt")
SELECT gen_random_uuid(), p."id", 'kids-8-14', 'Big kids (8–14 years)', 'أطفال (8–14 سنة)', '8–14 years', '8–14 سنة', p."path" || '/' || 'kids-8-14', p."depth" + 1, 30, true, '[]'::jsonb, now(), now()
FROM "Category" p WHERE p."slug" = 'baby-kids' AND p."depth" < 2 AND NOT EXISTS (SELECT 1 FROM "Category" x WHERE x."slug" = 'kids-8-14');
