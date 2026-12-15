import { isNumberInText, numbersIn, numberTokens, sameNumber } from './number-parse';

const sorted = (v: number[]) => [...v].sort((a, b) => a - b);

describe('number-parse (plan §10, PRICE_NOT_IN_MESSAGE)', () => {
  it.each([
    ['55000', [55000]],
    ['55.000', [55, 55000]],
    ['55,000', [55, 55000]],
    ['59.933,34', [59933.34]],
    ['59,933.34', [59933.34]],
    ['55k', [55000]],
    ['55 nghìn', [55000]],
    ['55 ngàn', [55000]],
    ['55,5k', [55500]],
    ['1,5 tr', [1500000]],
    ['1.2m', [1200000]],
    ['0,00001234', [0.00001234]],
    ['55 trước', [55]],
    ['55 mét', [55]],
    ['55 trên', [55]],
    ['60 triệu', [60000000]],
    ['55k.', [55000]],
    ['2 million', [2000000]],
    ['3 Triệu', [3000000]],
  ])('%s → %j', (text, expected) => {
    expect(sorted(numbersIn(text))).toEqual(sorted(expected));
  });

  it('skips numbers glued to letters (tickers) and keeps the rest of the sentence', () => {
    expect(numbersIn('1INCH')).toEqual([]);
    expect(numbersIn('Báo tôi khi BTC xuống dưới 55000')).toEqual([55000]);
    expect(numbersIn('ETH2 và 3 coin')).toEqual([3]);
  });

  it('"1.2m": "1.2" has no valid thousands grouping, so only 1.2 × 1e6', () => {
    expect(numberTokens('1.2m')).toEqual([{ raw: '1.2m', values: [1200000] }]);
  });

  it('orders readings by locale (the first is the locale reading)', () => {
    expect(numberTokens('55.000', 'vi')[0].values).toEqual([55000, 55]);
    expect(numberTokens('55.000', 'en')[0].values).toEqual([55, 55000]);
  });

  it('a price only in another text is not in the message; equality is relative 1e-8', () => {
    expect(isNumberInText(55000, 'Báo tôi khi BTC xuống dưới 55k')).toBe(true);
    expect(isNumberInText(12345.67, 'Báo tôi khi BTC xuống dưới giá trong tin')).toBe(false);
    expect(sameNumber(0.00001234, 0.000012340000000001)).toBe(true);
    expect(sameNumber(55000, 55001)).toBe(false);
  });
});
