import { expect, test, type Page } from '@playwright/test';
import { ApiUser, newVisitor, publishIdea, signUp, storeIdeas } from '../../helpers/community';
import { setLanguage } from '../../helpers/lang';
import { resetApp } from '../../helpers/reset';
import { notificationToast } from '../../helpers/toast';

test.beforeEach(async ({ request }) => resetApp(request));

const badge = (page: Page) => page.getByTestId('bell-badge');
const sentences = (page: Page) => page.getByTestId('notifications-panel').getByTestId('notification-text');
type List = { items: { type: string; payload: object }[]; unreadCount: number };

test('AC-COMM-09 community notifications', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const a = await signUp(page, 'An Nguyen');
  const [ideaId] = await storeIdeas(a.username, [{ title: 'BTC <b>chờ</b> phá vỡ' }]);
  const aApi = await ApiUser.login(a);
  const b = await ApiUser.create('Binh Tran');
  const own = await aApi.ok<{ id: number }>('POST', `/ideas/${ideaId}/comments`, { body: 'Câu hỏi của tác giả' });
  // 23 older comments, so the newest ones are not on the first page.
  for (let i = 0; i < 22; i++) await aApi.ok('POST', `/ideas/${ideaId}/comments`, { body: `Ghi chú số ${i}` });

  // A's bell is open on an ordinary page: nothing yet, also not for A's own comments.
  await page.goto('/about');
  await expect(page.getByTestId('bell')).toBeVisible();
  await page.getByTestId('bell').click();
  await expect(page.getByTestId('notifications-empty')).toBeVisible();

  // Everything B does arrives live, as a toast and in the bell, without a reload.
  const comment = await b.ok<{ id: number }>('POST', `/ideas/${ideaId}/comments`, { body: 'Tôi <i>đồng ý</i> với bạn' });
  await expect(notificationToast(page).first()).toHaveText('Binh Tran đã bình luận về ý tưởng “BTC <b>chờ</b> phá vỡ”');
  await expect(badge(page)).toHaveText('1');
  const reply = await b.ok<{ id: number }>('POST', `/ideas/${ideaId}/comments`, { body: 'Trả lời câu hỏi', parentId: own.id });
  await expect(badge(page)).toHaveText('2');
  await b.ok('PUT', `/ideas/${ideaId}/like`);
  await expect(badge(page)).toHaveText('3');
  await b.ok('DELETE', `/ideas/${ideaId}/like`);
  await b.ok('PUT', `/ideas/${ideaId}/like`); // liked twice: still one notification
  await b.ok('PUT', `/users/${a.username}/follow`);
  await expect(badge(page)).toHaveText('4');
  await expect(sentences(page)).toHaveText([
    'Binh Tran đã theo dõi bạn',
    'Binh Tran đã thích ý tưởng “BTC <b>chờ</b> phá vỡ”',
    'Binh Tran đã trả lời bình luận của bạn trong ý tưởng “BTC <b>chờ</b> phá vỡ”',
    'Binh Tran đã bình luận về ý tưởng “BTC <b>chờ</b> phá vỡ”',
  ]);
  await expect(page.getByTestId('notification-excerpt')).toHaveText(['Trả lời câu hỏi', 'Tôi <i>đồng ý</i> với bạn']);
  // A does the same to A's own things: no notification. Nothing in the answer tells who B is beyond name and username.
  await aApi.ok('PUT', `/ideas/${ideaId}/like`);
  await aApi.ok('POST', `/ideas/${ideaId}/comments`, { body: 'Cảm ơn', parentId: own.id });
  const list = await aApi.ok<List>('GET', '/notifications');
  expect(list.items.map((n) => n.type)).toEqual(['COMMUNITY_FOLLOW', 'COMMUNITY_LIKE', 'COMMUNITY_REPLY', 'COMMUNITY_COMMENT']);
  expect(JSON.stringify(list.items)).not.toContain(b.me.email);

  // A comment notification opens the post at that comment (second page of comments) and is read.
  await sentences(page).nth(3).click();
  await expect(page).toHaveURL(new RegExp(`/ideas/${ideaId}#comment-${comment.id}$`));
  await expect(page.getByTestId('page-idea')).toBeVisible();
  await expect(page.getByTestId(`comment-${comment.id}`)).toBeInViewport();
  await expect(badge(page)).toHaveText('3');
  // The follower's notification opens the profile.
  await page.getByTestId('bell').click();
  await sentences(page).first().click();
  await expect(page).toHaveURL(/\/u\/binh_tran$/);
  await expect(page.getByTestId('profile-name')).toHaveText('Binh Tran');
  await expect(badge(page)).toHaveText('2');

  // C follows A and hears of A's next idea, live.
  const c = await newVisitor(browser);
  await signUp(c, 'Chi Pham');
  await c.goto(`/u/${a.username}`);
  await expect(c.getByTestId('page-profile')).toBeVisible();
  await c.getByTestId('follow-button').click();
  await expect(c.getByTestId('profile-count-followers')).toHaveText('2');
  await expect(badge(page)).toHaveText('3');
  const idea = await publishIdea(aApi, { title: 'Ý tưởng mới cho người theo dõi' });
  await expect(badge(c)).toHaveText('1');
  await c.getByTestId('bell').click();
  await expect(sentences(c)).toHaveText(['An Nguyen vừa đăng ý tưởng “Ý tưởng mới cho người theo dõi”']);
  await sentences(c).first().click();
  await expect(c).toHaveURL(new RegExp(`/ideas/${idea.id}$`));
  await expect(c.getByTestId('idea-title')).toHaveText('Ý tưởng mới cho người theo dõi');
  await c.context().close();

  // The page with all notifications has the same sentences and links, in both languages.
  await page.goto('/me/notifications');
  await expect(page).toHaveURL(/\/notifications$/);
  const rows = page.getByTestId('notifications-page-list').locator('li');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0).getByTestId('notification-text')).toContainText('Chi Pham đã theo dõi bạn');
  await expect(rows.nth(0).getByTestId('notification-link')).toHaveAttribute('href', '/u/chi_pham');
  await expect(rows.nth(3).getByTestId('notification-link')).toHaveAttribute('href', `/ideas/${ideaId}#comment-${reply.id}`);
  await setLanguage(page, 'en');
  await expect(rows.nth(3).getByTestId('notification-text')).toContainText('Binh Tran replied to your comment on the idea “BTC <b>chờ</b> phá vỡ”');
  await rows.nth(3).getByTestId('notification-link').click();
  await expect(page).toHaveURL(new RegExp(`/ideas/${ideaId}#comment-${reply.id}$`));
  await expect(page.getByTestId(`comment-${reply.id}`)).toBeInViewport();

  // Chart page: the same list under the chart; "current pair only" keeps what is about that pair.
  await page.goto('/chart/ETHUSDT');
  await expect(page.getByTestId('chart-root')).toBeVisible();
  await page.getByTestId('bottom-tab-notifications').click();
  const bottom = page.getByTestId('bottom-panel-body').locator('[data-testid^="bottom-notification-"]');
  await expect(bottom).toHaveCount(5);
  await expect(bottom.nth(1)).toContainText('Binh Tran followed you');
  await page.getByTestId('bottom-current-only').check();
  await expect(page.getByTestId('bottom-notifications-empty')).toBeVisible();
  await aApi.close();
  await b.close();
});
