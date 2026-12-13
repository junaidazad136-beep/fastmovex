/**
 * Seller Central tools on a real database: cases with support, the bell, inventory edits, earnings, team logins with
 * areas, customer–shop messages, sponsored products (serve, click, settle), Fulfilled by FastMoveX and Grow.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CodGuardService } from '../../src/cash/cod-rules';
import { LedgerService } from '../../src/ledger/ledger.service';
import { NotificationsService } from '../../src/notifications/notifications.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { adDay } from '../../src/sellers/ads';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo-Pass-2026';
const run = randomBytes(3).toString('hex').toLowerCase();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Seller Central — real database', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const api = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const t: Record<string, string> = {};
  let sellerId = '';

  async function login(identifier: string, password = DEMO_PASSWORD) {
    const res = await api().post('/api/v1/auth/login').send({ identifier, password });
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    jest.spyOn(app.get(NotificationsService), 'sendDirect').mockResolvedValue(undefined);
    t.seller = await login('seller.gadgets@demo.fastmovex.test');
    t.support = await login('support@demo.fastmovex.test');
    t.ops = await login('ops@demo.fastmovex.test');
    t.customer = await login('customer@demo.fastmovex.test');
    sellerId = (await prisma.seller.findFirstOrThrow({ where: { owner: { email: 'seller.gadgets@demo.fastmovex.test' } }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await wait(300);
    // leave the demo shop under its limits (20 open cases, 20 campaigns) for the next run
    await prisma?.supportTicket.updateMany({ where: { subject: { contains: run }, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } }).catch(() => undefined);
    await prisma?.adCampaign.updateMany({ where: { name: { contains: run } }, data: { status: 'ENDED' } }).catch(() => undefined);
    await app?.close();
  });

  it('a case goes to Seller cases; the reply reaches the seller and the bell', async () => {
    const c = await api().post('/api/v1/seller/cases').set(bearer(t.seller)).send({ topic: 'payment', subject: `Payout question ${run}`, message: 'When will last week’s payout arrive in my bank?' }).expect(201);
    expect(c.body).toMatchObject({ topic: 'payment', status: 'OPEN' });
    const list = await api().get('/api/v1/admin/tickets?kind=seller&status=OPEN').set(bearer(t.support)).expect(200);
    const row = list.body.items.find((x: { number: string }) => x.number === c.body.number);
    expect(row).toMatchObject({ category: 'seller:payment', priority: 'HIGH', seller: { businessName: expect.any(String) } });
    // not in the customers' ticket list
    const tickets = await api().get('/api/v1/admin/tickets?kind=ticket').set(bearer(t.support)).expect(200);
    expect(tickets.body.items.map((x: { number: string }) => x.number)).not.toContain(c.body.number);

    await api().post(`/api/v1/admin/tickets/${row.id}/messages`).set(bearer(t.support)).send({ message: 'It was sent this morning.' }).expect(201);
    const mine = await api().get(`/api/v1/seller/cases/${c.body.number}`).set(bearer(t.seller)).expect(200);
    expect(mine.body.status).toBe('PENDING_CUSTOMER');
    expect(mine.body.messages.at(-1)).toMatchObject({ body: 'It was sent this morning.', fromSupport: true, by: null });
    await wait(500);
    const bell = await api().get('/api/v1/seller/notifications').set(bearer(t.seller)).expect(200);
    expect(bell.body.items.some((n: { type: string; data: { case?: string } }) => n.type === 'SELLER_CASE_REPLY' && n.data.case === c.body.number)).toBe(true);
    expect(bell.body.items.every((n: { type: string }) => n.type.startsWith('SELLER_') || n.type === 'PAYOUT_PAID')).toBe(true);
  });

  it('inventory saves stock and price together, and refuses a count someone else changed', async () => {
    const inv = await api().get('/api/v1/seller/inventory?filter=all&sort=title').set(bearer(t.seller)).expect(200);
    const row = inv.body.items.find((r: { tracksExpiry: boolean; active: boolean }) => !r.tracksExpiry && r.active);
    const saved = await api().post('/api/v1/seller/inventory').set(bearer(t.seller))
      .send({ changes: [{ variantId: row.variantId, onHand: row.onHand + 3, onHandWas: row.onHand, priceMinor: String(BigInt(row.priceMinor) + 100n) }] }).expect(200);
    expect(saved.body).toMatchObject({ saved: 1, failed: 0 });
    const stale = await api().post('/api/v1/seller/inventory').set(bearer(t.seller)).send({ changes: [{ variantId: row.variantId, onHand: 1, onHandWas: row.onHand }] }).expect(200);
    expect(stale.body.failed).toBe(1);
    expect(stale.body.results[0].error).toMatch(/changed/);
    // back as it was
    await api().post('/api/v1/seller/inventory').set(bearer(t.seller)).send({ changes: [{ variantId: row.variantId, onHand: row.onHand, onHandWas: row.onHand + 3, priceMinor: row.priceMinor }] }).expect(200);

    const p = await api().get(`/api/v1/seller/products/${row.productId}`).set(bearer(t.seller)).expect(200);
    const fees = await api().get(`/api/v1/seller/fees?categoryId=${p.body.categoryId}&priceMinor=10000`).set(bearer(t.seller)).expect(200);
    expect(BigInt(fees.body.youGetMinor) + BigInt(fees.body.commissionMinor)).toBe(10000n);
  });

  it('a team member reaches only the areas given, until removed', async () => {
    const inv = await api().post('/api/v1/seller/team').set(bearer(t.seller)).send({ name: `Packer ${run}`, areas: ['orders'] }).expect(201);
    const reg = await api().post('/api/v1/auth/register').send({ fullName: 'Team Packer', email: `packer.${run}@fastmovex.test`, password: 'Buyer-Pass-123' }).expect(201);
    const m = reg.body.accessToken as string;
    expect((await api().get(`/api/v1/seller-invites/${inv.body.code}`).set(bearer(m)).expect(200)).body).toMatchObject({ areas: ['orders'] });
    await api().post(`/api/v1/seller-invites/${inv.body.code}/accept`).set(bearer(m)).expect(200);
    await api().post(`/api/v1/seller-invites/${inv.body.code}/accept`).set(bearer(m)).expect(404); // one use

    const me = await api().get('/api/v1/seller/me').set(bearer(m)).expect(200);
    expect(me.body.access).toEqual({ role: 'member', areas: ['orders'] });
    expect(me.body.ibanLast4).toBeUndefined();
    await api().get('/api/v1/seller/orders').set(bearer(m)).expect(200);
    await api().get('/api/v1/seller/inventory').set(bearer(m)).expect(403);
    await api().get('/api/v1/seller/finance/balance').set(bearer(m)).expect(403);
    await api().get('/api/v1/seller/team').set(bearer(m)).expect(403);
    await api().put('/api/v1/seller/away').set(bearer(m)).send({ until: null }).expect(403);

    await api().delete(`/api/v1/seller/team/${inv.body.id}`).set(bearer(t.seller)).expect(204);
    await api().get('/api/v1/seller/orders').set(bearer(m)).expect(403);
  });

  it('customer and shop talk about an order; contact details are hidden', async () => {
    const so = await prisma.sellerOrder.findFirstOrThrow({ where: { sellerId, order: { user: { email: 'customer@demo.fastmovex.test' } } }, select: { id: true } });
    const sent = await api().post('/api/v1/me/order-messages').set(bearer(t.customer)).send({ sellerOrderId: so.id, message: `Is it white? ${run} call 5555 1234` }).expect(201);
    expect(sent.body.hidden).toBe(true);
    expect(sent.body.messages.at(-1).body).toBe(`Is it white? ${run} call [number hidden]`);
    const waiting = await api().get('/api/v1/seller/messages?status=waiting').set(bearer(t.seller)).expect(200);
    const thread = waiting.body.find((x: { number: string }) => x.number === sent.body.number);
    expect(thread).toMatchObject({ waiting: true, customer: expect.any(String) });
    await api().post(`/api/v1/seller/messages/${sent.body.number}`).set(bearer(t.seller)).send({ message: 'Yes, white is in stock.' }).expect(201);
    const back = await api().get(`/api/v1/me/order-messages/${so.id}`).set(bearer(t.customer)).expect(200);
    expect(back.body.messages.at(-1)).toMatchObject({ body: 'Yes, white is in stock.', fromYou: false });
    // another customer cannot read it
    const other = (await api().post('/api/v1/auth/register').send({ fullName: 'Other Buyer', email: `other.${run}@fastmovex.test`, password: 'Buyer-Pass-123' }).expect(201)).body.accessToken;
    await api().get(`/api/v1/me/order-messages/${so.id}`).set(bearer(other)).expect(404);
  });

  it('sponsored products: shown for a matching search, one paid click per shopper, charged from the balance next day', async () => {
    await app.get(LedgerService).post({
      type: 'ADJUSTMENT', refType: 'test', refId: run, idempotencyKey: `ads-test-credit-${run}`, currencyCode: 'QAR', description: 'test credit',
      entries: [{ type: 'SELLER_AVAILABLE', sellerId, amountMinor: 50_000n }, { type: 'CUSTOMER_CLEARING', amountMinor: -50_000n }],
    });
    const inv = await api().get('/api/v1/seller/inventory?filter=all&sort=sold').set(bearer(t.seller)).expect(200);
    const live = inv.body.items.find((r: { status: string; active: boolean; available: number }) => r.status === 'ACTIVE' && r.active && r.available > 0);
    const word = `ad${run}`;
    const created = await api().post('/api/v1/seller/ads').set(bearer(t.seller)).send({ name: `Test ${run}`, productIds: [live.productId], dailyBudgetMinor: '2000', bidMinor: '120', keywords: [word] }).expect(201);
    const c = created.body.items.find((x: { name: string }) => x.name === `Test ${run}`);
    const shown = await api().get(`/api/v1/ads/search?q=${word}`).expect(200);
    const ad = shown.body.items.find((x: { id: string }) => x.id === live.productId);
    expect(ad).toMatchObject({ isSponsored: true, adToken: expect.any(String) });
    expect((await api().post('/api/v1/ads/click').send({ token: ad.adToken, visitor: `v-${run}` }).expect(200)).body).toEqual({ ok: true });
    expect((await api().post('/api/v1/ads/click').send({ token: ad.adToken, visitor: `v-${run}` }).expect(200)).body).toMatchObject({ repeat: true });
    await api().post('/api/v1/ads/click').send({ token: 'forged', visitor: 'x' }).expect(200);
    const after = await api().get('/api/v1/seller/ads').set(bearer(t.seller)).expect(200);
    expect(after.body.items.find((x: { id: string }) => x.id === c.id).today).toMatchObject({ clicks: 1 });

    // tomorrow: the day's spend leaves the balance once
    const today = new Date(`${adDay()}T00:00:00Z`);
    await prisma.adDay.update({ where: { campaignId_day: { campaignId: c.id, day: today } }, data: { day: new Date(today.getTime() - 86_400_000) } });
    await app.get((await import('../../src/sellers/ads')).AdsService).settle();
    const tx = await prisma.ledgerTransaction.findMany({ where: { type: 'ADS_FEE', refId: c.id } });
    expect(tx).toHaveLength(1);
    await api().patch(`/api/v1/seller/ads/${c.id}`).set(bearer(t.seller)).send({ status: 'PAUSED' }).expect(200);
  });

  it('ads count guest orders from the same browser, other shop products as extra sales, and join the account at sign-in', async () => {
    const inv = await api().get('/api/v1/seller/inventory?filter=all&sort=sold').set(bearer(t.seller)).expect(200);
    const live = inv.body.items.filter((r: { status: string; active: boolean; available: number }) => r.status === 'ACTIVE' && r.active && r.available > 2);
    const [adItem, other] = [live[0], live.find((r: { productId: string }) => r.productId !== live[0].productId)];
    const word = `gx${run}`;
    const created = await api().post('/api/v1/seller/ads').set(bearer(t.seller)).send({ name: `Guest ${run}`, productIds: [adItem.productId], dailyBudgetMinor: '2000', bidMinor: '100', keywords: [word] }).expect(201);
    const c = created.body.items.find((x: { name: string }) => x.name === `Guest ${run}`);
    const tokenFor = async () => (await api().get(`/api/v1/ads/search?q=${word}`).expect(200)).body.items.find((x: { id: string }) => x.id === adItem.productId).adToken as string;

    // a guest clicks, then buys the ad product and another product of the shop from the same browser
    const browser = `00000000-0000-4000-8000-${randomBytes(6).toString('hex')}`;
    const token1 = await tokenFor();
    expect((await api().post('/api/v1/ads/click').send({ token: token1, visitor: browser }).expect(200)).body).toEqual({ ok: true });
    let cart = await api().post('/api/v1/cart/items').send({ variantId: adItem.variantId, quantity: 1 }).expect(201);
    cart = await api().post('/api/v1/cart/items').set('x-cart-token', cart.body.cartToken).send({ variantId: other.variantId, quantity: 1 }).expect(201);
    const phone = `+9745${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;
    const sms = jest.spyOn(app.get(CodGuardService), 'smsAvailable').mockReturnValue(false); // no text code in this test
    const placed = await api().post('/api/v1/checkout/guest').set('x-cart-token', cart.body.cartToken).set('Idempotency-Key', `adg-${run}`).send({
      contact: { fullName: 'Ads Guest', email: `adg.${run}@example.com`, phone },
      address: { recipientName: 'Ads Guest', phone, city: 'Doha', zone: '60', street: '800', building: '3' }, paymentMethod: 'COD',
      traffic: { device: browser },
    });
    sms.mockRestore();
    expect(placed.status).toBe(201);
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.orderNumber }, select: { id: true, adDevice: true, userId: true } });
    expect(order.adDevice).toMatch(/^[0-9a-f]{48}$/);
    expect(order.adDevice).not.toContain(browser.slice(-12)); // stored hashed, never raw
    await wait(800);
    const stats = (await api().get('/api/v1/seller/ads').set(bearer(t.seller)).expect(200)).body.items.find((x: { id: string }) => x.id === c.id).last30;
    expect(stats).toMatchObject({ clicks: 1, orders: 1, haloOrders: 1 });
    expect(BigInt(stats.salesMinor)).toBeGreaterThan(0n);
    expect(BigInt(stats.haloSalesMinor)).toBeGreaterThan(0n);
    const click = await prisma.adClick.findFirstOrThrow({ where: { campaignId: c.id } });
    expect(click).toMatchObject({ orderId: order.id, userId: order.userId });

    // a click made as a guest joins the account when that browser signs in
    const second = `00000000-0000-4000-8000-${randomBytes(6).toString('hex')}`;
    const token2 = await tokenFor();
    await api().post('/api/v1/ads/click').send({ token: token2, visitor: second }).expect(200);
    await api().post('/api/v1/ads/claim').send({ visitor: second }).expect(401);
    expect((await api().post('/api/v1/ads/claim').set(bearer(t.customer)).send({ visitor: second }).expect(200)).body).toEqual({ linked: 1 });
    const customerId = (await prisma.user.findUniqueOrThrow({ where: { email: 'customer@demo.fastmovex.test' }, select: { id: true } })).id;
    expect(await prisma.adClick.count({ where: { campaignId: c.id, userId: customerId } })).toBe(1);
    expect((await api().post('/api/v1/ads/claim').set(bearer(t.customer)).send({ visitor: second }).expect(200)).body).toEqual({ linked: 0 });
    await api().patch(`/api/v1/seller/ads/${c.id}`).set(bearer(t.seller)).send({ status: 'PAUSED' }).expect(200);
  });

  it('Fulfilled by FastMoveX: ship stock in, staff count it, it is on sale from FastMoveX and the seller cannot pack those orders', async () => {
    await api().post('/api/v1/seller/fbf/enroll').set(bearer(t.seller)).expect(200);
    const inv = await api().get('/api/v1/seller/inventory?filter=all&sort=title').set(bearer(t.seller)).expect(200);
    const row = inv.body.items.find((r: { tracksExpiry: boolean; active: boolean }) => !r.tracksExpiry && r.active);
    const made = await api().post('/api/v1/seller/fbf/shipments').set(bearer(t.seller)).send({ lines: [{ variantId: row.variantId, quantity: 4 }], note: run }).expect(201);
    const s = made.body.shipments.find((x: { note: string }) => x.note === run);
    await api().post(`/api/v1/seller/fbf/shipments/${s.id}/send`).set(bearer(t.seller)).expect(200);
    const before = await prisma.inventory.findUniqueOrThrow({ where: { variantId: row.variantId }, select: { onHand: true } });
    const got = await api().post(`/api/v1/admin/fbf/shipments/${s.id}/receive`).set(bearer(t.ops)).send({ lines: [{ variantId: row.variantId, received: 3, damaged: 1 }] }).expect(200);
    expect(got.body).toMatchObject({ status: 'RECEIVED', feeMinor: String(3n * BigInt(process.env.FBF_FEE_PER_UNIT_MINOR ?? '500')) });
    const after = await prisma.inventory.findUniqueOrThrow({ where: { variantId: row.variantId }, select: { onHand: true } });
    expect(after.onHand).toBe(before.onHand + 3);
    const w = await prisma.warehouse.findFirstOrThrow({ where: { sellerId, fmxRun: true }, select: { id: true } });
    expect((await prisma.warehouseStock.findFirstOrThrow({ where: { warehouseId: w.id, variantId: row.variantId } })).onHand).toBeGreaterThanOrEqual(3);
    await api().post(`/api/v1/admin/fbf/shipments/${s.id}/receive`).set(bearer(t.ops)).send({ lines: [{ variantId: row.variantId, received: 3 }] }).expect(400); // once

    // an open shipment placed in that warehouse is FastMoveX's to pack
    const open = await prisma.sellerOrder.findFirst({ where: { sellerId, status: 'CONFIRMED' }, select: { id: true, warehouseId: true } });
    if (open) {
      await prisma.sellerOrder.update({ where: { id: open.id }, data: { warehouseId: w.id } });
      const d = await api().get(`/api/v1/seller/orders/${open.id}`).set(bearer(t.seller)).expect(200);
      expect(d.body.fmx).toBe(true);
      await api().post(`/api/v1/seller/orders/${open.id}/status`).set(bearer(t.seller)).send({ status: 'PREPARING' }).expect(403);
      await prisma.sellerOrder.update({ where: { id: open.id }, data: { warehouseId: open.warehouseId } });
    }
    // other suites check out from this demo shop's own warehouses: switch FastMoveX's off again
    await prisma.warehouse.update({ where: { id: w.id }, data: { isActive: false } });
  });

  it('Grow gives listing, search and stock tips', async () => {
    const g = await api().get('/api/v1/seller/grow').set(bearer(t.seller)).expect(200);
    expect(g.body).toMatchObject({ listingCounts: expect.any(Object), searchGaps: expect.any(Array), restockSoon: expect.any(Array), slowMovers: expect.any(Number) });
  });
});
