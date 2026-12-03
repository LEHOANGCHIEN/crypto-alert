import { sha256 } from '../../common/sha256';
import { canonicalUrl, cleanItem, normalizeTitle, SUMMARY_MAX, TITLE_MAX } from './news-item';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const raw = (over: object = {}) => ({ title: 'A title', link: 'https://x.test/a', summary: 'A summary.', publishedAt: '2026-12-03T10:00:00Z', ...over });

describe('canonicalUrl', () => {
  it.each([
    ['https://x.test/a?utm_source=rss&utm_medium=feed', 'https://x.test/a'],
    ['http://x.test/a#comments', 'https://x.test/a'],
    ['https://x.test/a?id=5&UTM_Campaign=x&ref=home&fbclid=1&page=2', 'https://x.test/a?id=5&page=2'],
    ['  https://X.test/a?id=1&#038;b=2 ', 'https://x.test/a?id=1&b=2'],
    ['https://x.test/a?reference=1', 'https://x.test/a?reference=1'],
  ])('%s → %s', (input, output) => expect(canonicalUrl(input)).toBe(output));
  it.each(['javascript:alert(1)', 'data:text/html,x', 'ftp://x.test/a', '/relative', '', 'https://user:pw@x.test/', `https://x.test/${'a'.repeat(1000)}`])('refuses %s', (input) => expect(canonicalUrl(input)).toBeNull());
});

describe('normalizeTitle', () => {
  it('ignores case, punctuation and spacing, keeps letters of every language and digits', () => {
    expect(normalizeTitle('Bitcoin’s  "Big" Day: +5%!')).toBe(normalizeTitle('bitcoin s big day 5'));
    expect(normalizeTitle('Giá Bitcoin tăng')).toBe('giá bitcoin tăng');
    expect(normalizeTitle('Bitcoin hits 60K')).not.toBe(normalizeTitle('Bitcoin hits 70K'));
    expect(normalizeTitle('???')).toBe('???');
  });
});

describe('cleanItem', () => {
  it('stores plain text with its hashes', () => {
    expect(cleanItem(raw({ title: '<b>Big</b>\n news &amp; more', summary: '<p>First.</p><p>Second <a href="x">link</a>.</p><script>alert(1)</script>' }), NOW)).toEqual({
      url: 'https://x.test/a',
      title: 'Big news & more',
      titleNormHash: sha256('big news more'),
      sourceSummary: 'First. Second link.',
      contentHash: sha256('Big news & more\nFirst. Second link.'),
      publishedAt: new Date('2026-12-03T10:00:00Z'),
    });
  });
  it('limits the lengths at a word and drops the WordPress footer', () => {
    const long = cleanItem(raw({ title: 'word '.repeat(100), summary: 'word '.repeat(400) }), NOW)!;
    expect(long.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(long.sourceSummary.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(long.sourceSummary).toMatch(/word…$/);
    expect(cleanItem(raw({ summary: '<p>Real text.</p><p>This post <a>A title</a> first appeared on <a>Some Site</a> and is written by A. Writer.</p>' }), NOW)!.sourceSummary).toBe('Real text.');
    expect(cleanItem(raw({ summary: 'Real text. The post A title appeared first on Some Site.' }), NOW)!.sourceSummary).toBe('Real text.');
  });
  it('a summary does not repeat the source name and the title', () => {
    const title = 'Bitcoin Price Sinks Below Average Holder’s Cost Basis';
    const summary = (text: string) => cleanItem(raw({ title, summary: text }), NOW, 'Bitcoin Magazine')!.sourceSummary;
    expect(summary(`<p>Bitcoin Magazine</p><p>${title}</p><p>The price fell on Thursday.</p>`)).toBe('The price fell on Thursday.');
    expect(summary(`${title.toUpperCase()}: The price fell.`)).toBe('The price fell.');
    expect(summary(`${title}. “It hurts”, they say.`)).toBe('“It hurts”, they say.');
    expect(summary(`Bitcoin Magazine ${title}`)).toBe('');
    for (const kept of ['Bitcoin Magazine reports a fall.', `${title} again, say analysts.`, 'The price fell.']) expect(summary(kept)).toBe(kept);
  });
  it('a missing, unreadable or future date becomes the fetch time; older than 30 days is skipped', () => {
    for (const publishedAt of [null, 'soon', '2026-12-04T00:00:00Z']) expect(cleanItem(raw({ publishedAt }), NOW)!.publishedAt).toEqual(NOW);
    expect(cleanItem(raw({ publishedAt: '2026-11-03T12:00:01Z' }), NOW)).not.toBeNull();
    expect(cleanItem(raw({ publishedAt: '2026-11-03T11:59:59Z' }), NOW)).toBeNull();
    expect(cleanItem(raw({ publishedAt: 'Thu, 03 Dec 2026 08:56:27 +0000' }), NOW)!.publishedAt.toISOString()).toBe('2026-12-03T08:56:27.000Z');
  });
  it('skips items without a title or a usable link; an empty summary is fine', () => {
    expect(cleanItem(raw({ title: ' <b></b> ' }), NOW)).toBeNull();
    expect(cleanItem(raw({ link: 'javascript:alert(1)' }), NOW)).toBeNull();
    expect(cleanItem(raw({ summary: '' }), NOW)!.sourceSummary).toBe('');
  });
});
