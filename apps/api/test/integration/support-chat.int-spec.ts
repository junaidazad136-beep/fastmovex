/**
 * Support chat on a real database: the customer writes, staff see it under "Support chat" with the waiting count,
 * the reply lands in the customer's chat, and chats stay out of the ticket list.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { NotificationsService } from '../../src/notifications/notifications.service';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo-Pass-2026';
const run = randomBytes(3).toString('hex').toLowerCase();

describe('Support chat — real database', () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const t: Record<string, string> = {};

  async function login(identifier: string, password = DEMO_PASSWORD) {
    const res = await api().post('/api/v1/auth/login').send({ identifier, password });
    expect(res.status).toBe(200);
    return res.body.accessToken as string;
  }
  const waiting = async () => (await api().get('/api/v1/admin/dashboard/summary').set(bearer(t.support)).expect(200)).body.chatsWaiting as number;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    jest.spyOn(app.get(NotificationsService), 'sendDirect').mockResolvedValue(undefined);
    t.support = await login('support@demo.fastmovex.test');
    const reg = await api().post('/api/v1/auth/register').send({ fullName: 'Chat Buyer', email: `chat.${run}@fastmovex.test`, password: 'Buyer-Pass-123' }).expect(201);
    t.customer = reg.body.accessToken;
  });

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 300));
    await app?.close();
  });

  it('a customer message shows under Support chat as waiting, not under tickets', async () => {
    const before = await waiting();
    const sent = await api().post('/api/v1/support/chat').set(bearer(t.customer)).send({ message: `Where is my order? ${run}` }).expect(201);
    t.number = sent.body.number;
    expect(await waiting()).toBe(before + 1);

    const chats = await api().get('/api/v1/admin/tickets?kind=chat&status=OPEN').set(bearer(t.support)).expect(200);
    const row = chats.body.items.find((x: { number: string }) => x.number === t.number);
    expect(row).toMatchObject({ category: 'chat', last: { fromCustomer: true, text: `Where is my order? ${run}` } });
    t.id = row.id;

    const tickets = await api().get('/api/v1/admin/tickets?kind=ticket').set(bearer(t.support)).expect(200);
    expect(tickets.body.items.map((x: { number: string }) => x.number)).not.toContain(t.number);
  });

  it('the staff reply appears in the customer chat and the chat stops waiting', async () => {
    const before = await waiting();
    await api().post(`/api/v1/admin/tickets/${t.id}/messages`).set(bearer(t.support)).send({ message: 'Hi, it is on its way today.' }).expect(201);
    expect(await waiting()).toBe(before - 1);

    const chats = await api().get('/api/v1/admin/tickets?kind=chat&status=PENDING_CUSTOMER').set(bearer(t.support)).expect(200);
    expect(chats.body.items.find((x: { number: string }) => x.number === t.number)).toMatchObject({ status: 'PENDING_CUSTOMER', last: { fromCustomer: false } });

    const mine = await api().get('/api/v1/support/chat').set(bearer(t.customer)).expect(200);
    expect(mine.body.messages.at(-1)).toMatchObject({ body: 'Hi, it is on its way today.', fromYou: false });
  });
});
