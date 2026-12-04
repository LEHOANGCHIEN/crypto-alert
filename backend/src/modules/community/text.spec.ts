import { cleanLine, cleanText, contentHash, editFields, excerpt } from './text';

describe('community text', () => {
  it('keeps plain text and line breaks, drops control characters', () => {
    expect(cleanText('  a\r\nb\rc\n\n<script>alert(1)</script>\u0000\u0007 \t! ')).toBe('a\nb\nc\n\n<script>alert(1)</script>  !');
    expect(cleanText('abc\u202egnp.exe\u2066x')).toBe('abcgnp.exex');
    expect(cleanText('Tiếng Việt 🚀 đ')).toBe('Tiếng Việt 🚀 đ');
    expect(cleanText('bad \ud800 half')).toBe('bad \ufffd half');
    expect(cleanLine(' one \n two\t three ')).toBe('one two three');
  });

  it('hashes title and body together; an edit resets the moderation only when the text changed', () => {
    const contentHashBefore = contentHash({ title: 'T', body: 'B' });
    expect(contentHash({ title: 'T', body: 'C' })).not.toBe(contentHashBefore);
    expect(contentHash({ body: 'T\nB' })).toBe(contentHashBefore);
    expect(Object.keys(editFields({ contentHash: contentHashBefore }, { title: 'T', body: 'B' }))).toEqual(['editedAt']);
    expect(editFields({ contentHash: contentHashBefore }, { title: 'T', body: 'C' })).toMatchObject({ contentHash: contentHash({ title: 'T', body: 'C' }), modStatus: 'PENDING', modAttempts: 0, modCategories: [], reviewedAt: null });
  });

  it('excerpt is one line of at most 80 characters and never cuts an emoji', () => {
    expect(excerpt('a\n\nb')).toBe('a b');
    expect(Array.from(excerpt('🚀'.repeat(100)))).toHaveLength(80);
    expect(excerpt('🚀'.repeat(100)).endsWith('🚀…')).toBe(true);
    expect(excerpt('x'.repeat(80))).toBe('x'.repeat(80));
  });
});
