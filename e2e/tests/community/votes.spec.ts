import { expect, test, type Page } from '@playwright/test';
import { ApiUser, newVisitor, signUp } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const expectSplit = async (page: Page, bull: [string, string], bear: [string, string]) => {
  await expect(page.getByTestId('vote-bull-share')).toHaveText(bull[0]);
  await expect(page.getByTestId('vote-bull-count')).toHaveText(bull[1]);
  await expect(page.getByTestId('vote-bear-share')).toHaveText(bear[0]);
  await expect(page.getByTestId('vote-bear-count')).toHaveText(bear[1]);
};

test('AC-COMM-08 daily bull and bear votes', async ({ page, browser }) => {
  await signUp(page, 'Voter One', { verified: false }); // a login is enough
  await page.goto('/symbols/BTCUSDT');
  await expect(page.getByTestId('vote-card')).toContainText('Cảm xúc cộng đồng');
  await expect(page.getByTestId('vote-empty')).toHaveText('Chưa có phiếu hôm nay');
  await page.getByTestId('vote-bull').click();
  await expect(page.getByTestId('vote-bull')).toHaveAttribute('aria-pressed', 'true');
  await expectSplit(page, ['100%', '1'], ['0%', '0']);

  // Switching changes the vote, it does not add one.
  await page.getByTestId('vote-bear').click();
  await expect(page.getByTestId('vote-bear')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('vote-bull')).toHaveAttribute('aria-pressed', 'false');
  await expectSplit(page, ['0%', '0'], ['100%', '1']);

  // A second person counts; a reload keeps the own vote.
  const second = await ApiUser.create('Voter Two');
  await second.ok('PUT', '/symbols/BTCUSDT/vote', { side: 'bull' });
  await page.reload();
  await expectSplit(page, ['50%', '1'], ['50%', '1']);
  await expect(page.getByTestId('vote-bear')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('vote-bar')).toHaveAttribute('data-bull', '50');

  // Guests see the split and a login link that returns here. Another coin has its own votes.
  const guest = await newVisitor(browser);
  await guest.goto('/symbols/ETHUSDT');
  await expect(guest.getByTestId('vote-empty')).toBeVisible();
  await guest.goto('/symbols/BTCUSDT');
  await expectSplit(guest, ['50%', '1'], ['50%', '1']);
  await expect(guest.getByTestId('vote-bull')).toHaveCount(0);
  await expect(guest.getByTestId('vote-login')).toHaveText('Đăng nhập để bình chọn');
  await guest.getByTestId('vote-login').click();
  await expect(guest).toHaveURL(/\/login$/);

  // A click on the own vote takes it back.
  await page.getByTestId('vote-bear').click();
  await expectSplit(page, ['100%', '1'], ['0%', '0']);
  await Promise.all([second.close(), guest.context().close()]);
});
