import { describe, expect, it } from 'vitest';
import type { CommunityNotification, CommunityNotificationType, CommunityPayload } from '../../../shared/api/types';
import i18n from '../../../shared/i18n';
import { communityPath, communityText, notificationSymbol } from './community';

const actor = { username: 'lan', displayName: 'Lan <b>Phạm</b>' };
const idea = { type: 'idea' as const, id: 5, title: 'BTC $t(nav.home) {{symbol}} & ETH', symbol: 'BTCUSDT' };
const mind = { type: 'mind' as const, id: 6, symbol: 'ETHUSDT' };
const n = (type: CommunityNotificationType, payload: CommunityPayload): CommunityNotification => ({ id: 1, type, payload, readAt: null, createdAt: '2026-12-04T00:00:00.000Z' });
const text = (type: CommunityNotificationType, payload: CommunityPayload, lng = 'vi') => communityText(i18n.getFixedT(lng), n(type, payload));

describe('community notifications', () => {
  it('names and titles are inserted as they are', () => {
    expect(text('COMMUNITY_COMMENT', { actor, target: idea })).toBe('Lan <b>Phạm</b> đã bình luận về ý tưởng “BTC $t(nav.home) {{symbol}} & ETH”');
  });

  it('has a sentence for every type, with and without a title, in both languages', () => {
    for (const lng of ['vi', 'en']) {
      const sentences = [
        ...(['COMMUNITY_COMMENT', 'COMMUNITY_REPLY', 'COMMUNITY_LIKE', 'COMMUNITY_NEW_IDEA'] as const).flatMap((type) => [text(type, { actor, target: { ...idea, title: 'T1' } }, lng), text(type, { actor, target: mind }, lng)]),
        text('COMMUNITY_FOLLOW', { actor }, lng),
        ...(['hidden', 'removed'] as const).flatMap((status) => [{ ...idea, title: 'T1' }, mind, { ...mind, commentId: 9 }].map((target) => text('COMMUNITY_MODERATION', { target, status }, lng))),
      ];
      expect(new Set(sentences).size).toBe(15);
      for (const s of sentences) expect(s, s).not.toMatch(/notifications\.|COMMUNITY|\{\{|“”/);
    }
  });

  it('links to the post, the comment or the profile', () => {
    expect(communityPath(n('COMMUNITY_LIKE', { actor, target: idea }))).toBe('/ideas/5');
    expect(communityPath(n('COMMUNITY_REPLY', { actor, target: { ...mind, commentId: 12 } }))).toBe('/minds/6#comment-12');
    expect(communityPath(n('COMMUNITY_FOLLOW', { actor }))).toBe('/u/lan');
    expect(notificationSymbol(n('COMMUNITY_LIKE', { actor, target: mind }))).toBe('ETHUSDT');
    expect(notificationSymbol(n('COMMUNITY_FOLLOW', { actor }))).toBeUndefined();
  });
});
