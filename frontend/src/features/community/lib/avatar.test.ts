import { describe, expect, it } from 'vitest';
import { avatarColor } from './avatar';

describe('avatarColor', () => {
  it('is stable per username and uses every colour', () => {
    expect(avatarColor('demo')).toBe(avatarColor('demo'));
    expect(new Set(Array.from({ length: 200 }, (_, i) => avatarColor(`user_${i}`))).size).toBe(5);
  });
});
