import { expect, test } from '@playwright/test';
import { recordToasts } from '../../helpers/alerts';
import { ApiUser, signUp } from '../../helpers/community';
import { ask, codeOf, lastAnswer, openDock, VI_ERRORS } from '../../helpers/assistant';
import { pushTick } from '../../helpers/market';
import { resetApp } from '../../helpers/reset';
import { notificationToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

type Alert = { id: number; symbol: string; condition: string; targetPrice: number; status: string };

test('AC-ASST-04 alert by text: draft, confirm, cancel, refusals and the active-alert limit', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await recordToasts(page);
  // A fresh account: the demo user already has active alerts and the AC starts at 0/20.
  const person = await signUp(page, 'Alert Drafter');
  const me = await ApiUser.login(person);
  const alerts = () => me.ok<Alert[]>('GET', '/alerts');
  await pushTick(request, 'BTCUSDT', 60000);
  await page.goto('/');
  await expect(page.getByTestId('page-home')).toBeVisible();
  await openDock(page);

  // The draft card; nothing is created yet.
  await ask(page, 'Báo tôi khi BTC xuống dưới 55000');
  const first = lastAnswer(page);
  const card = first.getByTestId('assistant-alert-card');
  await expect(card).toHaveAttribute('data-status', 'pending');
  await expect(card.getByTestId('assistant-alert-summary')).toHaveText('BTCUSDT · Xuống dưới · 55.000');
  await expect(card).toContainText('Giá lúc soạn: 60.000');
  await expect(card.getByTestId('assistant-alert-count')).toHaveText('Bạn đang có 0/20 cảnh báo');
  expect(await alerts()).toEqual([]);

  // "Tạo" creates it through the alerts service; a tick at 54999 triggers it (toast + notification).
  await card.getByTestId('assistant-alert-create').click();
  await expect(card).toHaveAttribute('data-status', 'created');
  await expect(card.getByTestId('assistant-alert-done')).toHaveText('Đã tạo cảnh báo · Xem cảnh báo');
  const [created] = await alerts();
  expect(created).toMatchObject({ symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000, status: 'ACTIVE' });
  await pushTick(request, 'BTCUSDT', 54999);
  await expect(notificationToast(page).filter({ hasText: 'BTCUSDT' })).toBeVisible();
  await expect.poll(async () => (await me.ok<{ items: unknown[] }>('GET', '/notifications')).items.length).toBe(1);
  expect((await alerts())[0].status).toBe('TRIGGERED');

  // A second confirm through the API → ACTION_ALREADY_DONE.
  const firstId = Number(await first.getAttribute('data-message-id'));
  expect(await codeOf(await me.send('POST', `/assistant/messages/${firstId}/confirm-alert`), 409)).toBe('ACTION_ALREADY_DONE');

  // A new draft + "Huỷ" → "Đã huỷ", no alert.
  await ask(page, 'Báo tôi khi BTC xuống dưới 40000');
  const second = lastAnswer(page).getByTestId('assistant-alert-card');
  await second.getByTestId('assistant-alert-dismiss').click();
  await expect(second).toHaveAttribute('data-status', 'dismissed');
  await expect(second.getByTestId('assistant-alert-done')).toHaveText('Đã huỷ');
  expect(await alerts()).toHaveLength(1);

  // A condition already met (price 54999 ≥ 50000) → no card, the answer says so.
  await ask(page, 'Báo tôi khi BTC lên trên 50000');
  await expect(lastAnswer(page).getByTestId('assistant-alert-card')).toHaveCount(0);
  await expect(lastAnswer(page).getByTestId('assistant-answer')).toContainText('Điều kiện này đã thoả mãn');
  await expect(lastAnswer(page).getByTestId('assistant-tool')).toHaveAttribute('data-code', 'ALERT_CONDITION_ALREADY_MET');

  // A price the user did not write → no card, PRICE_NOT_IN_MESSAGE on the ✕ chip.
  await ask(page, '[[invent-price]] Báo tôi khi BTC xuống dưới 45000');
  await expect(lastAnswer(page).getByTestId('assistant-alert-card')).toHaveCount(0);
  const chip = lastAnswer(page).getByTestId('assistant-tool');
  await expect(chip).toHaveAttribute('data-ok', 'false');
  await expect(chip).toHaveAttribute('data-code', 'PRICE_NOT_IN_MESSAGE');
  await expect(chip).toContainText('✕');
  expect(await alerts()).toHaveLength(1);

  // A draft at 19 active alerts; the 20th is created elsewhere; "Tạo" shows ALERT_LIMIT_REACHED and the card stays pending.
  for (let i = 0; i < 19; i++) await me.ok('POST', '/alerts', { symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: 100000 + i });
  await ask(page, 'Báo tôi khi BTC xuống dưới 30000');
  const third = lastAnswer(page).getByTestId('assistant-alert-card');
  await expect(third).toHaveAttribute('data-status', 'pending');
  await me.ok('POST', '/alerts', { symbol: 'BTCUSDT', condition: 'ABOVE', targetPrice: 200000 });
  await third.getByTestId('assistant-alert-create').click();
  await expect(third.getByTestId('assistant-alert-error')).toHaveText(VI_ERRORS.ALERT_LIMIT_REACHED);
  await expect(third).toHaveAttribute('data-status', 'pending');
  expect((await alerts()).filter((a) => a.status === 'ACTIVE')).toHaveLength(20);

  // A reload keeps every card state; the created alert is listed on the alerts page.
  await page.reload();
  await openDock(page);
  await expect(page.getByTestId('assistant-alert-card')).toHaveCount(3);
  expect(await page.getByTestId('assistant-alert-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')))).toEqual(['created', 'dismissed', 'pending']);
  await page.getByTestId('assistant-alert-card').first().getByRole('link', { name: 'Xem cảnh báo' }).click();
  await expect(page).toHaveURL(/\/alerts$/);
  await expect(page.getByTestId(`alerts-row-${created.id}`)).toBeVisible();
  await me.close();
});
