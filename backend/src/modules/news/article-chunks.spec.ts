import { htmlShape, joinTranslation, planTranslation, sameShape, topLevelBlocks, TRANSLATE_CHUNK_MAX, UNTRANSLATED_NOTE } from './article-chunks';

const p = (text: string) => `<p>${text}</p>`;
/** A paragraph of exactly `n` characters with its tags. */
const sized = (n: number, letter = 'a') => p(letter.repeat(n - 7));

describe('topLevelBlocks', () => {
  it('cuts after every top-level element and keeps every character', () => {
    const html = '<h2>Title</h2>\n<p>One <a href="https://x.test/a">link</a> <strong>bold</strong></p>\n<ul><li>A</li><li>B <em>c</em></li></ul><hr /><figure><img src="https://x.test/i.png" alt="" /><figcaption>Cap</figcaption></figure>\n';
    const blocks = topLevelBlocks(html);
    expect(blocks).toEqual([
      '<h2>Title</h2>\n',
      '<p>One <a href="https://x.test/a">link</a> <strong>bold</strong></p>\n',
      '<ul><li>A</li><li>B <em>c</em></li></ul>',
      '<hr />',
      '<figure><img src="https://x.test/i.png" alt="" /><figcaption>Cap</figcaption></figure>\n',
    ]);
    expect(blocks.join('')).toBe(html);
  });

  it('a > inside a quoted attribute does not end the tag; text outside an element goes with the next block', () => {
    const html = 'loose <p><a href="https://x.test/?q=a>b">x</a></p><br /><p>end</p>';
    expect(topLevelBlocks(html)).toEqual(['loose <p><a href="https://x.test/?q=a>b">x</a></p>', '<br />', '<p>end</p>']);
    expect(topLevelBlocks('')).toEqual([]);
  });
});

describe('planTranslation', () => {
  it('groups blocks in order into requests of at most 6,000 characters', () => {
    const html = [sized(2500), sized(2500), sized(2000), sized(100)].join('');
    const plan = planTranslation(html);
    expect(plan.parts.map((x) => [x.html.length, x.translate])).toEqual([[5000, true], [2100, true]]);
    expect(plan.rest).toBe('');
    expect(joinTranslation(plan, ['A', 'B'])).toBe('AB');
  });

  it('translates at most 4 requests; the rest stays English after the note', () => {
    const blocks = Array.from({ length: 6 }, (_, i) => sized(TRANSLATE_CHUNK_MAX - 100, String(i)));
    const plan = planTranslation(blocks.join(''));
    expect(plan.parts.map((x) => x.html)).toEqual(blocks.slice(0, 4));
    expect(plan.parts.every((x) => x.translate)).toBe(true);
    expect(plan.rest).toBe(blocks.slice(4).join(''));
    expect(joinTranslation(plan, ['A', 'B', 'C', 'D'])).toBe(`ABCD${UNTRANSLATED_NOTE}${blocks[4]}${blocks[5]}`);
  });

  it('a single block longer than one request is not sent and stays English in its place', () => {
    const long = sized(TRANSLATE_CHUNK_MAX + 1);
    const plan = planTranslation(`${p('first')}${long}${p('last')}`);
    expect(plan.parts).toEqual([
      { html: p('first'), translate: true },
      { html: long, translate: false },
      { html: p('last'), translate: true },
    ]);
    expect(joinTranslation(plan, ['X', 'Y'])).toBe(`X${long}Y`);
  });
});

describe('sameShape', () => {
  const source = '<p>One <a href="https://x.test/a?b=1&amp;c=2" target="_blank" rel="noopener">link</a></p><figure><img src="https://x.test/i.png" alt="" /></figure><br />';

  it('accepts translated text with the same tags and addresses, also with other entity spellings and <br>', () => {
    expect(sameShape(source, '<p>Một <a href="https://x.test/a?b=1&c=2" target="_blank" rel="noopener">liên kết</a></p><figure><img src="https://x.test/i.png" alt=""></figure><br>')).toBe(true);
    expect(htmlShape(source)).toEqual({ tags: ['p', 'a', '/a', '/p', 'figure', 'img', '/figure', 'br'], urls: ['https://x.test/a?b=1&c=2', 'https://x.test/i.png'] });
  });

  it.each([
    ['an added tag', '<p>Một <b>x</b><a href="https://x.test/a?b=1&amp;c=2">l</a></p><figure><img src="https://x.test/i.png" /></figure><br />'],
    ['a dropped tag', '<p>Một <a href="https://x.test/a?b=1&amp;c=2">l</a></p><figure></figure><br />'],
    ['reordered tags', '<figure><img src="https://x.test/i.png" /></figure><p>Một <a href="https://x.test/a?b=1&amp;c=2">l</a></p><br />'],
    ['a changed link', '<p>Một <a href="https://evil.test/">l</a></p><figure><img src="https://x.test/i.png" /></figure><br />'],
    ['a changed image', '<p>Một <a href="https://x.test/a?b=1&amp;c=2">l</a></p><figure><img src="https://x.test/j.png" /></figure><br />'],
    ['no tags at all', 'Một liên kết'],
  ])('refuses %s', (_name, translation) => expect(sameShape(source, translation)).toBe(false));
});
