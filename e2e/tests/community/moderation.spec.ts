import { expect, test } from '@playwright/test';
import { ApiUser, errorCode, idOf, newVisitor, pickMenu, setRole, signUp, storeIdeas } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';
import { appToast, notificationToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-COMM-10 reports and the admin queue', async ({ page, browser, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const author = await signUp(page, 'Tac Gia');
  const [ideaId] = await storeIdeas(author.username, [{ title: 'Ý tưởng sẽ bị gỡ' }]);
  const second = await ApiUser.create('Reader Two');
  const third = await ApiUser.create('Reader Three');

  await page.goto('/minds');
  await expect(page.getByTestId('page-minds')).toBeVisible();
  await page.getByTestId('field-mind').fill('Mua coin này chắc chắn lãi 100%');
  await page.getByTestId('chip-mind-coin-button').click();
  await page.getByTestId('chip-mind-coin-search').fill('bitcoin');
  await page.getByTestId('chip-mind-coin-option-BTCUSDT').click();
  await page.getByTestId('submit-mind').click();
  await expect(page.getByTestId('mind-body')).toHaveText('Mua coin này chắc chắn lãi 100%');
  const mind = { id: await idOf(page.locator('[data-testid="mind-list"] > div').first()) };
  const mindCard = `mind-${mind.id}`;

  // Authors edit and delete, but cannot report; the API refuses it too.
  await page.getByTestId(`menu-${mindCard}`).click();
  await expect(page.locator(`[data-testid^="menu-${mindCard}-item-"]`)).toHaveText(['Sửa', 'Xoá']);
  const own = await second.ok<{ id: number }>('POST', `/minds/${mind.id}/comments`, { body: 'Bình luận của tôi' });
  expect(await errorCode(await second.send('POST', '/reports', { targetType: 'comment', targetId: own.id, reason: 'spam' }), 403)).toBe('FORBIDDEN');

  // A reader reports with a reason and a note.
  const reader = await newVisitor(browser);
  await signUp(reader, 'Reader One');
  await reader.goto('/minds');
  await pickMenu(reader, mindCard, 'report');
  await expect(reader.getByTestId('report-dialog')).toBeVisible();
  await reader.getByTestId('report-reason-scam').check();
  await reader.getByTestId('field-report-note').fill('Hứa hẹn <b>lợi nhuận</b>');
  await reader.getByTestId('report-submit').click();
  await expect(appToast(reader)).toHaveText(/Đã gửi báo cáo/);
  await expect(reader.getByTestId('report-dialog')).toHaveCount(0);

  // Two more people: the third report hides it for everybody but the author.
  await second.ok('POST', '/reports', { targetType: 'mind', targetId: mind.id, reason: 'scam' });
  await reader.goto(`/minds/${mind.id}`);
  await expect(reader.getByTestId(mindCard)).toBeVisible();
  await third.ok('POST', '/reports', { targetType: 'mind', targetId: mind.id, reason: 'spam' });
  await reader.reload();
  await expect(reader.getByTestId('page-not-found')).toBeVisible();
  await reader.goto('/minds');
  await expect(reader.getByTestId('minds-empty')).toBeVisible();
  await page.goto(`/minds/${mind.id}`);
  await expect(page.getByTestId('status-banner')).toContainText('Đang ẩn chờ kiểm duyệt');
  await page.goto('/me/ideas?tab=minds');
  await expect(page.getByTestId(mindCard).getByTestId('status-badge')).toHaveText('Đang ẩn');

  // The queue is for admins only.
  await reader.goto('/me/moderation');
  await expect(reader.getByTestId('page-not-found')).toBeVisible();
  await reader.getByTestId('user-menu').click();
  await expect(reader.getByTestId('menu-ideas')).toBeVisible();
  await expect(reader.getByTestId('menu-moderation')).toHaveCount(0);
  expect(await errorCode(await second.send('GET', '/admin/moderation'), 403)).toBe('FORBIDDEN');
  expect(await errorCode(await second.send('POST', `/admin/moderation/mind/${mind.id}`, { action: 'restore' }), 403)).toBe('FORBIDDEN');

  const admin = await newVisitor(browser);
  const boss = await signUp(admin, 'Quan Tri');
  await setRole(request, boss.email, 'admin');
  await admin.goto('/minds');
  await expect(admin.getByTestId('page-minds')).toBeVisible();
  await admin.getByTestId('user-menu').click();
  await admin.getByTestId('menu-moderation').click();
  await expect(admin.getByTestId('page-moderation')).toBeVisible();
  const item = admin.getByTestId(`queue-${mindCard}`);
  await expect(item.getByTestId('queue-body')).toHaveText('Mua coin này chắc chắn lãi 100%');
  await expect(item.getByTestId('status-badge')).toHaveText('Đang ẩn');
  await expect(item.getByTestId('queue-hidden-by')).toHaveText('Ẩn do nhiều báo cáo');
  await expect(item.getByTestId('queue-reports')).toHaveText('3 báo cáo');
  await expect(item.getByTestId('queue-reason-scam')).toHaveText('Lừa đảo: 2');
  await expect(item.getByTestId('queue-reason-spam')).toHaveText('Spam, quảng cáo: 1');
  await expect(item.getByTestId('queue-notes').locator('li')).toHaveText(['Hứa hẹn <b>lợi nhuận</b>']);

  // Restore: visible again, the queue is empty.
  await item.getByTestId('queue-restore').click();
  await expect(admin.getByTestId('moderation-empty')).toBeVisible();
  await reader.goto('/minds');
  await expect(reader.getByTestId(mindCard)).toBeVisible();

  // A reported idea stays visible and waits in the queue; the admin removes it.
  await second.ok('POST', '/reports', { targetType: 'idea', targetId: ideaId, reason: 'other' });
  await reader.goto(`/ideas/${ideaId}`);
  await expect(reader.getByTestId('idea-title')).toHaveText('Ý tưởng sẽ bị gỡ');
  await admin.reload();
  const idea = admin.getByTestId(`queue-idea-${ideaId}`);
  await expect(idea.getByTestId('status-badge')).toHaveText('Đã đăng');
  await idea.getByTestId('queue-remove').click();
  await expect(admin.getByTestId('confirm-dialog')).toContainText('Gỡ nội dung này?');
  await admin.getByTestId('confirm-ok').click();
  await expect(admin.getByTestId('moderation-empty')).toBeVisible();

  // The author is told live and is the only reader left, next to admins.
  await expect(notificationToast(page).getByText('Ý tưởng “Ý tưởng sẽ bị gỡ” của bạn đã bị gỡ bởi quản trị viên', { exact: true })).toBeVisible();
  await page.getByTestId('bell').click();
  await page.getByTestId('notifications-panel').getByTestId('notification-text').first().click();
  await expect(page).toHaveURL(new RegExp(`/ideas/${ideaId}$`));
  await expect(page.getByTestId('status-banner')).toContainText('Đã bị gỡ bởi quản trị viên');
  await page.goto('/me/ideas');
  await expect(page.getByTestId(`my-idea-${ideaId}`).getByTestId('status-badge')).toHaveText('Đã gỡ');
  await reader.reload();
  await expect(reader.getByTestId('page-not-found')).toBeVisible();

  // Admins have the same decisions in the menu of the item.
  await admin.goto(`/ideas/${ideaId}`);
  await expect(admin.getByTestId('status-banner')).toBeVisible();
  await pickMenu(admin, `idea-${ideaId}`, 'restore');
  await expect(admin.getByTestId('status-banner')).toHaveCount(0);
  await reader.reload();
  await expect(reader.getByTestId('idea-title')).toHaveText('Ý tưởng sẽ bị gỡ');
  await Promise.all([reader.context().close(), admin.context().close(), second.close(), third.close()]);
});
