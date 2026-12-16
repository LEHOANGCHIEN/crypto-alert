import { expect, test } from '@playwright/test';
import { ApiUser, commentOf, errorCode, newVisitor, pickMenu, signUp } from '../../helpers/community';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-COMM-07 minds and plain user text', async ({ page, browser }) => {
  const other = await ApiUser.create('Other Person');
  await other.ok('POST', '/minds', { symbol: 'ETHUSDT', body: 'ETH trước đó' });
  const me = await signUp(page, 'Minh Le');

  // Post: coin and text are required, the counter counts.
  await page.goto('/minds');
  await expect(page.getByTestId('mind-list')).toContainText('ETH trước đó');
  await expect(page.getByTestId('chip-coin')).toHaveText('Tất cả coin');
  await expect(page.getByTestId('chip-mind-coin')).toHaveText('Chọn coin');
  await page.getByTestId('submit-mind').click();
  await expect(page.getByTestId('error-mind')).toHaveText('Trường này là bắt buộc.');
  await page.getByTestId('field-mind').fill('x'.repeat(1001));
  await expect(page.getByTestId('counter-mind')).toHaveText('1.001/1.000');
  await page.getByTestId('submit-mind').click();
  await expect(page.getByTestId('error-mind')).toHaveText('Không được vượt quá 1000 ký tự.');
  const danger = ['Dòng 1 <script>window.hacked = 1</script>', '<img src=x onerror="window.hacked = 2">', 'javascript:alert(1)', 'https://example.com/btc?a=1&b=2, data:text/html,x'].join('\n');
  await page.getByTestId('field-mind').fill(danger);
  await page.getByTestId('submit-mind').click();
  await expect(page.getByTestId('error-mind-coin')).toHaveText('Hãy chọn một coin.');
  await page.getByTestId('chip-mind-coin-button').click();
  await page.getByTestId('chip-mind-coin-search').fill('bitcoin');
  await page.getByTestId('chip-mind-coin-option-BTCUSDT').click();
  await page.getByTestId('submit-mind').click();

  // First in "Latest"; everything is text, only the http(s) address is a link.
  const mine = page.locator('[data-testid="mind-list"] > div').first();
  await expect(mine.getByTestId('author-link')).toHaveText('Minh Le');
  await expect(mine.getByTestId('mind-body')).toHaveText(danger, { useInnerText: true });
  await expect(mine.getByTestId('mind-body').locator('script, img')).toHaveCount(0);
  const links = mine.getByTestId('mind-body').getByRole('link');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute('href', 'https://example.com/btc?a=1&b=2');
  await expect(links).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
  await expect(links).toHaveAttribute('target', '_blank');
  expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined();
  const id = Number((await mine.getAttribute('data-testid'))!.replace('mind-', ''));
  const mind = page.getByTestId(`mind-${id}`);

  // Like and inline comments.
  await mind.getByTestId('like-button').click();
  await expect(mind.getByTestId('like-count')).toHaveText('1');
  await mind.getByTestId('mind-comments-toggle').click();
  await mind.getByTestId(`field-comment-mind-${id}`).fill('Bình luận <b>tại chỗ</b>');
  await mind.getByTestId(`submit-comment-mind-${id}`).click();
  await expect(commentOf(mind, 'Bình luận <b>tại chỗ</b>')).toBeVisible();
  await expect(mind.getByTestId('mind-comment-count')).toHaveText('1');
  await expect(page).toHaveURL(/\/minds$/);
  await expect(page.getByTestId('page-minds')).toBeVisible();

  // The coin filter, the page of the coin (its composer starts with that coin) and the profile show it too.
  await page.getByTestId('chip-coin-button').click();
  await page.getByTestId('chip-coin-option-ETHUSDT').click();
  await expect(page).toHaveURL(/\/minds\?coin=ETHUSDT$/);
  await expect(page.getByTestId('chip-coin-button')).toHaveText('ETH');
  await expect(page.getByTestId('mind-list')).toContainText('ETH trước đó');
  await expect(mind).toHaveCount(0);
  await page.goto('/symbols/BTCUSDT/community');
  await expect(page.getByTestId('symbol-community')).toBeVisible();
  await page.getByTestId('symbol-community-minds').click();
  await expect(page).toHaveURL(/\/symbols\/BTCUSDT\/community\?view=minds$/);
  await expect(mind).toBeVisible();
  await expect(page.getByTestId('mind-list')).not.toContainText('ETH trước đó');
  await expect(page.getByTestId('chip-mind-coin')).toContainText('BTC');
  await page.goto(`/u/${me.username}/minds`);
  await expect(mind).toBeVisible();

  // Edit and delete: the author only.
  expect(await errorCode(await other.send('PATCH', `/minds/${id}`, { body: 'x' }), 404)).toBe('MIND_NOT_FOUND');
  await pickMenu(page, `mind-${id}`, 'edit');
  await page.getByTestId(`field-edit-mind-${id}`).fill('Nội dung mới');
  await page.getByTestId(`submit-edit-mind-${id}`).click();
  await expect(mind.getByTestId('mind-body')).toHaveText('Nội dung mới');
  await expect(mind.getByTestId('edited-label').first()).toHaveText('(đã chỉnh sửa)');
  const guest = await newVisitor(browser);
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.goto(`/minds/${id}`);
  await expect(guest.getByTestId(`mind-${id}`)).toContainText('Nội dung mới');
  await expect(commentOf(guest, 'Bình luận <b>tại chỗ</b>')).toBeVisible();
  await expect(guest.getByTestId(`menu-mind-${id}`)).toHaveCount(0);
  await expectNoSiteOverflow(guest);
  await page.goto(`/minds/${id}`);
  await expect(page.getByTestId('page-mind')).toBeVisible();
  await pickMenu(page, `mind-${id}`, 'delete');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('page-minds')).toBeVisible();
  await expect(page.getByTestId('mind-list')).toContainText('ETH trước đó');
  await expect(mind).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByTestId('page-not-found')).toBeVisible();
  await Promise.all([other.close(), guest.context().close()]);
});
