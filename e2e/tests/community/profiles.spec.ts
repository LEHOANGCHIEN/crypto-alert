import { expect, test } from '@playwright/test';
import { registerViaUi } from '../../helpers/auth';
import { PASSWORD, withDb } from '../../helpers/community';
import { googleSignIn, nextGoogleIdentity } from '../../helpers/oauth';
import { expectNoSiteOverflow } from '../../helpers/overflow';
import { resetApp } from '../../helpers/reset';
import { appToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-COMM-01 usernames, public profile and profile settings', async ({ page, browser, baseURL }) => {
  // Password account: the username comes from the display name, not from the mailbox.
  await registerViaUi(page, { email: 'zq.mailbox77@example.com', displayName: 'Lê Hoàng Chiến', password: PASSWORD });
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await page.goto('/me/settings#profile');
  await expect(page).toHaveURL(/\/settings#profile$/);
  await expect(page.getByTestId('settings-section-profile')).toBeInViewport();
  await expect(page.getByTestId('field-username')).toHaveValue('le_hoang_chien');
  await expect(page.getByTestId('field-displayName')).toHaveValue('Lê Hoàng Chiến');

  // Google account with the same name: the smallest free number.
  const second = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  const googlePage = await second.newPage();
  await nextGoogleIdentity(googlePage.request, { sub: 'g-chien', email: 'kx.private99@gmail.com', emailVerified: true, name: 'LÊ HOÀNG CHIẾN' });
  await googleSignIn(googlePage);
  await googlePage.goto('/settings');
  await expect(googlePage.getByTestId('field-username')).toHaveValue('le_hoang_chien_1');
  await second.close();

  // Field errors: too short, reserved, taken, bio too long.
  const save = page.getByTestId('save-public-profile');
  const username = page.getByTestId('field-username');
  await username.fill('ab');
  await save.click();
  await expect(page.getByTestId('error-username')).toHaveText('Định dạng không hợp lệ.');
  await username.fill('Admin');
  await save.click();
  await expect(page.getByTestId('error-username')).toHaveText('Tên này được dành riêng, vui lòng chọn tên khác.');
  await username.fill('demo');
  await save.click();
  await expect(page.getByTestId('error-username')).toHaveText('Tên người dùng này đã có người dùng.');
  await username.fill('Chien_99');
  await expect(page.getByTestId('error-username')).toHaveCount(0);
  await page.getByTestId('field-bio').fill('x'.repeat(161));
  await expect(page.getByTestId('counter-bio')).toHaveText('161/160');
  await save.click();
  await expect(page.getByTestId('error-bio')).toHaveText('Không được vượt quá 160 ký tự.');

  // Valid: name, username and bio change together and survive a reload.
  await page.getByTestId('field-displayName').fill('Chiến Lê');
  await page.getByTestId('field-bio').fill('Theo dõi BTC <b>mỗi ngày</b>');
  await save.click();
  await expect(appToast(page)).toContainText('Đã lưu hồ sơ công khai.');
  await expect(username).toHaveValue('chien_99');
  await page.reload();
  await expect(username).toHaveValue('chien_99');
  await expect(page.getByTestId('field-bio')).toHaveValue('Theo dõi BTC <b>mỗi ngày</b>');
  await page.getByTestId('view-public-profile').click();
  await expect(page).toHaveURL(/\/u\/chien_99$/);
  await expect(page.getByTestId('profile-edit')).toBeVisible();

  // What a guest sees, on the page and in the API: public fields only.
  const { id, createdAt } = await withDb((db) => db.user.findUniqueOrThrow({ where: { username: 'chien_99' }, select: { id: true, createdAt: true } }));
  const guestContext = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  const guest = await guestContext.newPage();
  await guest.goto('/u/chien_99');
  await expect(guest.getByTestId('profile-name')).toHaveText('Chiến Lê');
  await expect(guest.getByTestId('profile-username')).toHaveText('@chien_99');
  await expect(guest.getByTestId('profile-bio')).toHaveText('Theo dõi BTC <b>mỗi ngày</b>');
  const month = createdAt.toISOString().slice(0, 7);
  await expect(guest.getByTestId('profile-joined')).toHaveText(`Tham gia tháng ${month.slice(5)}/${month.slice(0, 4)}`);
  for (const count of ['followers', 'following', 'ideas', 'minds']) await expect(guest.getByTestId(`profile-count-${count}`)).toHaveText('0');
  await expect(guest.getByTestId('profile-edit')).toHaveCount(0);
  expect(await guest.content()).not.toMatch(/zq\.mailbox77|@example\.com|"role"|"id"/);
  const json = await (await guest.request.get('/api/v1/users/chien_99')).json();
  expect(json.data).toEqual({ username: 'chien_99', displayName: 'Chiến Lê', bio: 'Theo dõi BTC <b>mỗi ngày</b>', joinedAt: month, followers: 0, following: 0, ideas: 0, minds: 0, followedByMe: false });
  expect(Object.values(json.data as object)).not.toContain(id);

  // Tabs have their own address; unknown people are a 404 page.
  for (const tab of ['minds', 'followers', 'following']) {
    await guest.getByTestId(`profile-tab-${tab}`).click();
    await expect(guest).toHaveURL(new RegExp(`/u/chien_99/${tab}$`));
    await expect(guest.getByTestId(`profile-tab-${tab}`)).toHaveAttribute('aria-current', 'page');
  }
  await guest.setViewportSize({ width: 390, height: 844 });
  await expectNoSiteOverflow(guest, '/u/chien_99');
  for (const unknown of ['/u/le_hoang_chien', '/u/nobody-here']) {
    await guest.goto(unknown);
    await expect(guest.getByTestId('page-not-found')).toBeVisible();
  }
  await guestContext.close();

  // Every account has a valid, unique username (the backfill of older accounts: username-backfill.int-spec.ts).
  const names = await withDb((db) => db.user.findMany({ select: { username: true } }));
  expect(names.map((n) => n.username)).toContain('demo');
  for (const { username: name } of names) expect(name).toMatch(/^[a-z0-9_]{3,20}$/);
});
