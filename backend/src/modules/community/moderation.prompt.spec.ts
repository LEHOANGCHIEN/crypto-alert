import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgements, MODERATION_SYSTEM, moderationRequest } from './moderation.prompt';

describe('moderation prompt', () => {
  it('is the one documented in docs/AI.md', () => {
    expect(readFileSync(join(__dirname, '../../../../docs/AI.md'), 'utf8')).toContain(`\n${MODERATION_SYSTEM}\n`);
  });

  it('sends positions and at most 2000 characters, never half a character', () => {
    const { input } = moderationRequest(['ngắn', 'x'.repeat(2500), `${'y'.repeat(1999)}🚀`]);
    expect(JSON.parse(input)).toEqual([
      { id: 1, text: 'ngắn' },
      { id: 2, text: 'x'.repeat(2000) },
      { id: 3, text: 'y'.repeat(1999) },
    ]);
  });

  it('checks every item on its own', () => {
    const ok = { verdict: 'block', categories: ['spam', 'scam', 'spam'] };
    const answer = [{ id: 2, ...ok }, { id: 1, verdict: 'allow', categories: ['spam'] }, null, 'text', { id: 9, ...ok }, { id: 3, verdict: 'maybe', categories: [] }, { id: 4, verdict: 'review', categories: ['rude'] }, { id: 5, ...ok }, { id: 5, verdict: 'allow', categories: [] }, { id: '6', ...ok }]; // prettier-ignore
    expect(judgements(answer, 7)).toEqual([{ verdict: 'allow', categories: [] }, { verdict: 'block', categories: ['spam', 'scam'] }, null, null, null, null, null]); // prettier-ignore
  });
});
