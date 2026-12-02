import type { EmailTokenPurpose } from './email-provider.interface';

export type EmailLocale = 'vi' | 'en';

export const PROJECT_TITLE: Record<EmailLocale, string> = {
  vi: 'Xây dựng ứng dụng web theo dõi thị trường tiền mã hóa với biểu đồ kỹ thuật thời gian thực và cảnh báo giá',
  en: 'Building a Web Application for Cryptocurrency Market Tracking with Real-Time Technical Charts and Price Alerts',
};

type Copy = { subject: string; greeting: (name: string) => string; intro: string; button: string; expires: string; ignore: string | null; linkHint: string };

const COPY: Record<EmailLocale, Record<EmailTokenPurpose, Copy>> = {
  vi: {
    RESET_PASSWORD: {
      subject: 'Đặt lại mật khẩu Crypto Alert',
      greeting: (n) => `Xin chào ${n},`,
      intro: 'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Crypto Alert của bạn. Bấm vào liên kết dưới đây để chọn mật khẩu mới.',
      button: 'Đặt lại mật khẩu',
      expires: 'Liên kết hết hạn sau 30 phút và chỉ dùng được một lần.',
      ignore: 'Nếu bạn không yêu cầu, hãy bỏ qua email này — mật khẩu của bạn không thay đổi.',
      linkHint: 'Nếu nút không bấm được, hãy sao chép liên kết này vào trình duyệt:',
    },
    VERIFY_EMAIL: {
      subject: 'Xác minh email Crypto Alert',
      greeting: (n) => `Xin chào ${n},`,
      intro: 'Cảm ơn bạn đã đăng ký Crypto Alert. Bấm vào liên kết dưới đây để xác minh địa chỉ email của bạn.',
      button: 'Xác minh email',
      expires: 'Liên kết hết hạn sau 24 giờ và chỉ dùng được một lần.',
      ignore: null,
      linkHint: 'Nếu nút không bấm được, hãy sao chép liên kết này vào trình duyệt:',
    },
  },
  en: {
    RESET_PASSWORD: {
      subject: 'Reset your Crypto Alert password',
      greeting: (n) => `Hello ${n},`,
      intro: 'We received a request to reset the password of your Crypto Alert account. Use the link below to choose a new password.',
      button: 'Reset password',
      expires: 'The link expires in 30 minutes and works once.',
      ignore: 'If you did not ask, ignore this email — your password is unchanged.',
      linkHint: 'If the button does not work, copy this link into your browser:',
    },
    VERIFY_EMAIL: {
      subject: 'Verify your Crypto Alert email',
      greeting: (n) => `Hello ${n},`,
      intro: 'Thanks for signing up for Crypto Alert. Use the link below to verify your email address.',
      button: 'Verify email',
      expires: 'The link expires in 24 hours and works once.',
      ignore: null,
      linkHint: 'If the button does not work, copy this link into your browser:',
    },
  },
};

export function escapeHtml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export type RenderInput = { purpose: EmailTokenPurpose; locale: EmailLocale; displayName: string; link: string; appUrl: string };

/**
 * Plain HTML (no images, external CSS or tracking pixels) plus a text version with the same content. The link is the
 * only place the token appears; `displayName` is HTML-escaped.
 */
export function renderEmail(i: RenderInput): { subject: string; html: string; text: string } {
  const c = COPY[i.locale][i.purpose];
  const title = PROJECT_TITLE[i.locale];
  const name = escapeHtml(i.displayName);
  const link = escapeHtml(i.link);
  const html = [
    '<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;line-height:1.5;color:#111">',
    `<p>${c.greeting(name)}</p>`,
    `<p>${c.intro}</p>`,
    `<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#2962ff;color:#fff;text-decoration:none;border-radius:4px">${c.button}</a></p>`,
    `<p>${c.linkHint}<br>${link}</p>`,
    `<p>${c.expires}</p>`,
    c.ignore ? `<p>${c.ignore}</p>` : '',
    `<hr><p style="font-size:12px;color:#555">${escapeHtml(title)}<br>${escapeHtml(i.appUrl)}</p>`,
    '</body></html>',
  ].join('');
  const text = [c.greeting(i.displayName), '', c.intro, '', i.link, '', c.expires, ...(c.ignore ? [c.ignore] : []), '', '--', title, i.appUrl].join('\n');
  return { subject: c.subject, html, text };
}
