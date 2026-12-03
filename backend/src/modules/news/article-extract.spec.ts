import { dropElements, extractArticle } from './article-extract';

const paragraph = 'The validators of the network voted for the change, and the developers published the schedule, which starts in spring. ';
const body = Array.from({ length: 8 }, (_, i) => `<p>Paragraph ${i}: ${paragraph.repeat(2)}</p>`).join('');
const page = (article: string, head = '') =>
  `<!doctype html><html><head><title>T</title>${head}</head><body><nav><a href="/a">Markets</a><a href="/b">Prices</a></nav><main><article><h1>T</h1>${article}</article></main><footer>All rights reserved by the footer</footer></body></html>`;

describe('extractArticle', () => {
  it('the article without navigation and footer; scripts never run', () => {
    const html = extractArticle(page(`${body}<script>document.body.innerHTML = 'hacked'</script><img src="/pic.jpg">`), 'https://x.test/one')!;
    expect(html).toContain('Paragraph 0:');
    expect(html).toContain('Paragraph 7:');
    expect(html).not.toMatch(/hacked|Markets|All rights reserved/);
  });
  it('a paywalled or empty page has none', () => {
    expect(extractArticle(page(body, '<script type="application/ld+json">{"isAccessibleForFree": false}</script>'), 'https://x.test/one')).toBeNull();
    expect(extractArticle(page(body, '<script type="application/ld+json">{"isAccessibleForFree":"True"}</script>'), 'https://x.test/one')).not.toBeNull();
    expect(extractArticle('', 'https://x.test/one')).toBeNull();
  });
});

describe('dropElements', () => {
  it('removes whole elements in any case; an unclosed one ends the page', () => {
    expect(dropElements('a<SCRIPT src=x>1</Script >b<style>2</style>c', ['script', 'style'])).toBe('abc');
    expect(dropElements('a<script>1</script>b<script>open', ['script'])).toBe('ab');
    expect(dropElements('nothing', ['script'])).toBe('nothing');
  });
  it('stays fast on a hostile page', () => {
    const start = Date.now();
    dropElements('<script'.repeat(280_000), ['script']);
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});
