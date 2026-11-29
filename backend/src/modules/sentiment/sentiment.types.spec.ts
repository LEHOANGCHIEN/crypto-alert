import { classify } from './sentiment.types';
import { parseFearGreed } from './providers/alternative-me/alternative-me.provider';
import { MockSentimentProvider } from './providers/mock/mock-sentiment.provider';
import { MockSourceControl } from '../sources/mock-source-control';

describe('Fear & Greed classes (SPEC §4)', () => {
  it.each([
    [0, 'EXTREME_FEAR'],
    [24, 'EXTREME_FEAR'],
    [25, 'FEAR'],
    [46, 'FEAR'],
    [47, 'NEUTRAL'],
    [54, 'NEUTRAL'],
    [55, 'GREED'],
    [75, 'GREED'],
    [76, 'EXTREME_GREED'],
    [100, 'EXTREME_GREED'],
  ])('%i → %s', (value, expected) => expect(classify(value)).toBe(expected));
});

describe('alternative.me parser', () => {
  it('maps newest-first strings to ascending entries by UTC day', () => {
    const body = { data: [{ value: '18', timestamp: '1764374400' }, { value: '22', timestamp: '1764288000' }] };
    expect(parseFearGreed(body)).toEqual([
      { day: '2025-11-28', value: 22 },
      { day: '2025-11-29', value: 18 },
    ]);
  });
  it('drops invalid items and rejects a body without data', () => {
    expect(parseFearGreed({ data: [{ value: 'x', timestamp: '1' }, { value: '101', timestamp: '1764374400' }, { value: '5', timestamp: '1764374400' }] })).toEqual([{ day: '2025-11-29', value: 5 }]);
    expect(() => parseFearGreed({})).toThrow('INVALID_RESPONSE');
    expect(() => parseFearGreed(null)).toThrow('INVALID_RESPONSE');
  });
});

describe('mock sentiment provider', () => {
  it('60 ascending days ending today, deterministic values; throws HTTP_503 while failing', async () => {
    const control = new MockSourceControl();
    const p = new MockSentimentProvider(control);
    const rows = await p.getFearGreed(60);
    expect(rows).toHaveLength(60);
    expect(rows[59]).toEqual({ day: new Date().toISOString().slice(0, 10), value: 18 });
    expect(rows[58].value).toBe(22);
    expect(rows[52].value).toBe(31);
    expect([...rows].sort((a, b) => a.day.localeCompare(b.day))).toEqual(rows);
    expect(await p.getFearGreed(5)).toHaveLength(5);
    control.setFailing('sentiment', true);
    await expect(p.getFearGreed(60)).rejects.toThrow('HTTP_503');
  });
});
