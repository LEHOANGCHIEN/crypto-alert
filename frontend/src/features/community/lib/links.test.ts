import { describe, expect, it } from 'vitest';
import { splitLinks } from './links';

const links = (text: string) => splitLinks(text).filter((p) => p.href).map((p) => p.href);

describe('splitLinks', () => {
  it('finds http(s) addresses and leaves the sentence around them alone', () => {
    expect(splitLinks('Xem https://example.com/a?b=1#c, rồi http://test.org.')).toEqual([
      { text: 'Xem ' }, { text: 'https://example.com/a?b=1#c', href: 'https://example.com/a?b=1#c' }, { text: ', rồi ' }, { text: 'http://test.org', href: 'http://test.org' }, { text: '.' },
    ]); // prettier-ignore
    expect(links('(https://en.wikipedia.org/wiki/Bitcoin_(currency))')).toEqual(['https://en.wikipedia.org/wiki/Bitcoin_(currency)']);
    expect(splitLinks('no link')).toEqual([{ text: 'no link' }]);
    expect(splitLinks('')).toEqual([]);
  });

  it('never links anything else', () => {
    for (const text of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)//https', 'data:text/html,<script>', 'ftp://example.com', 'www.example.com', 'https://', 'https://localhost/x', 'https://binance.com@evil.com/login', '<img src=x onerror=alert(1)>']) expect(links(text)).toEqual([]);
    expect(links('<a href="https://example.com/x">x</a>')).toEqual(['https://example.com/x']); // the quote and the tag stay text
  });

  it('loses no character', () => {
    for (const text of ['a https://x.com b', 'https://x.com', 'https://a@b.com!! https://ok.com...', '\n\nhttps://x.com\n']) expect(splitLinks(text).map((p) => p.text).join('')).toBe(text);
  });
});
