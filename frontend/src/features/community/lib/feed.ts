export type Sort = 'latest' | 'popular' | 'following';
/** A list of ideas or minds. The order of the keys is the order in the request and in the query key. */
export type FeedQuery = { sort?: Sort; symbol?: string; author?: string; mine?: true };

/** State of `/ideas` and `/minds` in the URL (`?sort=popular&coin=BTCUSDT`). Guests have no "following" tab. */
export function parseFeed(params: URLSearchParams, sorts: readonly Sort[]): { sort: Sort; coin?: string } {
  const sort = sorts.find((s) => s === params.get('sort')) ?? 'latest';
  const coin = params.get('coin')?.toUpperCase() ?? '';
  return { sort, ...(/^[A-Z0-9]{2,20}$/.test(coin) ? { coin } : {}) };
}

export function feedParams({ sort, coin }: { sort: Sort; coin?: string }): URLSearchParams {
  const params = new URLSearchParams();
  if (sort !== 'latest') params.set('sort', sort);
  if (coin) params.set('coin', coin);
  return params;
}

/** Query string of the request (without the cursor). */
export function requestParams(q: FeedQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ['sort', 'symbol', 'author', 'mine'] as const) if (q[key] !== undefined) params.set(key, String(q[key]));
  return params;
}

/** Items of all loaded pages; one that moved between two requests is shown once (AC-COMM-04). */
export const uniqueItems = <T extends { id: number }>(pages: { items: T[] }[] | undefined): T[] => [...new Map((pages ?? []).flatMap((p) => p.items).map((i) => [i.id, i])).values()];
