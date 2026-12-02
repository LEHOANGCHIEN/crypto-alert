import { MOCK_OUTBOX_MAX, MockEmailProvider } from './mock.provider';

const base = { to: 'a@b.co', subject: 'S', html: '', purpose: 'VERIFY_EMAIL' as const };
const tok = 'A'.repeat(43);

describe('MockEmailProvider', () => {
  it('keeps the outbox newest first, extracts the link and caps at 50 messages', async () => {
    const m = new MockEmailProvider();
    await m.send({ ...base, text: `hi\nhttp://app.test/verify-email#token=${tok}\nfooter http://app.test` });
    await m.send({ ...base, subject: 'second', text: 'no link here' });
    expect(m.outbox().map((x) => x.subject)).toEqual(['second', 'S']);
    expect(m.outbox()[1].link).toBe(`http://app.test/verify-email#token=${tok}`);
    expect(m.outbox()[0].link).toBeNull();
    for (let i = 0; i < 60; i++) await m.send({ ...base, subject: `m${i}`, text: '' });
    expect(m.outbox()).toHaveLength(MOCK_OUTBOX_MAX);
    expect(m.outbox()[0].subject).toBe('m59');
  });

  it('can be switched off, made to fail once, and reset', async () => {
    const m = new MockEmailProvider();
    m.setEnabled(false);
    expect(m.isEnabled()).toBe(false);
    m.failNext();
    await expect(m.send({ ...base, text: '' })).rejects.toThrow('HTTP_503');
    await m.send({ ...base, text: '' });
    expect(m.outbox()).toHaveLength(1);
    m.reset();
    expect(m.isEnabled()).toBe(true);
    expect(m.outbox()).toHaveLength(0);
  });
});
