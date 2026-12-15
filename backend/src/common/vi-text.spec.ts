import { lacksVietnameseDiacritics, toNfc } from './vi-text';

describe('lacksVietnameseDiacritics', () => {
  it('flags Vietnamese written without diacritics (article 430)', () => {
    expect(lacksVietnameseDiacritics('Nha phat trien Bitcoin co ke hoach du phong khi may tinh luong tu xuat hien')).toBe(true);
  });

  it('flags a mostly unaccented title (article 692: 2 of 12 words accented)', () => {
    expect(lacksVietnameseDiacritics('Mot tho đào Bitcoin gom duoc 1,1 triêu USD tu vi cu')).toBe(true);
  });

  it('accepts a title full of tickers when the Vietnamese words carry diacritics', () => {
    expect(lacksVietnameseDiacritics('ANT, NVDA, BTC, ETH, NEAR: Các hợp đồng tương lai vĩnh viễn được giao dịch nhiều nhất trên Decrypt')).toBe(false);
  });

  it('counts a decomposed (NFD) letter as accented', () => {
    const text = 'ANT, NVDA, BTC, ETH, NEAR: Các hợp đồng tương lai vĩnh viễn được giao dịch nhiều nhất trên Decrypt';
    expect(lacksVietnameseDiacritics(text.normalize('NFD'))).toBe(false);
    expect(toNfc(text.normalize('NFD'))).toBe(text);
  });

  it('does not judge a text of fewer than 5 words', () => {
    expect(lacksVietnameseDiacritics('Bitcoin ETF')).toBe(false);
    expect(lacksVietnameseDiacritics('Nha phat trien Bitcoin')).toBe(false);
  });

  it('flags an English sentence (a Vietnamese field must not be English)', () => {
    expect(lacksVietnameseDiacritics('Bitcoin developers have a contingency plan for quantum computers')).toBe(true);
  });

  it('accepts upper-case accented words', () => {
    expect(lacksVietnameseDiacritics('GIÁ BITCOIN TĂNG MẠNH SAU TIN ĐỒN MỚI')).toBe(false);
  });

  it('ignores digits and one-letter words', () => {
    expect(lacksVietnameseDiacritics('1 2 3 4 5 6 a b c')).toBe(false);
  });
});
