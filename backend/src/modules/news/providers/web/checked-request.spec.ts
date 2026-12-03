import { createServer, request as httpRequest, type RequestListener, type Server } from 'node:http';
import type { request as httpsRequest } from 'node:https';
import type { AddressInfo } from 'node:net';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { readBody } from '../../../sources/read-body';
import { errorCode } from '../../../sources/source.types';
import { checkedLookup, checkedRequest } from './checked-request';

describe('checkedLookup', () => {
  const ask = (addresses: string[], all: boolean) =>
    new Promise((resolve, reject) => {
      const lookup = checkedLookup(async () => addresses.map((address) => ({ address })));
      lookup('x.test', { all }, (e, address, family) => (e ? reject(e) : resolve(all ? address : [address, family])));
    });

  it('gives the checked addresses, in both forms Node asks for', async () => {
    const ips = ['2606:4700:4700::1111', '1.1.1.1'];
    await expect(ask(ips, true)).resolves.toEqual([{ address: ips[0], family: 6 }, { address: ips[1], family: 4 }]); // prettier-ignore
    await expect(ask(ips, false)).resolves.toEqual([ips[0], 6]);
  });

  it.each([[['1.1.1.1', '127.0.0.1']], [['::1']], [[]]])('refuses %j', async (ips) => {
    for (const all of [true, false]) await expect(ask(ips, all)).rejects.toMatchObject({ code: 'REFUSED_ADDRESS' });
  });
});

/** A local server over plain http, asked by its IP (then Node calls no `lookup`): only the translation into a `Response` is tested here. */
describe('checkedRequest', () => {
  let server: Server;
  let answer: RequestListener;
  beforeAll(async () => {
    server = createServer((req, res) => answer(req, res));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  });

  const get = (listener: RequestListener, signal = AbortSignal.timeout(5_000)) => {
    answer = listener;
    const send = checkedRequest(() => Promise.reject(new Error('not asked')), httpRequest as unknown as typeof httpsRequest);
    return send(`http://127.0.0.1:${(server.address() as AddressInfo).port}/a`, { redirect: 'manual', headers: { 'user-agent': 'Bot' }, signal });
  };
  const codeOf = (p: Promise<unknown>) => p.then(() => 'no error', errorCode);
  /** Errors made by Node are not `instanceof Error` inside Jest, so `errorCode` cannot be used on them here; it turns `AbortError` into TIMEOUT. */
  const nodeError = (p: Promise<unknown>) => p.then(() => 'no error', (e: NodeJS.ErrnoException) => [e.name, e.code]); // prettier-ignore
  const TEXT = '<p>Giá Bitcoin</p>';

  it.each([
    ['plain', undefined, Buffer.from(TEXT)],
    ['gzip', 'gzip', gzipSync(TEXT)],
    ['br', 'br', brotliCompressSync(TEXT)],
  ])('reads a %s body', async (_name, encoding, body) => {
    let agent: string | undefined;
    const res = await get((req, out) => {
      agent = req.headers['user-agent'];
      out.writeHead(200, { 'content-type': 'text/html', ...(encoding && { 'content-encoding': encoding }) }).end(body);
    });
    expect([res.ok, res.status, res.headers.get('content-type'), agent]).toEqual([true, 200, 'text/html', 'Bot']);
    await expect(readBody(res, 1_000)).resolves.toBe(TEXT);
  });

  it('does not follow a redirect; its body can be dropped', async () => {
    let asked = 0;
    const res = await get((_req, out) => {
      asked++;
      out.writeHead(302, { location: '/b' }).end('moved');
    });
    expect([res.status, res.headers.get('location')]).toEqual([302, '/b']);
    await res.body?.cancel();
    expect(asked).toBe(1);
  });

  it.each([204, 304, 404, 503])('passes the status %i on', async (status) => {
    const res = await get((_req, out) => void out.writeHead(status).end());
    expect(res.status).toBe(status);
    await res.body?.cancel();
  });

  it('a status outside the standard is an error with its number', async () => {
    await expect(codeOf(get((_req, out) => void out.writeHead(999).end('no')))).resolves.toBe('HTTP_999');
  });

  it('the size limit counts the decompressed text', async () => {
    const res = await get((_req, out) => void out.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('x'.repeat(500_000))));
    await expect(codeOf(readBody(res, 100_000))).resolves.toBe('TOO_LARGE');
  });

  it('no answer in time is a timeout', async () => {
    await expect(nodeError(get(() => undefined, AbortSignal.timeout(50)))).resolves.toEqual(['AbortError', 'ABORT_ERR']);
  });

  it.each([undefined, 'gzip'])('a body that stops in the middle is a timeout too (encoding: %s)', async (encoding) => {
    const stop = new AbortController();
    const res = await get((_req, out) => {
      out.writeHead(200, encoding ? { 'content-encoding': encoding } : {});
      out.write(encoding ? gzipSync(TEXT).subarray(0, 12) : TEXT);
    }, stop.signal);
    const read = nodeError(readBody(res, 1_000));
    stop.abort();
    await expect(read).resolves.toEqual(['AbortError', 'ABORT_ERR']);
  });

  it('a connection that breaks is not a timeout', async () => {
    await expect(nodeError(get((req) => void req.socket.destroy()))).resolves.toEqual(['Error', 'ECONNRESET']);
  });
});
