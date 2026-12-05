import { describe, expect, it } from 'vitest';
import { parseAnswer, parseInline } from './answer';

describe('assistant answer parser', () => {
  it('splits paragraphs, bullet and numbered lists', () => {
    const blocks = parseAnswer('Tuần này BTC giảm.\nBa yếu tố:\n\n1. Một [1].\n2. Hai\n- a\n- b\n\nCuối.');
    expect(blocks.map((b) => b.type)).toEqual(['p', 'ol', 'ul', 'p']);
    expect(blocks[0]).toEqual({ type: 'p', lines: [[{ type: 'text', text: 'Tuần này BTC giảm.' }], [{ type: 'text', text: 'Ba yếu tố:' }]] });
    expect(blocks[1]).toEqual({ type: 'ol', start: 1, items: [[{ type: 'text', text: 'Một ' }, { type: 'cite', n: 1 }, { type: 'text', text: '.' }], [{ type: 'text', text: 'Hai' }]] });
    expect(blocks[2]).toEqual({ type: 'ul', items: [[{ type: 'text', text: 'a' }], [{ type: 'text', text: 'b' }]] });
  });

  it('marks bold numbers for the mono font', () => {
    expect(parseInline('Giá **61.234,5** USDT, **BTCUSDT**')).toEqual([
      { type: 'text', text: 'Giá ' },
      { type: 'bold', text: '61.234,5', numeric: true },
      { type: 'text', text: ' USDT, ' },
      { type: 'bold', text: 'BTCUSDT', numeric: false },
    ]);
  });

  it('keeps everything else as text: raw HTML, lone stars, links, headings', () => {
    const text = '<img src=x onerror=alert(1)> **unclosed [x] [1234] # h [a](http://x)';
    expect(parseInline(text)).toEqual([{ type: 'text', text }]);
    expect(parseAnswer('# Title')).toEqual([{ type: 'p', lines: [[{ type: 'text', text: '# Title' }]] }]);
  });

  it('a numbered list keeps its first number', () => {
    expect(parseAnswer('3. c\n4. d')).toEqual([{ type: 'ol', start: 3, items: [[{ type: 'text', text: 'c' }], [{ type: 'text', text: 'd' }]] }]);
  });
});
