import { expect, test } from '@playwright/test';
import { ApiUser, commentOf, errorCode, idOf, newVisitor, pickMenu, publishIdea, signUp } from '../../helpers/community';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-COMM-05 comments with one reply level', async ({ page, browser }) => {
  const author = await ApiUser.create('Idea Author');
  const idea = await publishIdea(author, { title: 'Bình luận ở ý tưởng này' });
  const url = `/ideas/${idea.id}`;
  await signUp(page, 'Binh Nguyen');
  const second = await newVisitor(browser);
  await signUp(second, 'Chi Tran');

  // Binh comments.
  await page.goto(url);
  await expect(page.getByTestId('comments-empty')).toBeVisible();
  const composer = `comment-idea-${idea.id}`;
  await page.getByTestId(`submit-${composer}`).click();
  await expect(page.getByTestId(`error-${composer}`)).toHaveText('Trường này là bắt buộc.');
  await page.getByTestId(`field-${composer}`).fill('Bình luận đầu tiên');
  await page.getByTestId(`submit-${composer}`).click();
  const first = commentOf(page, 'Bình luận đầu tiên');
  await expect(first).toBeVisible();
  await expect(page.getByTestId(`field-${composer}`)).toHaveValue('');
  await expect(page.getByTestId('comments-title')).toHaveText('Bình luận (1)');
  const firstId = await idOf(first);

  // Chi replies; Binh answers the reply, which attaches to the top-level comment.
  await second.goto(url);
  await expect(second.getByTestId('page-idea')).toBeVisible();
  await second.getByTestId(`reply-to-${firstId}`).click();
  await second.getByTestId(`field-reply-${firstId}`).fill('Trả lời của Chi');
  await second.getByTestId(`submit-reply-${firstId}`).click();
  const replyId = await idOf(commentOf(second, 'Trả lời của Chi'));
  await page.reload();
  await expect(page.getByTestId('page-idea')).toBeVisible();
  await page.getByTestId(`reply-to-${replyId}`).click();
  await page.getByTestId(`field-reply-${replyId}`).fill('Trả lời lại Chi');
  await page.getByTestId(`submit-reply-${replyId}`).click();
  await expect(commentOf(page, 'Trả lời lại Chi')).toBeVisible();
  const threads = await author.ok<{ items: { id: number; replies: { id: number; parentId: number; body: string }[] }[] }>('GET', `${url}/comments`);
  expect(threads.items.map((c) => [c.id, c.replies.map((r) => [r.parentId, r.body])])).toEqual([[firstId, [[firstId, 'Trả lời của Chi'], [firstId, 'Trả lời lại Chi']]]]); // prettier-ignore
  const secondReplyId = threads.items[0].replies[1].id;

  // The card counts them all.
  await page.goto('/ideas');
  await expect(page.getByTestId(`idea-card-${idea.id}`).getByTestId('idea-card-comments')).toHaveText('3');

  // Edit: only the own comment can be edited; the label appears. Other people's comments can be reported.
  await page.goto(url);
  await expect(page.getByTestId(`comment-${replyId}`)).toBeVisible();
  await page.getByTestId(`menu-comment-${replyId}`).click();
  await expect(page.locator(`[data-testid^="menu-comment-${replyId}-item-"]`)).toHaveText(['Báo cáo']);
  await page.keyboard.press('Escape');
  expect(await errorCode(await author.send('PATCH', `/comments/${firstId}`, { body: 'Không phải của tôi' }), 404)).toBe('COMMENT_NOT_FOUND');
  expect(await errorCode(await author.send('DELETE', `/comments/${firstId}`), 404)).toBe('COMMENT_NOT_FOUND');
  await pickMenu(page, `comment-${firstId}`, 'edit');
  await page.getByTestId(`field-edit-comment-${firstId}`).fill('Bình luận đã sửa');
  await page.getByTestId(`submit-edit-comment-${firstId}`).click();
  await expect(page.getByTestId(`comment-${firstId}`).getByTestId('comment-body')).toHaveText('Bình luận đã sửa');
  await expect(page.getByTestId(`comment-${firstId}`).getByTestId('edited-label')).toHaveText('(đã chỉnh sửa)');

  // Deleted with replies: the place stays. Without replies: it is gone.
  await pickMenu(page, `comment-${firstId}`, 'delete');
  await expect(page.getByTestId('confirm-dialog')).toContainText('Xoá bình luận này?');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await pickMenu(page, `comment-${firstId}`, 'delete');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId(`comment-${firstId}`)).toHaveText('Bình luận đã bị xoá');
  await expect(page.getByTestId('comments-title')).toHaveText('Bình luận (2)');
  await pickMenu(page, `comment-${secondReplyId}`, 'delete');
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId(`comment-${secondReplyId}`)).toHaveCount(0);
  await expect(page.getByTestId(`comment-${replyId}`)).toBeVisible();
  await page.goto('/ideas');
  await expect(page.getByTestId(`idea-card-${idea.id}`).getByTestId('idea-card-comments')).toHaveText('1');

  // Guests read, and log in to write.
  const guest = await newVisitor(browser);
  await guest.goto(url);
  await expect(commentOf(guest, 'Trả lời của Chi')).toBeVisible();
  await expect(guest.getByTestId(`composer-${composer}`)).toHaveCount(0);
  await expect(guest.getByTestId(`reply-to-${replyId}`)).toHaveCount(0);
  await expect(guest.getByTestId('comments-login')).toHaveText('Đăng nhập để bình luận');
  await guest.getByTestId('comments-login').click();
  await expect(guest).toHaveURL(/\/login$/);

  await Promise.all([author.close(), second.context().close(), guest.context().close()]);
});
