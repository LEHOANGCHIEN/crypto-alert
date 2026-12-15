import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mockScreenerNl } from '../ai/mock-llm.provider';
import { toScreenerQuery } from './screener-parse.service';
import { SCREENER_NL_SCHEMA, SCREENER_NL_SYSTEM, screenerNlAnswer, screenerNlRequest } from './screener-nl.prompt';
import { FILTER_VALUES, RATING_VALUES, SORT_IDS } from './screener-query';

describe('screener-nl prompt', () => {
  it('is the one documented in docs/AI.md §5e', () => {
    expect(readFileSync(join(__dirname, '../../../../docs/AI.md'), 'utf8')).toContain(`\n${SCREENER_NL_SYSTEM}\n`);
  });

  it('names exactly our vocabulary: every filter value, rating and sort id', () => {
    for (const [key, values] of Object.entries(FILTER_VALUES)) {
      const line = SCREENER_NL_SYSTEM.split('\n').find((l) => new RegExp(`^- ${key}[ ,:]`).test(l) || l.includes(`and ${key},`));
      expect(line).toBeDefined();
      for (const v of values) expect(line).toContain(`${v} (`);
      expect(line!.match(/[\w-]+ \(/g)).toHaveLength(values.length);
    }
    for (const r of RATING_VALUES) expect(SCREENER_NL_SYSTEM).toContain(r);
    const sorts = /sort is one of (.*?); dir/.exec(SCREENER_NL_SYSTEM)![1].split(', ').map((s) => s.split(' ')[0]);
    expect([...sorts].sort()).toEqual([...SORT_IDS].sort());
    expect(sorts).toHaveLength(SORT_IDS.length);
  });

  it('sends only the text, with an all-optional schema of our enums', () => {
    const req = screenerNlRequest('vốn hoá trên 10 tỷ');
    expect(req).toMatchObject({ task: 'screener-nl', input: '{"text":"vốn hoá trên 10 tỷ"}', maxOutputTokens: 512 });
    expect(SCREENER_NL_SCHEMA).toMatchObject({ type: 'object', required: [] });
    expect((SCREENER_NL_SCHEMA as { properties: Record<string, unknown> }).properties.cat).toBeUndefined();
  });
});

describe('answer check', () => {
  it('drops unknown keys (also cat), orders ratings, defaults the sort and cleans unmatched', () => {
    const parsed = screenerNlAnswer.parse({ rsi: 'lt30', cap: 'gt10b', cat: 'defi', evil: 1, rating: ['BUY', 'STRONG_BUY', 'BUY'], unmatched: [' <b>đội ngũ</b>   mạnh ', '', 'x'.repeat(100), 'a', 'b', 'c', 'd'] });
    expect(toScreenerQuery(parsed)).toEqual({
      filters: { cap: 'gt10b', rsi: 'lt30', rating: ['BUY', 'STRONG_BUY'] },
      sort: 'marketCap',
      dir: 'desc',
      unmatched: ['bđội ngũ/b mạnh', 'x'.repeat(80), 'a', 'b', 'c'],
    });
    expect(toScreenerQuery(screenerNlAnswer.parse({ sort: 'change24h' }))).toEqual({ filters: {}, sort: 'change24h', dir: 'desc', unmatched: [] });
  });

  it('refuses a value outside the enums', () => {
    expect(screenerNlAnswer.safeParse({ cap: 'gt5b' }).success).toBe(false);
    expect(screenerNlAnswer.safeParse({ sort: 'hype' }).success).toBe(false);
  });

  it('the mock keyword table maps the documented phrases', () => {
    expect(mockScreenerNl('vốn hoá trên 10 tỷ, rsi dưới 30')).toEqual({ cap: 'gt10b', rsi: 'lt30', unmatched: [] });
    expect(mockScreenerNl('tăng 24h trên 5, có đội ngũ mạnh')).toEqual({ ch24: 'gt5', unmatched: ['có đội ngũ mạnh'] });
  });
});
