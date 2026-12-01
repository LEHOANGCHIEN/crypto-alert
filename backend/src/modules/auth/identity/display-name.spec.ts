import { displayNameFor } from './display-name';

describe('displayNameFor', () => {
  it('uses the Google name, trimmed', () => {
    expect(displayNameFor('  Ann Lee  ', 'ann@x.co')).toBe('Ann Lee');
  });

  it('cuts a long name to 50 characters (and trims the cut)', () => {
    expect(displayNameFor('a'.repeat(80), 'x@y.co')).toBe('a'.repeat(50));
    expect(displayNameFor(`${'b'.repeat(49)} ${'c'.repeat(30)}`, 'x@y.co')).toBe('b'.repeat(49));
  });

  it('counts characters, not UTF-16 units (emoji and Vietnamese)', () => {
    expect(displayNameFor('😀'.repeat(60), 'x@y.co')).toBe('😀'.repeat(50));
    expect(displayNameFor('Nguyễn Văn Á', 'x@y.co')).toBe('Nguyễn Văn Á');
  });

  it('falls back to the email local part when the name is missing or shorter than 2 characters', () => {
    expect(displayNameFor(null, 'new.user@gmail.com')).toBe('new.user');
    expect(displayNameFor('', 'new.user@gmail.com')).toBe('new.user');
    expect(displayNameFor('A', 'new.user@gmail.com')).toBe('new.user');
    expect(displayNameFor('   ', 'new.user@gmail.com')).toBe('new.user');
    expect(displayNameFor(null, `${'l'.repeat(70)}@gmail.com`)).toBe('l'.repeat(50));
  });

  it('falls back to "User" when nothing is long enough', () => {
    expect(displayNameFor(null, 'a@gmail.com')).toBe('User');
    expect(displayNameFor('x', 'a@gmail.com')).toBe('User');
    expect(displayNameFor(null, '@gmail.com')).toBe('User');
    expect(displayNameFor(null, '')).toBe('User');
  });
});
