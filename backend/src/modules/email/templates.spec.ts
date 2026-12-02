import { PROJECT_TITLE, renderEmail } from './templates';

const link = 'http://app.test/reset-password#token=' + 'B'.repeat(43);
const input = { displayName: 'Anh <b>"X"</b> & Co', link, appUrl: 'http://app.test' };

describe('renderEmail', () => {
  it.each([
    ['RESET_PASSWORD', 'vi', 'Đặt lại mật khẩu Crypto Alert'],
    ['RESET_PASSWORD', 'en', 'Reset your Crypto Alert password'],
    ['VERIFY_EMAIL', 'vi', 'Xác minh email Crypto Alert'],
    ['VERIFY_EMAIL', 'en', 'Verify your Crypto Alert email'],
  ] as const)('%s / %s subject', (purpose, locale, subject) => {
    expect(renderEmail({ ...input, purpose, locale }).subject).toBe(subject);
  });

  it('has the link, expiry and footer in both parts; the ignore sentence only for a reset', () => {
    const reset = renderEmail({ ...input, purpose: 'RESET_PASSWORD', locale: 'en' });
    expect(reset.text).toContain(link);
    expect(reset.html).toContain(`href="${link}"`);
    expect(reset.text).toContain('30 minutes');
    expect(reset.text).toContain('your password is unchanged');
    expect(reset.text).toContain(PROJECT_TITLE.en);
    expect(reset.text).toContain('http://app.test');
    expect(reset.html).toContain('http://app.test');
    const verify = renderEmail({ ...input, purpose: 'VERIFY_EMAIL', locale: 'vi' });
    expect(verify.text).toContain('24 giờ');
    expect(verify.text).not.toContain('bỏ qua');
    expect(verify.text).toContain(PROJECT_TITLE.vi);
  });

  it('escapes the display name in HTML, keeps it raw in text, and has no images, scripts or tracking', () => {
    const { html, text } = renderEmail({ ...input, purpose: 'VERIFY_EMAIL', locale: 'en' });
    expect(html).not.toContain('<b>"X"</b>');
    expect(html).toContain('Anh &lt;b&gt;&quot;X&quot;&lt;/b&gt; &amp; Co');
    expect(text).toContain('Anh <b>"X"</b> & Co');
    expect(html).not.toMatch(/<img|<script|<link|<style|src=/i);
  });
});
