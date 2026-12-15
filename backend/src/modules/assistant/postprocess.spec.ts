import { conversationTitle, cutAtWord, historyText, postProcess } from './postprocess';

describe('postProcess', () => {
  const ids = new Set([12, 34]);

  it('numbers valid citations by first appearance and reuses the number of a repeated id', () => {
    const r = postProcess('BTC rose. [[news:34]] ETH fell [[news:12]]. Again [[news:34]].', ids);
    expect(r.text).toBe('BTC rose. [1] ETH fell [2]. Again [1].');
    expect(r.citations).toEqual([
      { n: 1, newsId: 34 },
      { n: 2, newsId: 12 },
    ]);
  });

  it('drops ids that search_news did not return, other markers, and the spaces before them', () => {
    const r = postProcess('Fact [[news:999999]]. Other [[loop]] text [[news:abc]]!', ids);
    expect(r.text).toBe('Fact. Other text!');
    expect(r.citations).toEqual([]);
  });

  it('turns numbers in brackets written by the model into parentheses, so only our markers are [n]', () => {
    expect(postProcess('See [1] and [[news:12]]', ids).text).toBe('See (1) and [1]');
  });

  it('strips angle brackets: raw HTML stays text', () => {
    expect(postProcess('Hi <img src=x onerror=alert(1)> <b>x</b>', ids).text).toBe('Hi img src=x onerror=alert(1) bx/b');
  });

  it('trims lines and cuts to 6,000 characters at a word; a cut citation is dropped', () => {
    const long = `${'word '.repeat(1300)}end [[news:12]]`;
    const r = postProcess(long, ids);
    expect(Array.from(r.text).length).toBeLessThanOrEqual(6000);
    expect(r.text.endsWith('word')).toBe(true);
    expect(r.citations).toEqual([]);
    expect(postProcess('a  \n\n\n\nb  ', ids).text).toBe('a\n\nb');
  });

  it('returns an empty text for an answer of only markers or spaces', () => {
    expect(postProcess(' [[news:5]] \n ', ids).text).toBe('');
  });
});

describe('helpers', () => {
  it('cuts at a word without breaking a character', () => {
    expect(cutAtWord('một hai ba bốn', 9)).toBe('một hai');
    expect(cutAtWord('🚀🚀🚀', 2)).toBe('🚀🚀');
  });

  it('history text loses our [n] markers', () => {
    expect(historyText('Giá tăng [1]. Tin khác [2]')).toBe('Giá tăng. Tin khác');
  });

  it('title is the first message on one line, at most 80 characters, cut at a word', () => {
    expect(conversationTitle('  Giá BTC\nhôm nay?  ')).toBe('Giá BTC hôm nay?');
    const t = conversationTitle(`${'abcdefghi '.repeat(10)}`);
    expect(Array.from(t).length).toBeLessThanOrEqual(80);
    expect(t).toBe(`${'abcdefghi '.repeat(7)}abcdefghi…`);
  });
});
