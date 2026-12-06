import i18n from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import en from '../../../shared/i18n/locales/en.json';
import vi from '../../../shared/i18n/locales/vi.json';
import { screenPath } from './screenPath';
import { toolErrorText, toolLabel } from './toolLabel';

const vit = i18n.createInstance();
beforeAll(async () => {
  await vit.init({ lng: 'vi', resources: { vi: { translation: vi }, en: { translation: en } }, interpolation: { escapeValue: false } });
});

describe('tool chips', () => {
  it('are built from the name and the validated arguments', () => {
    expect(toolLabel(vit.t, { name: 'get_market_snapshot', args: { symbols: ['BTCUSDT'] } })).toBe('Lấy dữ liệu thị trường BTCUSDT');
    expect(toolLabel(vit.t, { name: 'search_news', args: { query: 'x', days: 7 } })).toBe('Tìm tin liên quan');
    expect(toolLabel(vit.t, { name: 'decline', args: { reason: 'investment_advice' } })).toBe('Không đưa lời khuyên đầu tư');
    expect(toolLabel(vit.t, { name: 'evil_tool', args: {} })).toBe('Công cụ khác');
  });

  it('a call with invalid arguments ({}) shows the generic tool label', () => {
    expect(toolLabel(vit.t, { name: 'get_market_snapshot', args: {} })).toBe('Lấy dữ liệu thị trường');
  });

  it('a failed tool explains its code', () => {
    expect(toolErrorText(vit.t, 'PRICE_NOT_IN_MESSAGE')).toBe('Giá mục tiêu không có trong tin nhắn của bạn');
    expect(toolErrorText(vit.t, 'ALERT_LIMIT_REACHED')).toBe(vi.errors.ALERT_LIMIT_REACHED);
    expect(toolErrorText(vit.t, 'SOMETHING_NEW')).toBe('Không lấy được dữ liệu');
  });
});

describe('screen card link', () => {
  it('builds the same address as the screener chips', () => {
    expect(screenPath({ filters: { cap: 'gt10b', rsi: 'lt30' }, sort: 'marketCap', dir: 'desc' })).toBe('/screener?cap=gt10b&rsi=lt30&sort=marketCap&dir=desc');
    expect(screenPath({ filters: { rating: ['BUY', 'STRONG_BUY'] }, sort: 'change24h', dir: 'desc' })).toMatch(/^\/screener\?rating=BUY%2CSTRONG_BUY&sort=change24h/);
  });
});
