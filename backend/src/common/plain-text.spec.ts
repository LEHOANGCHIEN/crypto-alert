import { cutAtWord, decodeEntities, htmlToText, stripAngleBrackets } from './plain-text';

describe('plain text', () => {
  it('htmlToText removes tags and script bodies and decodes entities exactly once', () => {
    expect(htmlToText('<p>One <b>two</b></p><script>alert(1)</script><img src=x onerror="alert(1)">three')).toBe('One two\n\nthree');
    expect(htmlToText('Fees &amp; rewards &#8217;26 &#x2014; &euro;5&nbsp;each &rsquo;')).toBe('Fees & rewards ’26 — €5 each ’');
    expect(htmlToText('&amp;lt;b&amp;gt; stays &lt;script&gt;')).toBe('&lt;b&gt; stays <script>'); // text, not a tag: React escapes it
    expect(htmlToText('<!-- comment -->BTC <$60K, ETH >$2K')).toBe('BTC <$60K, ETH >$2K');
  });
  it('decodeEntities never produces characters Postgres or JSON cannot hold', () => {
    expect(decodeEntities('a&#0;b&#xD800;c&#x110000;d&unknown;&AT&T;')).toBe('a b c d&unknown;&AT&T;');
    expect(htmlToText('a\u0000b')).toBe('ab');
  });
  it('cutAtWord keeps short texts and ends long ones with … within the limit', () => {
    expect(cutAtWord('short', 5)).toBe('short');
    expect(cutAtWord('one two three four', 14)).toBe('one two three…');
    expect(cutAtWord('one two three four', 12)).toBe('one two…');
    expect(cutAtWord('x'.repeat(50), 10)).toBe(`${'x'.repeat(9)}…`);
    expect(cutAtWord(`${'x'.repeat(8)}😀😀`, 10)).toBe(`${'x'.repeat(8)}…`); // never half an emoji
    for (let max = 5; max < 40; max++) expect(cutAtWord('The quick brown fox jumps over the lazy dog today', max).length).toBeLessThanOrEqual(max);
  });
  it('stripAngleBrackets', () => expect(stripAngleBrackets(' <b>Bold</b> 5 > 3 ')).toBe('bBold/b 5  3'));
});
