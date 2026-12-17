import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../shared/i18n';
import { RouteError } from './RouteError';

function Broken(): never {
  throw new Error('boom');
}

describe('RouteError', () => {
  it('replaces a page that throws with a translated message and a reload button', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const router = createMemoryRouter([{ errorElement: <RouteError />, children: [{ path: '/', element: <Broken /> }] }]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByTestId('route-error')).toHaveTextContent('Trang này bị lỗi');
    expect(screen.getByTestId('route-error-reload')).toHaveTextContent('Tải lại trang');
    quiet.mockRestore();
    warn.mockRestore();
  });
});
