import { expect, test, type Page } from '@playwright/test';
import { pngImage } from '../../../backend/test/helpers/images';
import { DEMO } from '../../helpers/auth';
import { openChart } from '../../helpers/chart';
import { ApiUser, errorCode, IDEA_BODY, ideaForm, signUp } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';
import { appToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

/** "Publish idea" on the drawn chart (or the button of the capture bar) → the form with the preview of the snapshot. */
async function capture(page: Page, { symbol = 'BTCUSDT', interval = '1h', button = 'chart-publish' } = {}): Promise<void> {
  await expect(page.getByTestId('chart-root')).toHaveAttribute('data-visible-range', /^\d+,\d+$/);
  await page.getByTestId(button).click();
  await expect(page.getByTestId('page-idea-new')).toBeVisible();
  await expect(page).toHaveURL(/\/ideas\/new$/);
  await expect(page.getByTestId('idea-form').getByTestId('community-symbol')).toHaveText(symbol);
  await expect(page.getByTestId('idea-interval')).toHaveText(interval);
  await expect.poll(() => page.getByTestId('idea-preview').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(200);
}

test('AC-COMM-02 publish an idea from the chart', async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // A guest: the empty /ideas has the button too; it leads to /login and back to /ideas/new.
  const guestContext = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const guest = await guestContext.newPage();
  await guest.goto('/ideas');
  await expect(guest.getByTestId('ideas-empty')).toContainText('Chưa có ý tưởng nào.');
  await expect(guest.getByTestId('ideas-publish')).toBeVisible();
  await guest.getByTestId('ideas-empty-publish').click();
  await expect(guest).toHaveURL(/\/login$/);
  await expect(guest.getByTestId('page-login')).toBeVisible();
  await guest.getByTestId('field-email').fill(DEMO.email);
  await guest.getByTestId('field-password').fill(DEMO.password);
  await guest.getByTestId('submit-login').click();
  await expect(guest).toHaveURL(/\/ideas\/new$/);
  await expect(guest.getByTestId('idea-step1')).toBeVisible();
  await guestContext.close();

  // A guest logs in first and comes back to the same chart.
  await openChart(page, '/chart/BTCUSDT?tf=1h');
  await page.getByTestId('chart-publish').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('page-login')).toBeVisible();
  await page.getByTestId('field-email').fill(DEMO.email);
  await page.getByTestId('field-password').fill(DEMO.password);
  await page.getByTestId('submit-login').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT\?tf=1h$/);

  // The snapshot lives in memory: after a reload the page is step 1 again, preset to the last pair and the default timeframe.
  await capture(page);
  await page.reload();
  await expect(page.getByTestId('idea-step1')).toContainText('Ý tưởng luôn kèm một biểu đồ.');
  await expect(page.getByTestId('idea-step')).toHaveText('Bước 1/2');
  await expect(page.getByTestId('chip-idea-coin-button')).toContainText('BTC');
  await expect(page.getByTestId('idea-tf-1h')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('idea-open-capture').click();
  await expect(page).toHaveURL(/\/chart\/BTCUSDT\?tf=1h&publish=1$/);
  await expect(page.getByTestId('publish-bar')).toContainText('Bước 2/2');
  await capture(page, { button: 'publish-bar-capture' });

  // A title of 2 characters is refused; an empty body is not (no field error, no "required").
  await expect(page.locator('label[for="body"]')).toHaveText('Nội dung (không bắt buộc)');
  await expect(page.getByTestId('counter-body')).toHaveText('0/5.000');
  await page.getByTestId('field-title').fill(' Ab ');
  await page.getByTestId('idea-submit').click();
  await expect(page.getByTestId('error-title')).toHaveText('Phải có ít nhất 3 ký tự.');
  await expect(page.getByTestId('error-body')).toHaveCount(0);
  await expect(page).toHaveURL(/\/ideas\/new$/);
  await expect(page.getByTestId('page-idea-new')).toBeVisible();

  // A title of 3 characters and no body publishes; the idea page has no empty body block.
  await page.getByTestId('field-title').fill('BTC');
  await expect(page.getByTestId('error-title')).toHaveCount(0);
  await page.getByTestId('idea-submit').click();
  await expect(page.getByTestId('page-idea')).toBeVisible();
  await expect(page).toHaveURL(/\/ideas\/\d+$/);
  await expect(page.getByTestId('idea-title')).toHaveText('BTC');
  await expect(page.getByTestId('idea-open-chart')).toBeVisible();
  await expect(page.getByTestId('idea-body')).toHaveCount(0);

  // A second idea with a body.
  await openChart(page, '/chart/BTCUSDT?tf=1h');
  await capture(page);
  await page.getByTestId('field-body').fill('x'.repeat(99));
  await expect(page.getByTestId('counter-body')).toHaveText('99/5.000');
  await page.getByTestId('field-title').fill('BTC sắp phá vỡ kháng cự');
  await page.getByTestId('field-body').fill(`${IDEA_BODY}\n\nXem thêm https://example.com/btc.`);
  await expect(page.getByTestId('idea-direction-neutral')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('idea-direction-long').click();
  await page.getByTestId('idea-submit').click();

  await expect(page.getByTestId('page-idea')).toBeVisible();
  await expect(page).toHaveURL(/\/ideas\/\d+$/);
  const id = Number(page.url().split('/').at(-1));
  await expect(page.getByTestId('idea-title')).toHaveText('BTC sắp phá vỡ kháng cự');
  await expect(page.getByTestId('author-link')).toHaveText(DEMO.displayName);
  await expect(page.getByTestId('author-link')).toHaveAttribute('href', '/u/demo');
  await expect(page.getByTestId('idea-direction')).toHaveAttribute('data-direction', 'long');
  await expect(page.getByTestId('community-symbol')).toHaveText('BTCUSDT');
  await expect(page.getByTestId('idea-interval')).toHaveText('1h');
  await expect(page.getByTestId('idea-body')).toHaveText(/^Giá đang tích lũy[\s\S]*\n\nXem thêm https:\/\/example\.com\/btc\.$/, { useInnerText: true });
  const link = page.getByTestId('idea-body').getByRole('link');
  await expect(link).toHaveAttribute('href', 'https://example.com/btc');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
  await expect.poll(() => page.getByTestId('idea-image').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(200);
  const image = await page.request.get(`/api/v1/ideas/${id}/image`);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toMatch(/^image\/(webp|png)$/);
  expect(image.headers()['x-content-type-options']).toBe('nosniff');
  // Published: the snapshot is gone from the memory.
  await page.goto('/ideas/new');
  await expect(page.getByTestId('idea-step1')).toBeVisible();

  // /ideas → "Publish idea" → step 1 (ETHUSDT, 4h) → the chart with the capture bar → back to the form with that coin and timeframe.
  await page.goto('/ideas');
  await expect(page.getByTestId('ideas-publish')).toHaveText('Đăng ý tưởng');
  await page.getByTestId('ideas-publish').click();
  await expect(page).toHaveURL(/\/ideas\/new$/);
  await expect(page.getByTestId('page-idea-new')).toBeVisible();
  await page.getByTestId('chip-idea-coin-button').click();
  await page.getByTestId('chip-idea-coin-search').fill('ethereum');
  await page.getByTestId('chip-idea-coin-option-ETHUSDT').click();
  await page.getByTestId('idea-tf-4h').click();
  await expect(page.getByTestId('idea-tf-4h')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('idea-open-capture').click();
  await expect(page).toHaveURL(/\/chart\/ETHUSDT\?tf=4h&publish=1$/);
  await expect(page.getByTestId('tf-4h')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('publish-bar')).toContainText('Bước 2/2 · Chỉnh khung giờ, chỉ báo và vùng nhìn như bạn muốn, rồi bấm');
  // "Huỷ" only drops the bar; the address is the plain chart.
  await page.getByTestId('publish-bar-cancel').click();
  await expect(page.getByTestId('publish-bar')).toHaveCount(0);
  await expect(page).toHaveURL(/\/chart\/ETHUSDT\?tf=4h$/);
  await page.goto('/chart/ETHUSDT?tf=4h&publish=1');
  await capture(page, { symbol: 'ETHUSDT', interval: '4h', button: 'publish-bar-capture' });
  // The capture left a plain chart in the history.
  await page.goBack();
  await expect(page).toHaveURL(/\/chart\/ETHUSDT\?tf=4h$/);
  await expect(page.getByTestId('chart-panel')).toBeVisible();
  await expect(page.getByTestId('publish-bar')).toHaveCount(0);


  // An unverified email: the reason and the way out, the idea is refused.
  const other = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const unverified = await other.newPage();
  await signUp(unverified, 'Chua Xac Minh', { verified: false });
  await openChart(unverified, '/chart/BTCUSDT?tf=1h');
  await capture(unverified);
  await unverified.getByTestId('field-title').fill('BTC sắp phá vỡ kháng cự');
  await unverified.getByTestId('field-body').fill(IDEA_BODY);
  const refused = unverified.waitForResponse((r) => r.url().endsWith('/api/v1/ideas') && r.status() !== 401);
  await unverified.getByTestId('idea-submit').click();
  expect(await errorCode((await refused) as never, 403)).toBe('EMAIL_NOT_VERIFIED');
  await expect(unverified.getByTestId('verify-notice')).toContainText('Bạn cần xác minh email');
  await expect(unverified.getByTestId('field-title')).toHaveValue('BTC sắp phá vỡ kháng cự');
  await unverified.getByTestId('verify-notice-resend').click();
  await expect(appToast(unverified)).toBeVisible();
  await other.close();

  // The server looks at the bytes: an SVG or a text called .png, too many bytes, wrong dimensions.
  const api = await ApiUser.create('Bad Files');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><script>alert(1)</script></svg>');
  for (const bad of [svg, Buffer.from('just text'), Buffer.concat([pngImage(800, 600), Buffer.alloc(1_048_576)]), pngImage(199, 600), pngImage(800, 1401)]) {
    expect(await errorCode(await api.send('POST', '/ideas', ideaForm({ title: 'A picture that is not one', image: bad })), 400)).toBe('IMAGE_INVALID');
  }
  await api.close();
});
