import { describe, expect, it } from 'vitest';
import { feedParams, parseFeed, requestParams, uniqueItems } from './feed';

const ALL = ['latest', 'popular', 'following'] as const;

describe('feed state in the URL', () => {
  it('reads what is valid and ignores the rest', () => {
    expect(parseFeed(new URLSearchParams(''), ALL)).toEqual({ sort: 'latest' });
    expect(parseFeed(new URLSearchParams('sort=popular&coin=btcusdt'), ALL)).toEqual({ sort: 'popular', coin: 'BTCUSDT' });
    expect(parseFeed(new URLSearchParams('sort=best&coin=<b>'), ALL)).toEqual({ sort: 'latest' });
    expect(parseFeed(new URLSearchParams('sort=following'), ['latest', 'popular'])).toEqual({ sort: 'latest' }); // a guest
  });

  it('writes it back, without the defaults', () => {
    expect(feedParams({ sort: 'latest' }).toString()).toBe('');
    expect(feedParams({ sort: 'popular', coin: 'ETHUSDT' }).toString()).toBe('sort=popular&coin=ETHUSDT');
    expect(requestParams({ symbol: 'BTCUSDT', mine: true }).toString()).toBe('symbol=BTCUSDT&mine=true');
  });

  it('shows an item of two pages once', () => {
    expect(uniqueItems([{ items: [{ id: 3 }, { id: 2 }] }, { items: [{ id: 2 }, { id: 1 }] }]).map((i) => i.id)).toEqual([3, 2, 1]);
    expect(uniqueItems(undefined)).toEqual([]);
  });
});
