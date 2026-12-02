import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../shared/i18n';
import i18n from 'i18next';
import { ResetPasswordPage } from './ResetPasswordPage';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../shared/api/http', async (orig) => ({ ...(await orig<typeof import('../../shared/api/http')>()), request }));

const TOKEN = 'T'.repeat(43);
const open = (hash: string) => {
  window.history.replaceState(null, '', `/reset-password${hash}`);
  return render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
};

beforeEach(async () => {
  request.mockReset();
  await i18n.changeLanguage('vi');
});

describe('ResetPasswordPage', () => {
  it('removes the token from the address bar at once and shows the form', async () => {
    open(`#token=${TOKEN}`);
    expect(await screen.findByTestId('reset-form')).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(window.location.href).not.toContain(TOKEN);
  });

  it('sends the token only in the JSON body', async () => {
    request.mockResolvedValue(null);
    open(`#token=${TOKEN}`);
    fireEvent.change(await screen.findByTestId('field-newPassword'), { target: { value: 'NewPassw0rd9' } });
    fireEvent.change(screen.getByTestId('field-confirmPassword'), { target: { value: 'NewPassw0rd9' } });
    fireEvent.click(screen.getByTestId('reset-submit'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('POST', '/auth/reset-password', { token: TOKEN, newPassword: 'NewPassw0rd9' }, { auth: false }));
    expect(String(request.mock.calls[0][1])).not.toContain(TOKEN);
  });

  it.each(['', '#token=short', `#token=${'+'.repeat(43)}`])('a missing or malformed token (%s) shows the invalid state without a request', async (hash) => {
    open(hash);
    expect(await screen.findByTestId('reset-invalid')).toHaveTextContent('Liên kết không hợp lệ hoặc đã hết hạn');
    expect(screen.getByTestId('reset-resend-link')).toHaveAttribute('href', '/forgot-password');
    expect(request).not.toHaveBeenCalled();
  });
});
