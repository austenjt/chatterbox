import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { sendMessage } from './messages';
import { linksIn, messagePreviews } from './previews';
import { fetchHtml, FetchPolicy, isPublicAddress, parsePreview, unfurl } from './unfurl';

describe('addresses the previewer may reach', () => {
  it('refuses anything that is not public', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
      '168.63.129.16', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', 'nonsense']) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('refuses literal, disguised and resolved private targets', async () => {
    for (const url of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://user:pw@example.com/', 'http://example.com:8080/', 'file:///etc/passwd']) {
      await expect(fetchHtml(url), url).rejects.toThrow(/not allowed/);
    }
    await expect(fetchHtml('http://localhost/')).rejects.toThrow(/not allowed/);
  });
});

describe('fetching a page', () => {
  let server: Server;
  let port: number;
  // Stands in for a public site: one made-up name that resolves to this test server.
  const policy = (): FetchPolicy => ({
    resolve: (host, done) => done(null, [{ address: host === 'site.test' ? '127.0.0.1' : '10.0.0.1', family: 4 }]),
    allowed: (a) => a === '127.0.0.1',
    ports: [String(port)],
  });

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/away') return void res.writeHead(302, { location: `http://internal.test:${port}/` }).end();
      if (req.url === '/file') return void res.writeHead(200, { 'content-type': 'application/zip' }).end('x');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<head><title>Fallback</title><meta content="Tom &amp; Jerry" property="og:title"><meta name="description" content="A show"></head>' + 'x'.repeat(2_000_000));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => void server.close());

  it('reads the title and description from the start of a large page', async () => {
    expect(await unfurl(`http://site.test:${port}/`, policy())).toEqual({
      url: `http://site.test:${port}/`, title: 'Tom & Jerry', description: 'A show', site: 'site.test',
    });
  });

  it('re-checks redirects and ignores non-HTML', async () => {
    await expect(fetchHtml(`http://site.test:${port}/away`, policy())).rejects.toThrow(/not allowed/);
    expect(await unfurl(`http://site.test:${port}/file`, policy())).toBeNull();
    expect(parsePreview('<p>no title</p>', 'x', new URL('http://a.example'))).toBeNull();
  });
});

describe('previews of a message', () => {
  it('serves members only, fetches posted links once and ignores code', async () => {
    const store = memoryChatStore();
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
    const m = await sendMessage(store, 'ann', { username: 'ann', displayName: 'Ann' }, 'angular~core', { text: 'see https://a.example/x. `https://b.example`' });
    const saved = new Map<string, { preview: null }>();
    const cache = { get: async (id: string) => saved.get(id), put: async (id: string) => void saved.set(id, { preview: null }) };
    const fetchPreview = vi.fn(async () => null);
    await messagePreviews(store, 'ann', 'angular~core', m.id, cache, fetchPreview);
    await messagePreviews(store, 'ann', 'angular~core', m.id, cache, fetchPreview);
    expect(fetchPreview.mock.calls).toEqual([['https://a.example/x']]);
    await expect(messagePreviews(store, 'eve', 'angular~core', m.id, cache, fetchPreview)).rejects.toMatchObject({ status: 403 });
    expect(linksIn('(https://c.example)')).toEqual(['https://c.example']);
  });
});
