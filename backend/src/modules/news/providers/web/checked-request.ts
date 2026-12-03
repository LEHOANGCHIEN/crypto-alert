import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { addAbortSignal, pipeline, Readable } from 'node:stream';
import { constants, createBrotliDecompress, createGunzip } from 'node:zlib';
import { SourceError } from '../../../sources/source.types';
import { isPublicAddress } from './public-address';

export type Lookup = (host: string) => Promise<{ address: string }[]>;
/** The part of `fetch` that the page provider uses. */
export type PageRequest = (url: string, init: { redirect: 'manual'; headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

/** Every address of the host; `REFUSED_ADDRESS` when there is none or a single one is not public. */
export async function publicAddresses(host: string, lookup: Lookup): Promise<{ address: string }[]> {
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host);
  if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) throw new SourceError('REFUSED_ADDRESS');
  return addresses;
}

/** The `lookup` of a connection: the socket gets exactly the addresses that were checked, so a second, different DNS answer cannot slip in. */
export const checkedLookup =
  (lookup: Lookup): LookupFunction =>
  (host, options, callback) => {
    publicAddresses(host, lookup).then(
      (found) => {
        const addresses = found.map(({ address }) => ({ address, family: isIP(address) }));
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (e: Error) => callback(e, ''),
    );
  };

const NO_BODY = [204, 205, 304];

function decoded(res: IncomingMessage): Readable {
  const encoding = res.headers['content-encoding']?.trim().toLowerCase();
  // Like browsers and `fetch`: a compressed body that ends a little early is still read.
  if (encoding === 'gzip') return pipeline(res, createGunzip({ finishFlush: constants.Z_SYNC_FLUSH }), () => undefined);
  if (encoding === 'br') return pipeline(res, createBrotliDecompress({ finishFlush: constants.BROTLI_OPERATION_FLUSH }), () => undefined);
  return res;
}

function toResponse(res: IncomingMessage, signal: AbortSignal): Response {
  const status = res.statusCode ?? 0;
  const bodyless = NO_BODY.includes(status);
  if (bodyless || status < 200 || status > 599) res.destroy();
  if (status < 200 || status > 599) throw new SourceError(`HTTP_${status}`); // `Response` does not accept it
  const headers = new Headers();
  for (const name of ['content-type', 'location'] as const) if (res.headers[name] !== undefined) headers.set(name, res.headers[name]);
  // The signal also ends the body, as a timeout: the request alone would report a broken connection.
  const body = bodyless ? null : (Readable.toWeb(addAbortSignal(signal, decoded(res))) as ReadableStream<Uint8Array>);
  return new Response(body, { status, headers });
}

/**
 * GET over https that checks the addresses when it connects. `fetch` would resolve the name again after our check (DNS rebinding).
 * Redirects are never followed. `agent: false` = a new connection each time, so none is reused without the check.
 */
export const checkedRequest =
  (lookup: Lookup, request: typeof httpsRequest = httpsRequest): PageRequest =>
  (url, { headers, signal }) =>
    new Promise((resolve, reject) => {
      const options = { agent: false, lookup: checkedLookup(lookup), signal, headers: { ...headers, 'accept-encoding': 'gzip, br' } };
      const req = request(url, options, (res) => {
        try {
          resolve(toResponse(res, signal));
        } catch (e) {
          reject(e as Error);
        }
      });
      req.on('error', reject);
      req.end();
    });
