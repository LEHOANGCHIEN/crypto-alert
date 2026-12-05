import { ARTICLE_HTML_MAX, ARTICLE_MIN_CHARS, articleHtml, articleText, sanitizeArticle } from './article-html';

const context = { url: 'https://x.test/news/one?a=1', title: 'Bitcoin climbs: what now?', sourceName: 'Example News' };
const clean = (html: string) => sanitizeArticle(html, context);
const LINK = 'target="_blank" rel="noopener noreferrer nofollow"';
const IMG = 'loading="lazy" referrerpolicy="no-referrer"';

describe('sanitizeArticle', () => {
  it.each([
    ['script', '<p>A</p><script>window.hacked=1</script><SCRIPT src="https://evil.test/x.js"></SCRIPT>', '<p>A</p>'],
    ['script split by a script', '<p>A</p><scr<script></script>ipt>alert(1)</script>', '<p>A</p>ipt&gt;alert(1)'], // text, not an element
    ['event handlers', '<p onclick="x()" onmouseover=x()>A</p>', '<p>A</p>'],
    ['img onerror', '<p>A <img src="https://x.test/a.png" onerror="window.hacked=1" alt="Pic"></p>', `<p>A <img src="https://x.test/a.png" alt="Pic" ${IMG} /></p>`],
    ['javascript: link', '<p><a href="javascript:alert(1)">A</a> <a href=" JaVa\tScript:alert(1)">B</a> <a href="java&#115;cript:alert(1)">C</a></p>', '<p>A B C</p>'],
    ['data: link and image', '<p><a href="data:text/html,x">A</a><img src="data:image/svg+xml,x"></p>', '<p>A</p>'],
    ['iframe', '<p>A</p><iframe src="https://evil.test">text</iframe><iframe srcdoc="<script>1</script>"></iframe>', '<p>A</p>'],
    ['style', '<style>p{color:red}</style><p style="position:fixed" class="x" id="y">A</p>', '<p>A</p>'],
    ['form', '<p>A</p><form action="https://evil.test"><input name="password"><button>Go</button> sign in</form>', '<p>A</p>'],
    ['svg and math', '<p>A</p><svg onload="x()"><script>1</script><a xlink:href="javascript:1"><text>T</text></a></svg><math><mtext>M</mtext></math>', '<p>A</p>'],
    ['comments, meta, object', '<!-- <script>1</script> --><meta http-equiv="refresh" content="0"><object data="x">O</object><p>A</p>', '<p>A</p>'],
    ['base href', '<base href="https://evil.test/"><p><a href="/b">A</a></p>', `<p><a href="https://x.test/b" ${LINK}>A</a></p>`],
    ['text that looks like a tag', '<p>1 &lt; 2 &amp;&amp; &lt;script&gt;x&lt;/script&gt;</p>', '<p>1 &lt; 2 &amp;&amp; &lt;script&gt;x&lt;/script&gt;</p>'],
  ])('%s', (_name, input, output) => expect(clean(input)).toBe(output));

  it('keeps the allowed tags, unwraps the others', () => {
    const kept = '<h2>T</h2><h3>T</h3><h4>T</h4><p><strong>a</strong><em>b</em><b>c</b><i>d</i><br />e</p><ul><li>f</li></ul><ol><li>g</li></ol><blockquote>h</blockquote><hr /><pre><code>k</code></pre>';
    expect(clean(kept)).toBe(kept);
    expect(clean('<article><div><h1>T</h1><section><p><span>a</span> <u>b</u></p></section><h6>S</h6></div></article>')).toBe('<h2>T</h2><p>a b</p><h4>S</h4>');
  });

  it('links become absolute and open outside; only http and https', () => {
    expect(clean('<p><a href="../b?c=1&amp;d=2" target="_self" rel="opener" title="t">A</a></p>')).toBe(`<p><a href="https://x.test/b?c=1&amp;d=2" ${LINK}>A</a></p>`);
    expect(clean('<p><a href="//y.test/b">A</a> <a href="http://y.test/c">B</a> <a href="mailto:a@b.test">C</a> <a>D</a></p>')).toBe(`<p><a href="https://y.test/b" ${LINK}>A</a> <a href="http://y.test/c" ${LINK}>B</a> C D</p>`);
    expect(clean('<p><a href="https://user:pw@y.test/">A</a></p>')).toBe('<p>A</p>');
  });

  it('images: https, lazy, no referrer, no srcset; tracking pixels and empty figures go', () => {
    expect(clean('<figure><img src="/a.jpg" srcset="/b.jpg 2x" width="800" height="400"><figcaption>Cap</figcaption></figure>')).toBe(`<figure><img src="https://x.test/a.jpg" alt="" ${IMG} /><figcaption>Cap</figcaption></figure>`);
    expect(clean('<p>A</p><figure><a href="https://x.test/"><img src="http://x.test/insecure.jpg"></a></figure><p><img src="https://t.test/p.gif" width="1" height="1"></p>')).toBe('<p>A</p>');
    expect(clean('<p>A <img src="https://x.test/a.png" alt="&quot; onerror=&quot;x()"></p>')).toBe(`<p>A <img src="https://x.test/a.png" alt="&quot; onerror=&quot;x()" ${IMG} /></p>`);
  });

  describe('a publisher header inside the first block (news-ai-fixes §4, the shape of article 235)', () => {
    const SRC = 'https://x.test/cover.jpg';
    const header = (title: string) =>
      `<p><a href="https://x.test/">Example News</a><br />\n<img src="${SRC}" alt="" /><br />\n<a href="https://x.test/news/one">${title}</a></p>\n<p>Bitcoin rose on Monday.</p>`;
    const cover = `<img src="${SRC}" alt="" ${IMG} />`;

    it('source link, line breaks and title link go; the cover image stays; a second run changes nothing', () => {
      const out = clean(header('Bitcoin Climbs — What Now'));
      expect(out).toBe(`<p>${cover}</p>\n<p>Bitcoin rose on Monday.</p>`);
      expect(clean(out)).toBe(out);
      expect(clean('<p>Example News<br /><strong>Bitcoin climbs: what now?</strong><br />The first sentence.</p>')).toBe('<p>The first sentence.</p>');
      expect(clean(`<p><img src="${SRC}"><br><a href="/one">Bitcoin climbs: what now?</a><br>More text here.</p>`)).toBe(`<p>${cover}<br />\nMore text here.</p>`);
    });

    it('a body without that header is unchanged', () => {
      const body = `<p><a href="https://x.test/">Example Research</a> found that miners kept their coins.<br />${cover}</p>\n<p>Bitcoin rose.</p>`;
      expect(clean(body)).toBe(body.replace(`href="https://x.test/"`, `href="https://x.test/" ${LINK}`));
      expect(clean(`<p>${cover}<br />Miners kept their coins.</p>`)).toBe(`<p>${cover}<br />Miners kept their coins.</p>`);
    });

    it('the title later in the text is kept: only leading pieces of the first block are looked at', () => {
      expect(clean('<p>Miners kept their coins. <a href="https://x.test/one">Bitcoin climbs: what now?</a></p><p><a href="https://x.test/">Example News</a></p>')).toBe(
        `<p>Miners kept their coins. <a href="https://x.test/one" ${LINK}>Bitcoin climbs: what now?</a></p><p><a href="https://x.test/" ${LINK}>Example News</a></p>`,
      );
    });

    it('the Vietnamese text matches its Vietnamese title too', () => {
      const vi = '<p><a href="https://x.test/">Example News</a><br /><a href="https://x.test/news/one">Bitcoin tăng: tiếp theo là gì?</a></p><p>[vi] Text.</p>';
      expect(sanitizeArticle(vi, { ...context, titleVi: 'Bitcoin tăng – tiếp theo là gì' })).toBe('<p>[vi] Text.</p>');
      expect(sanitizeArticle(vi, context)).toBe(`<p><a href="https://x.test/news/one" ${LINK}>Bitcoin tăng: tiếp theo là gì?</a></p><p>[vi] Text.</p>`); // not that title: kept
    });
  });

  it('does not repeat the source and the title, drops the WordPress line and a newsletter box at the end', () => {
    expect(clean('<div><p><a href="https://x.test">Example News</a></p>\n<h1>Bitcoin climbs – what now</h1>\n<p>Text.</p></div>')).toBe('<p>Text.</p>');
    expect(clean('<p>Example News Bitcoin climbs: what now?</p><p>Text.</p>')).toBe('<p>Text.</p>');
    expect(clean('<p>Example News reports a rise.</p><p>Bitcoin climbs: what now?</p>')).toBe('<p>Example News reports a rise.</p><p>Bitcoin climbs: what now?</p>');
    expect(clean('<p>Text.</p><p>This post <a href="/1">Bitcoin climbs</a> first appeared on <a href="/">Example News</a>.</p>')).toBe('<p>Text.</p>');
    expect(clean('<p>Text.</p><h2>Daily Newsletter</h2><p>Start every day with us.</p>')).toBe('<p>Text.</p>');
    const long = `<h2>The newsletter business</h2><p>${'word '.repeat(200).trim()}</p>`;
    expect(clean(`<p>Text.</p>${long}`)).toBe(`<p>Text.</p>${long}`);
  });
});

describe('adverts between the paragraphs', () => {
  it('the trading advert of Decrypt goes, a real "Did you know?" stays', () => {
    const ad = '<h4>Did you know?</h4><p>You can now act on the news you read: Go <a href="https://decrypt.co/perps/BTC">long or short Bitcoin</a> with perpetual futures, all from your Decrypt Money Account.</p>';
    expect(clean(`<p>One.</p>${ad}<p>Two.</p>`)).toBe('<p>One.</p><p>Two.</p>');
    const fact = '<h4>Did you know?</h4><p>The first block holds 50 BTC.</p>';
    expect(clean(`<p>One.</p>${fact}<p>Two.</p>`)).toBe(`<p>One.</p>${fact}<p>Two.</p>`);
  });
});

describe('hyphens', () => {
  it('the hyphen and minus characters our font does not have become "-" in the text; other dashes stay', () => {
    expect(clean('<p>quantum\u2010resistant 24\u2011hour 555\u20120199 \u22121.04% &#8722;2 &minus;3 a\u2013b \u2014 c</p>')).toBe('<p>quantum-resistant 24-hour 555-0199 -1.04% -2 -3 a\u2013b \u2014 c</p>');
  });
  it('never in an address or an attribute', () => {
    const html = clean('<p><a href="https://x.test/a\u2010b?q=\u2212">a\u2010b</a></p><img src="https://x.test/c\u2011d.png" alt="e\u2011f">');
    expect(html).toContain(`href="https://x.test/a%E2%80%90b?q=%E2%88%92" ${LINK}>a-b</a>`);
    expect(html).toContain('src="https://x.test/c%E2%80%91d.png" alt="e\u2011f"');
  });
});

describe('cleaning a stored article again', () => {
  it.each([
    ['links, images, entities', '<p>1 &lt; 2 &amp; "q" <a href="/b?c=1&amp;d=2">A</a></p><figure><img src="/a.jpg" alt="&quot;x&quot;"><figcaption>C\u2011D</figcaption></figure><pre><code>a &amp;lt; b</code></pre>'],
    ['a box uncovered by another one', `<p>Text.</p><h2>Related</h2><p>${'word '.repeat(80)}</p><h2>Newsletter</h2><p>${'word '.repeat(80)}</p>`],
    ['repeated lines and an advert', '<h1>Bitcoin climbs: what now?</h1><h4>Did you know?</h4><p>Go long with your Decrypt Money Account.</p><p>Example News</p><p>Text.</p>'],
  ])('changes nothing: %s', (_name, input) => {
    const once = clean(input);
    expect(once).not.toBe('');
    expect(clean(once)).toBe(once);
  });
});

describe('articleText and articleHtml', () => {
  it('one line per block, entities decoded', () => {
    expect(articleText('<h2>Head</h2><p>One &amp; two</p><ul><li>a</li><li>b &lt; c</li></ul><hr /><p>End<br />now</p>')).toBe('Head\nOne & two\n\na\nb < c\n\nEnd\nnow');
  });
  it('too short is not an article, too long is not stored', () => {
    const p = (chars: number) => `<p>${'x'.repeat(chars)}</p>`;
    expect(articleHtml(p(ARTICLE_MIN_CHARS), context)).toBe(p(ARTICLE_MIN_CHARS));
    expect(articleHtml(p(ARTICLE_MIN_CHARS - 1), context)).toBeNull();
    expect(articleHtml(p(ARTICLE_HTML_MAX), context)).toBeNull();
    expect(articleHtml(`<script>${'x'.repeat(5000)}</script><p>Short</p>`, context)).toBeNull();
  });
});
