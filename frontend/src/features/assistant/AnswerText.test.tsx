import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import '../../shared/i18n';
import i18n from 'i18next';
import type { NewsItem } from '../../shared/api/types';
import { AnswerText } from './AnswerText';

const news: NewsItem = {
  id: 42, source: 'coindesk', sourceName: 'CoinDesk', url: 'https://example.com/a', title: 'ETF outflows', titleVi: 'Dòng tiền rút khỏi ETF', summaryVi: null, summaryEn: null,
  sentiment: null, coins: [], publishedAt: '2026-12-05T00:00:00.000Z',
};
const show = (text: string, citations: { n: number; news: NewsItem | null }[] = [{ n: 1, news }]) =>
  render(
    <MemoryRouter>
      <AnswerText text={text} citations={citations} />
    </MemoryRouter>,
  );

beforeEach(async () => {
  await i18n.changeLanguage('vi');
});

describe('AnswerText (AC-ASST-03, AC-ASST-06)', () => {
  it('[n] of a returned article links to its page with the title; other numbers stay text', () => {
    const { container } = show('ETF rút vốn [1], còn [2] thì không. Giá **61.234,5**.', [{ n: 1, news }, { n: 2, news: null }]);
    const link = screen.getByTestId('assistant-cite');
    expect(link.getAttribute('href')).toBe('/news/42');
    expect(link.getAttribute('title')).toBe('Dòng tiền rút khỏi ETF');
    expect(link.textContent).toBe('[1]');
    expect(screen.getAllByTestId('assistant-cite')).toHaveLength(1);
    expect(container.textContent).toContain('[2] thì không');
    expect(container.querySelector('strong')?.className).toContain('font-mono');
  });

  it('raw HTML from the model is shown as text, no element is created', () => {
    const { container } = show('Xem <img src=x onerror=alert(1)> và <script>x</script>', []);
    expect(container.querySelector('img, script')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('renders lists', () => {
    const { container } = show('Ba yếu tố:\n1. Một\n2. Hai\n- a', []);
    expect(container.querySelectorAll('ol li')).toHaveLength(2);
    expect(container.querySelectorAll('ul li')).toHaveLength(1);
  });
});
