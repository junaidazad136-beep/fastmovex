/**
 * Deeper categories (Shoes › Men's shoes › Men's sneakers), tabs data, and the size / colour filters.
 * Run: npx jest --config test/integration/jest.int.config.js --runInBand category-levels
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo-Pass-2026';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
type Search = { total: number; items: { id: string }[]; facets: { sizes?: { value: string; count: number }[]; colors?: { value: string; count: number }[] } };

describe('Category levels and option filters', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin = '';
  let productId = '';
  const tag = randomBytes(3).toString('hex');
  const api = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const search = async (extra: Record<string, string>) => (await api().get('/api/v1/search').query({ category: 'men-sneakers', q: `Zorvex${tag}`, ...extra }).expect(200)).body as Search;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    admin = (await api().post('/api/v1/auth/login').send({ identifier: 'admin@demo.fastmovex.test', password: DEMO_PASSWORD }).expect(200)).body.accessToken;
    const cat = await prisma.category.findUniqueOrThrow({ where: { slug: 'men-sneakers' } });
    const p = await api().post('/api/v1/admin/products').set(bearer(admin)).send({
      title: `Zorvex${tag} runner`, titleAr: 'حذاء جري', categoryId: cat.id,
      variants: [
        { sku: `ZS-${tag}-42`, priceMinor: '12900', initialStock: 5, optionValues: { Size: '42', Colour: 'Black' } },
        { sku: `ZS-${tag}-43`, priceMinor: '12900', initialStock: 0, optionValues: { Size: '43', Colour: 'White' } },
        { sku: `ZS-${tag}-M`, priceMinor: '12900', initialStock: 3, optionValues: { 'Shoe size': '44', Color: 'Navy' } },
      ],
    }).expect(201);
    productId = p.body.id;
    await api().post(`/api/v1/admin/products/${productId}/images`).set(bearer(admin)).attach('file', PNG, 'p.png').expect(201);
    await api().post(`/api/v1/admin/products/${productId}/status`).set(bearer(admin)).send({ status: 'ACTIVE' }).expect(200);
  });

  afterAll(async () => {
    if (productId) await prisma?.product.update({ where: { id: productId }, data: { deletedAt: new Date(), status: 'ARCHIVED' } }).catch(() => undefined);
    await app?.close();
  });

  it('a type page knows its parent and siblings; the department lists its tabs with short names', async () => {
    const men = (await api().get('/api/v1/categories/men-shoes').expect(200)).body;
    expect(men.shortName).toBe('Men');
    expect(men.parent.slug).toBe('shoes');
    expect(men.parent.children.map((c: { shortName: string }) => c.shortName)).toEqual(['Men', 'Women', 'Kids', 'Baby']);
    expect(men.children.map((c: { slug: string }) => c.slug)).toContain('men-sneakers');
    const sneakers = (await api().get('/api/v1/categories/men-sneakers').expect(200)).body;
    expect(sneakers.grandparent.slug).toBe('shoes');
    expect(sneakers.breadcrumbs.map((c: { slug: string }) => c.slug)).toEqual(['shoes', 'men-shoes', 'men-sneakers']);
    // a product in Men's sneakers is also listed under Shoes and Men's shoes
    for (const category of ['shoes', 'men-shoes']) {
      const r = (await api().get('/api/v1/search').query({ category, q: `Zorvex${tag}` }).expect(200)).body as Search;
      expect(r.items.map((i) => i.id)).toContain(productId);
    }
  });

  it('sizes and colours come from the options, in stock only, and filter the list', async () => {
    const all = await search({});
    expect(all.facets.sizes?.map((s) => s.value)).toEqual(['42', '44']); // 43 is sold out; "Shoe size" counts as size
    expect(all.facets.colors?.map((c) => c.value).sort()).toEqual(['Black', 'Navy']);
    expect((await search({ sizes: '42' })).total).toBe(1);
    expect((await search({ sizes: '43' })).total).toBe(0); // sold out in 43
    expect((await search({ colors: 'navy' })).total).toBe(1); // any letter case
    // the size list ignores its own filter, so another size can be picked
    expect((await search({ sizes: '42' })).facets.sizes?.map((s) => s.value)).toEqual(['42', '44']);
    expect((await search({ sizes: '42', colors: 'Navy' })).total).toBe(0); // 42 is black only
  });

  it('admin can set and clear the short name', async () => {
    const cat = await prisma.category.findUniqueOrThrow({ where: { slug: 'card-holders' } });
    await api().patch(`/api/v1/admin/categories/${cat.id}`).set(bearer(admin)).send({ shortName: 'Cards' }).expect(200);
    expect((await prisma.category.findUniqueOrThrow({ where: { id: cat.id } })).shortName).toBe('Cards');
    await api().patch(`/api/v1/admin/categories/${cat.id}`).set(bearer(admin)).send({ shortName: 'Card holders' }).expect(200);
  });
});
