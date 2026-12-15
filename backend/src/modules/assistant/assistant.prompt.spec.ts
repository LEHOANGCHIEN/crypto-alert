import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSISTANT_SYSTEM, assistantSystem, LOCALE_LINE } from './assistant.prompt';

describe('assistant prompt', () => {
  const doc = readFileSync(join(__dirname, '../../../../docs/AI.md'), 'utf8');

  it('is the one documented in docs/AI.md §5d, with both locale lines', () => {
    expect(doc).toContain(`\n${ASSISTANT_SYSTEM}\n`);
    expect(doc).toContain(LOCALE_LINE.vi);
    expect(doc).toContain(LOCALE_LINE.en);
  });

  it('tells the model to say "tôi" and "bạn" in Vietnamese (owner, design gate 2026-12-05)', () => {
    expect(LOCALE_LINE.vi.endsWith(' Refer to yourself as "tôi" and address the user as "bạn".')).toBe(true);
    expect(LOCALE_LINE.en).not.toContain('tôi');
  });

  it('names the confirm button only by the label of the answer language, never both (vi-diacritics §5)', () => {
    expect(ASSISTANT_SYSTEM).toContain('"Tạo" in Vietnamese, "Create" in English; never mention both labels');
    expect(ASSISTANT_SYSTEM).not.toContain('"Tạo" (Vietnamese) or "Create" (English)');
  });

  it('adds the language, the time and the viewed pair, nothing else', () => {
    const now = new Date('2026-12-05T09:30:00.000Z');
    expect(assistantSystem('vi', now, 'BTCUSDT')).toBe(`${ASSISTANT_SYSTEM}\n\n${LOCALE_LINE.vi}\nNow: 2026-12-05T09:30:00.000Z. The user is viewing BTCUSDT.`);
    expect(assistantSystem('en', now, null)).toBe(`${ASSISTANT_SYSTEM}\n\n${LOCALE_LINE.en}\nNow: 2026-12-05T09:30:00.000Z.`);
  });
});
