import { lookup } from 'node:dns';
import { request as httpRequest, IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, LookupFunction } from 'node:net';

/** What a message may show under a link. */
export interface Preview {
  url: string;
  title: string;
  description?: string;
  site: string;
}

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;

const blocked4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
  ['168.63.129.16', 32], // Azure's platform address
] as const) {
  blocked4.addSubnet(net, bits, 'ipv4');
}
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
blocked6.addSubnet('2001::', 23, 'ipv6'); // protocol assignments, including Teredo
blocked6.addSubnet('2001:db8::', 32, 'ipv6');
blocked6.addSubnet('2002::', 16, 'ipv6'); // 6to4 can wrap a private IPv4 address

/** Only ordinary public unicast addresses may be fetched. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked4.check(address, 'ipv4');
  // Anything outside global unicast (loopback, link-local, private, IPv4-mapped) is refused.
  return family === 6 && global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6');
}

export type Resolve = (host: string, done: (err: Error | null, addresses: { address: string; family: number }[]) => void) => void;

export interface FetchPolicy {
  resolve: Resolve;
  allowed: (address: string) => boolean;
  ports: string[]; // '' means the protocol's default
}

export const publicOnly: FetchPolicy = {
  resolve: (host, done) => lookup(host, { all: true }, done),
  allowed: isPublicAddress,
  ports: [''],
};

/** Checked at connection time, so a name cannot resolve differently between check and use. */
function guardedLookup(policy: FetchPolicy): LookupFunction {
  return (host, options, callback) => {
    policy.resolve(host, (err, found) => {
      const failure = err ?? (!found.length || !found.every((a) => policy.allowed(a.address)) ? new Error('Address not allowed') : null);
      if (failure) return callback(failure, '', 4);
      if (options.all) return (callback as unknown as (e: null, a: typeof found) => void)(null, found);
      callback(null, found[0].address, found[0].family);
    });
  };
}

function check(url: URL, policy: FetchPolicy) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Protocol not allowed');
  if (url.username || url.password) throw new Error('Credentials not allowed');
  if (!policy.ports.includes(url.port)) throw new Error('Port not allowed');
  // Literal addresses never reach the resolver, so they are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !policy.allowed(host)) throw new Error('Address not allowed');
}

function get(url: URL, policy: FetchPolicy, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    send(url, {
      agent: false,
      signal,
      lookup: guardedLookup(policy),
      headers: { 'user-agent': 'ChatterboxLinkPreview/1.0', accept: 'text/html', 'accept-encoding': 'identity' },
    })
      .on('response', resolve)
      .on('error', reject)
      .end();
  });
}

async function readSome(res: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res) {
    chunks.push(chunk as Buffer);
    size += (chunk as Buffer).length;
    if (size >= MAX_BYTES) break; // the head of the page is all that is needed
  }
  return Buffer.concat(chunks).subarray(0, MAX_BYTES).toString('utf8');
}

/** Fetches the start of an HTML page, re-checking every redirect. */
export async function fetchHtml(address: string, policy: FetchPolicy = publicOnly): Promise<{ html: string; url: URL }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    check(url, policy);
    const res = await get(url, policy, signal);
    try {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        url = new URL(res.headers.location, url);
        continue;
      }
      if (status !== 200 || !/^text\/html\b/i.test(res.headers['content-type'] ?? '')) throw new Error('Not an HTML page');
      return { html: await readSome(res), url };
    } finally {
      res.destroy();
    }
  }
  throw new Error('Too many redirects');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
const tidy = (s: string | undefined, max: number) => (s ? decode(s).replace(/\s+/g, ' ').trim().slice(0, max) : '');

function meta(html: string, key: string): string | undefined {
  for (const [tag] of html.matchAll(/<meta\b[^>]{0,2000}>/gi)) {
    const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined);
    if ((attribute('property') ?? attribute('name'))?.toLowerCase() === key) return attribute('content');
  }
  return undefined;
}

export function parsePreview(html: string, link: string, final: URL): Preview | null {
  const title = tidy(meta(html, 'og:title') ?? /<title[^>]{0,200}>([^<]{0,1000})/i.exec(html)?.[1], 200);
  if (!title) return null;
  const description = tidy(meta(html, 'og:description') ?? meta(html, 'description'), 300);
  return { url: link, title, ...(description ? { description } : {}), site: final.hostname };
}

export async function unfurl(link: string, policy: FetchPolicy = publicOnly): Promise<Preview | null> {
  try {
    const { html, url } = await fetchHtml(link, policy);
    return parsePreview(html, link, url);
  } catch {
    return null; // an unreachable or refused link simply has no preview
  }
}
