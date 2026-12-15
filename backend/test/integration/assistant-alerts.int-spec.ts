import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { addUser, type TestUser } from '../helpers/community';

type Message = { id: number; text: string; toolCalls: { name: string; ok: boolean; code: string | null }[]; action: Record<string, unknown> | null };

describe('assistant alert drafts: confirm and dismiss (real test DB, mock LLM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}) => http().post(`/api/v1/test/${path}`).send(body).expect(201);
  const tick = (price: number) => post('market/tick', { symbol: 'BTCUSDT', price });
  const ask = async (user: TestUser, text: string): Promise<{ conversationId: number; answer: Message }> => {
    const res = await http().post('/api/v1/assistant/messages').set(user.auth).send({ text, locale: 'vi' }).expect(201);
    return { conversationId: res.body.data.conversation.id, answer: res.body.data.assistantMessage };
  };
  const confirm = (user: TestUser, id: number) => http().post(`/api/v1/assistant/messages/${id}/confirm-alert`).set(user.auth);
  const dismiss = (user: TestUser, id: number) => http().post(`/api/v1/assistant/messages/${id}/dismiss`).set(user.auth);
  const alertsOf = async (user: TestUser) => (await http().get('/api/v1/alerts').set(user.auth).expect(200)).body.data as { id: number; status: string }[];
  const stored = async (user: TestUser, conversationId: number) =>
    (await http().get(`/api/v1/assistant/conversations/${conversationId}`).set(user.auth).expect(200)).body.data.messages as Message[];

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await post('reset');
    alice = await addUser(app, 'Alice');
    bob = await addUser(app, 'Bob');
    await tick(60000);
  });
  afterAll(async () => {
    await app.close();
  });

  it('a draft creates nothing; "Tạo" creates the alert once, the worker watches it, the card state is stored', async () => {
    const { conversationId, answer } = await ask(alice, 'Báo tôi khi BTC xuống dưới 55000');
    expect(answer.toolCalls).toEqual([{ name: 'draft_alert', args: { symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000 }, ok: true, code: null }]);
    expect(answer.action).toEqual({ type: 'alert', symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000, priceAtDraft: 60000, status: 'pending', alertId: null });
    expect(answer.text).toContain('**Tạo**');
    expect(await alertsOf(alice)).toEqual([]);

    const res = await confirm(alice, answer.id).expect(201);
    const alert = res.body.data.alert;
    expect(alert).toMatchObject({ id: expect.any(Number), symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000, status: 'ACTIVE' });
    expect(res.body.data.message).toMatchObject({ id: answer.id, action: { status: 'created', alertId: alert.id } });
    expect((await alertsOf(alice)).map((a) => a.id)).toEqual([alert.id]);
    expect((await confirm(alice, answer.id).expect(409)).body.error.code).toBe('ACTION_ALREADY_DONE');
    expect((await dismiss(alice, answer.id).expect(409)).body.error.code).toBe('ACTION_ALREADY_DONE');
    expect((await stored(alice, conversationId))[1].action).toMatchObject({ status: 'created', alertId: alert.id });

    await tick(54999);
    while ((await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } })).status !== 'TRIGGERED') await new Promise((r) => setImmediate(r));
    expect(await prisma.notification.count({ where: { userId: alice.id, type: 'ALERT_TRIGGERED' } })).toBe(1);
  });

  it('two confirms at once: one 201, one ACTION_ALREADY_DONE, exactly one alert', async () => {
    const { answer } = await ask(alice, 'Báo tôi khi BTC xuống dưới 55k');
    const results = await Promise.all([confirm(alice, answer.id), confirm(alice, answer.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('ACTION_ALREADY_DONE');
    expect(await prisma.alert.count({ where: { userId: alice.id } })).toBe(1);
  });

  it('"Huỷ" dismisses the draft: no alert, and it cannot be created afterwards', async () => {
    const { conversationId, answer } = await ask(alice, 'Báo tôi khi BTC lên trên 70.000');
    expect(answer.action).toMatchObject({ condition: 'ABOVE', targetPrice: 70000, status: 'pending' });
    const res = await dismiss(alice, answer.id).expect(200);
    expect(res.body.data).toMatchObject({ id: answer.id, role: 'assistant', action: { status: 'dismissed', alertId: null } });
    expect((await confirm(alice, answer.id).expect(409)).body.error.code).toBe('ACTION_ALREADY_DONE');
    expect(await alertsOf(alice)).toEqual([]);
    expect((await stored(alice, conversationId))[1].action).toMatchObject({ status: 'dismissed' });
  });

  it('another user, a user message, an answer without a draft and an unknown id are ASSISTANT_MESSAGE_NOT_FOUND', async () => {
    const draft = await ask(alice, 'Báo tôi khi BTC xuống dưới 55000');
    const plain = await ask(alice, 'Giá BTC?');
    for (const [user, id] of [[bob, draft.answer.id], [alice, draft.answer.id - 1], [alice, plain.answer.id], [alice, 99999]] as const) {
      expect((await confirm(user, id).expect(404)).body.error.code).toBe('ASSISTANT_MESSAGE_NOT_FOUND');
      expect((await dismiss(user, id).expect(404)).body.error.code).toBe('ASSISTANT_MESSAGE_NOT_FOUND');
    }
    expect((await http().post('/api/v1/assistant/messages/abc/confirm-alert').set(alice.auth).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    expect((await stored(alice, draft.conversationId))[1].action).toMatchObject({ status: 'pending' });
  });

  it('a POST /alerts error on "Tạo" keeps the card pending, so the user can retry', async () => {
    const { answer } = await ask(alice, 'Báo tôi khi BTC xuống dưới 55000');
    await prisma.alert.createMany({ data: Array.from({ length: 20 }, () => ({ userId: alice.id, symbol: 'ETHUSDT', condition: 'ABOVE' as const, targetPrice: 1e6 })) });
    expect((await confirm(alice, answer.id).expect(409)).body.error.code).toBe('ALERT_LIMIT_REACHED');
    await prisma.alert.deleteMany({ where: { userId: alice.id } });
    await tick(54000); // the condition is met now
    expect((await confirm(alice, answer.id).expect(422)).body.error.code).toBe('ALERT_CONDITION_ALREADY_MET');
    expect(await prisma.alert.count({ where: { userId: alice.id } })).toBe(0);
    await tick(60000);
    expect((await confirm(alice, answer.id).expect(201)).body.data.message.action.status).toBe('created');
  });

  it('no card when a check fails: condition already met, price not in the message, limit reached', async () => {
    const met = (await ask(alice, 'Báo tôi khi BTC lên trên 50000')).answer;
    expect(met.action).toBeNull();
    expect(met.toolCalls).toEqual([expect.objectContaining({ name: 'draft_alert', ok: false, code: 'ALERT_CONDITION_ALREADY_MET' })]);
    expect(met.text).toContain('đã thoả mãn');
    const invented = (await ask(alice, 'Báo tôi khi BTC xuống dưới giá trong tin [[invent-price]]')).answer;
    expect(invented.action).toBeNull();
    expect(invented.toolCalls).toEqual([expect.objectContaining({ name: 'draft_alert', ok: false, code: 'PRICE_NOT_IN_MESSAGE' })]);
    await prisma.alert.createMany({ data: Array.from({ length: 20 }, () => ({ userId: alice.id, symbol: 'ETHUSDT', condition: 'ABOVE' as const, targetPrice: 1e6 })) });
    const full = (await ask(alice, 'Báo tôi khi BTC xuống dưới 55000')).answer;
    expect(full.action).toBeNull();
    expect(full.toolCalls[0]).toMatchObject({ ok: false, code: 'ALERT_LIMIT_REACHED' });
    expect(await prisma.alert.count({ where: { userId: alice.id } })).toBe(20);
  });
});
