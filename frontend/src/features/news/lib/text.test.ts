import { describe, expect, it } from 'vitest';
import { newsText } from './text';

const raw = { id: 1, source: 'x', sourceName: 'X', url: 'https://x.test', title: 'Title', titleVi: null, summaryVi: null, summaryEn: null, sentiment: null, coins: [], publishedAt: '', sourceSummary: 'Source words.' };
const done = { ...raw, titleVi: 'Tiêu đề', summaryVi: 'Tóm tắt.', summaryEn: 'Summary.' };

describe('newsText', () => {
  it('vi: translated headline with the original title, AI summary', () => {
    expect(newsText(done, 'vi')).toEqual({ headline: 'Tiêu đề', originalTitle: 'Title', summary: 'Tóm tắt.', isAi: true });
  });
  it('en: original title, English AI summary', () => {
    expect(newsText(done, 'en')).toEqual({ headline: 'Title', originalTitle: null, summary: 'Summary.', isAi: true });
  });
  it('no AI data: the publisher’s words without the AI mark; nothing when the feed has no summary', () => {
    for (const locale of ['vi', 'en'] as const) expect(newsText(raw, locale)).toEqual({ headline: 'Title', originalTitle: null, summary: 'Source words.', isAi: false });
    expect(newsText({ ...raw, sourceSummary: '' }, 'vi').summary).toBeNull();
  });
});
