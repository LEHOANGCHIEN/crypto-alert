import { expect, test, type Page } from '@playwright/test';
import { ApiUser, errorCode, newVisitor, publishIdea, signUp } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

const counts = async (page: Page, username: string, followers: string, following: string) => {
  await page.goto(`/u/${username}`);
  await expect(page.getByTestId('profile-count-followers')).toHaveText(followers);
  await expect(page.getByTestId('profile-count-following')).toHaveText(following);
};

test('AC-COMM-06 likes and follows', async ({ page, browser }) => {
  const author = await ApiUser.create('Alice Author');
  const idea = await publishIdea(author, { title: 'Ý tưởng để thích' });
  const me = await signUp(page, 'Bob Reader');

  // Like and unlike count once.
  await page.goto(`/ideas/${idea.id}`);
  const like = page.getByTestId('like-button');
  await expect(page.getByTestId('like-count')).toHaveText('0');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('like-count')).toHaveText('1');
  await page.reload();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('like-count')).toHaveText('0');
  for (let i = 0; i < 2; i++) expect(await author.ok('PUT', `/ideas/${idea.id}/like`)).toEqual({ liked: true, likeCount: 1 });

  // Follow from the idea.
  const follow = page.getByTestId('follow-button');
  await expect(follow).toHaveText('Theo dõi');
  await follow.click();
  await expect(follow).toHaveText('Đang theo dõi');
  await counts(page, author.me.username, '1', '0');
  await page.getByTestId('profile-tab-followers').click();
  await expect(page).toHaveURL(new RegExp(`/u/${author.me.username}/followers$`));
  await expect(page.getByTestId(`person-${me.username}`)).toContainText('Bob Reader');
  await counts(page, me.username, '0', '1');
  await page.getByTestId('profile-tab-following').click();
  await expect(page.getByTestId(`person-${author.me.username}`)).toContainText('Alice Author');

  // Unfollow from the profile.
  await page.getByTestId(`person-${author.me.username}`).click();
  await expect(page.getByTestId('profile-name')).toHaveText('Alice Author');
  await expect(follow).toHaveText('Đang theo dõi');
  await follow.click();
  await expect(follow).toHaveText('Theo dõi');
  await expect(page.getByTestId('profile-count-followers')).toHaveText('0');
  await page.getByTestId('profile-tab-followers').click();
  await expect(page.getByTestId('profile-empty')).toHaveText('Chưa có người theo dõi.');
  await counts(page, me.username, '0', '0');

  // Never yourself: no button on the own profile and ideas, and the API refuses.
  await expect(page.getByTestId('profile-edit')).toBeVisible();
  await expect(follow).toHaveCount(0);
  expect(await errorCode(await author.send('PUT', `/users/${author.me.username}/follow`), 400)).toBe('CANNOT_FOLLOW_SELF');
  const ownPage = await newVisitor(browser);
  const signedIn = await signUp(ownPage, 'Cara Writer');
  await ownPage.goto('/minds');
  await expect(ownPage.getByTestId('page-minds')).toBeVisible();
  await ownPage.getByTestId('field-mind').fill('Bài của tôi');
  await ownPage.getByTestId('chip-mind-coin-button').click();
  await ownPage.getByTestId('chip-mind-coin-option-BTCUSDT').click();
  await ownPage.getByTestId('submit-mind').click();
  await expect(ownPage.getByTestId('mind-list')).toContainText('Bài của tôi');
  await ownPage.goto(`/u/${signedIn.username}`);
  await expect(ownPage.getByTestId('profile-edit')).toBeVisible();
  await expect(ownPage.getByTestId('follow-button')).toHaveCount(0);
  const cara = await ApiUser.login(signedIn);
  const ownIdea = await publishIdea(cara, { title: 'Ý tưởng của chính tôi' });
  await ownPage.goto(`/ideas/${ownIdea.id}`);
  await expect(ownPage.getByTestId('idea-title')).toHaveText('Ý tưởng của chính tôi');
  await expect(ownPage.getByTestId('like-button')).toBeVisible();
  await expect(ownPage.getByTestId('follow-button')).toHaveCount(0);

  // A guest is asked to log in and comes back.
  const guest = await newVisitor(browser);
  await guest.goto(`/ideas/${idea.id}`);
  await expect(guest.getByTestId('page-idea')).toBeVisible();
  await guest.getByTestId('like-button').click();
  await expect(guest).toHaveURL(/\/login$/);
  await Promise.all([author.close(), cara.close(), ownPage.context().close(), guest.context().close()]);
});
