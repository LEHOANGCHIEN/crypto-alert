import { BREVO_TIMEOUT_MS, BREVO_URL, BrevoEmailProvider } from './brevo.provider';

const msg = { to: 'a@b.co', subject: 'S', html: '<p>h</p>', text: 't', purpose: 'RESET_PASSWORD' as const };

describe('BrevoEmailProvider', () => {
  it('posts the documented request to Brevo', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, status: 201 } as Response;
    }) as unknown as typeof fetch;
    await new BrevoEmailProvider('KEY-123', 'from@x.co', 'Crypto Alert', fake).send(msg);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(BREVO_URL);
    expect(BREVO_URL).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toMatchObject({ 'api-key': 'KEY-123', 'content-type': 'application/json' });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      sender: { name: 'Crypto Alert', email: 'from@x.co' },
      to: [{ email: 'a@b.co' }],
      subject: 'S',
      htmlContent: '<p>h</p>',
      textContent: 't',
    });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(BREVO_TIMEOUT_MS).toBe(10_000);
  });

  it('a non-2xx answer throws HTTP_<status> without the key or the body', async () => {
    const fake = (async () => ({ ok: false, status: 401, text: async () => 'secret-body KEY-123' }) as unknown as Response) as unknown as typeof fetch;
    const err = await new BrevoEmailProvider('KEY-123', 'f@x.co', 'N', fake).send(msg).catch((e: Error) => e);
    expect((err as Error).message).toBe('HTTP_401');
  });

  it('a network failure or timeout propagates (the caller records a short code)', async () => {
    const fake = (async () => {
      throw new DOMException('timeout', 'TimeoutError');
    }) as unknown as typeof fetch;
    await expect(new BrevoEmailProvider('k', 'f@x.co', 'N', fake).send(msg)).rejects.toThrow();
  });
});
