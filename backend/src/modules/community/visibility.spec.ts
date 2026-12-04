import { canEdit, canSee, visibleTo, type Viewer } from './visibility';

const author: Viewer = { id: 1, role: 'user' };
const other: Viewer = { id: 2, role: 'user' };
const admin: Viewer = { id: 3, role: 'admin' };

describe('visibility by status and role', () => {
  it.each([
    ['PUBLISHED', [true, true, true, true]],
    ['HIDDEN', [false, false, true, true]],
    ['REMOVED', [false, false, true, true]],
    ['DELETED', [false, false, false, false]],
  ] as const)('%s: guest, other user, author, admin', (status, expected) => {
    expect([undefined, other, author, admin].map((v) => canSee({ authorId: 1, status }, v))).toEqual(expected);
  });

  it('the filter for lists follows the same rule', () => {
    expect(visibleTo(undefined)).toEqual({ status: 'PUBLISHED' });
    expect(visibleTo(other)).toEqual({ OR: [{ status: 'PUBLISHED' }, { authorId: 2, status: { not: 'DELETED' } }] });
    expect(visibleTo(admin)).toEqual({ status: { not: 'DELETED' } });
  });

  it('only the author edits, never an admin, and nothing that is deleted', () => {
    for (const status of ['PUBLISHED', 'HIDDEN', 'REMOVED'] as const) expect([undefined, other, author, admin].map((v) => canEdit({ authorId: 1, status }, v))).toEqual([false, false, true, false]);
    expect(canEdit({ authorId: 1, status: 'DELETED' }, author)).toBe(false);
  });
});
