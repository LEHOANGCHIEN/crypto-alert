import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import '../../shared/i18n';
import i18n from 'i18next';
import type { AlertDraftAction, AssistantStatus, ScreenAction, ScreenRow } from '../../shared/api/types';
import { AlertDraftCard } from './AlertDraftCard';
import { AssistantChat } from './AssistantChat';
import { useDock } from './dock.store';
import { ASSISTANT_KEYS } from './queries';
import { ScreenCard } from './ScreenCard';

/** The owner's design-gate fixes of 2026-12-05 (a–d and the kept draft). */
let client: QueryClient;
const wrap = (node: ReactNode) => (
  <QueryClientProvider client={client}>
    <MemoryRouter>{node}</MemoryRouter>
  </QueryClientProvider>
);
const row = (symbol: string): ScreenRow => ({ symbol, name: symbol, lastPrice: 1, change24hPct: 1, marketCapUsd: 2e10, quoteVolume: 1e8, rsi14: 50 });
const screenAction = (rows: number, total: number): ScreenAction => ({
  type: 'screen',
  filters: { cap: 'gt10b' },
  sort: 'marketCap',
  dir: 'desc',
  total,
  rows: Array.from({ length: rows }, (_, i) => row(`C${i}USDT`)),
});
const chat = (status: AssistantStatus) => {
  client.setQueryData(ASSISTANT_KEYS.status, status);
  return render(wrap(<AssistantChat conversationId={7} messages={[]} symbol={null} onConversation={() => {}} />));
};

beforeEach(async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useDock.setState({ drafts: {} });
  await i18n.changeLanguage('vi');
});

describe('ScreenCard (fixes a, b)', () => {
  it('says how many rows are shown when fewer than the matches', () => {
    render(wrap(<ScreenCard action={screenAction(5, 7)} dataAt={null} />));
    expect(screen.getByTestId('assistant-screen-title').textContent).toBe('7 coin khớp bộ lọc · hiển thị 5');
  });

  it('keeps the plain title when every match is shown, also in English', async () => {
    await i18n.changeLanguage('en');
    render(wrap(<ScreenCard action={screenAction(7, 7)} dataAt={null} />));
    expect(screen.getByTestId('assistant-screen-title').textContent).toBe('7 coins match the filter');
  });

  it('English "showing" title', async () => {
    await i18n.changeLanguage('en');
    render(wrap(<ScreenCard action={screenAction(5, 7)} dataAt={null} />));
    expect(screen.getByTestId('assistant-screen-title').textContent).toBe('7 coins match · showing 5');
  });

  it('the market-cap column is hidden below 480 px of viewport (header and every cell)', () => {
    const { container } = render(wrap(<ScreenCard action={screenAction(3, 3)} dataAt={null} />));
    const capCells = [...container.querySelectorAll('th, td')].filter((c) => c.className.includes('min-[480px]:table-cell'));
    expect(capCells).toHaveLength(4); // 1 header + 3 rows
    for (const c of capCells) expect(c.className.split(' ')).toContain('hidden');
    expect(screen.getByTestId('assistant-screen-cap').className).toContain('hidden');
  });

  it('the RSI column (1 decimal, "—" when null) is always visible', () => {
    const rows = [row('AAAUSDT'), { ...row('BBBUSDT'), rsi14: 28.46 }, { ...row('CCCUSDT'), rsi14: null }];
    render(wrap(<ScreenCard action={{ ...screenAction(3, 3), rows }} dataAt={null} />));
    const header = screen.getByTestId('assistant-screen-rsi');
    expect(header.textContent).toBe('RSI');
    expect(header.className).not.toContain('hidden');
    const cells = screen.getAllByTestId('assistant-screen-rsi-cell');
    expect(cells.map((c) => c.textContent)).toEqual(['50,0', '28,5', '—']);
    for (const c of cells) expect(c.className).not.toContain('hidden');
  });
});

describe('AlertDraftCard (fix d)', () => {
  const action: AlertDraftAction = { type: 'alert', symbol: 'BTCUSDT', condition: 'BELOW', targetPrice: 55000, priceAtDraft: 59933.34, status: 'pending', alertId: null };
  it('labels the price as the price when drafted, not a live price', async () => {
    render(wrap(<AlertDraftCard messageId={1} conversationId={1} action={action} />));
    expect(screen.getByText('Giá lúc soạn: 59.933,34')).toBeTruthy();
    expect(screen.queryByText(/Giá hiện tại/)).toBeNull();
    await act(() => i18n.changeLanguage('en'));
    expect(await screen.findByText('Price when drafted: 59,933.34')).toBeTruthy();
  });
});

describe('AssistantChat composer (fix c and the kept draft)', () => {
  it('assistant off: the send button is disabled, even with text in the box', () => {
    useDock.getState().setDraft(7, 'Giá BTC?');
    chat({ enabled: false, remainingToday: 30 });
    const send = screen.getByTestId('assistant-send') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(send.className).toContain('disabled:bg-surface-3');
    expect((screen.getByTestId('assistant-input') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('0 messages left today: the send button is disabled, even with text in the box', () => {
    useDock.getState().setDraft(7, 'Giá BTC?');
    chat({ enabled: true, remainingToday: 0 });
    expect((screen.getByTestId('assistant-send') as HTMLButtonElement).disabled).toBe(true);
  });

  it('with turns left and text, the send button is enabled', () => {
    useDock.getState().setDraft(7, 'Giá BTC?');
    chat({ enabled: true, remainingToday: 3 });
    expect((screen.getByTestId('assistant-send') as HTMLButtonElement).disabled).toBe(false);
  });

  it('closing and reopening keeps the unsent text of each conversation', () => {
    const first = chat({ enabled: true, remainingToday: 3 });
    fireEvent.change(screen.getByTestId('assistant-input'), { target: { value: 'chưa gửi' } });
    first.unmount(); // the dock closes
    const again = render(wrap(<AssistantChat conversationId={7} messages={[]} symbol={null} onConversation={() => {}} />));
    expect((screen.getByTestId('assistant-input') as HTMLTextAreaElement).value).toBe('chưa gửi');
    again.unmount();
    render(wrap(<AssistantChat conversationId={null} messages={[]} symbol={null} onConversation={() => {}} />));
    expect((screen.getByTestId('assistant-input') as HTMLTextAreaElement).value).toBe(''); // another conversation, its own draft
  });
});
