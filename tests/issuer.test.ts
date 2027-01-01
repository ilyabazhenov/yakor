import { createServer, type RequestListener } from 'node:http';
import { createServer as secure } from 'node:https';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { Keychain } from '../src/platform/mac/keychain.ts';
import { IssuerSource, MOST } from '../src/sources/issuer.ts';
import { make } from './support/certs.ts';
import { Mac } from './support/mac.ts';

const open: { close: () => void; closeAllConnections: () => void }[] = [];
afterEach(() => open.splice(0).forEach((s) => (s.closeAllConnections(), s.close())));
const on = async (f: RequestListener): Promise<number> => {
  const s = createServer(f);
  open.push(s);
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return (s.address() as AddressInfo).port;
};
const never = new AbortController().signal;
const c = make({ name: 'Root' });
const local = new IssuerSource({ self: true, timeout: 400 });

describe('скачивание издателя', () => {
  it('берёт ответ как есть и ничего о себе не говорит', async () => {
    let seen: unknown;
    const port = await on((q, r) => {
      seen = { url: q.url, method: q.method, headers: Object.keys(q.headers).sort() };
      r.end(c.der);
    });
    const got = await local.get(`http://127.0.0.1:${port}/a%20b.crt`, never);
    expect(got).toEqual({ ok: true, body: c.der });
    expect(seen).toEqual({ url: '/a%20b.crt', method: 'GET', headers: ['connection', 'host'] });
  });
  it('по переадресации не идёт', async () => {
    let gone = false;
    const to = await on((_, r) => ((gone = true), r.end(c.der)));
    const port = await on((_, r) => r.writeHead(302, { location: `http://127.0.0.1:${to}/` }).end());
    expect(await local.get(`http://127.0.0.1:${port}/`, never)).toEqual({ ok: false, why: 'bad' });
    expect(gone).toBe(false);
  });
  it('ошибку, лишний размер, тишину и капли по байту обрывает', async () => {
    const get = async (f: RequestListener) => local.get(`http://127.0.0.1:${await on(f)}/`, never);
    expect(await get((_, r) => r.writeHead(404).end('no'))).toEqual({ ok: false, why: 'bad' });
    expect(await get((_, r) => r.end(Buffer.alloc(MOST + 1)))).toEqual({ ok: false, why: 'bad' });
    expect(await get(() => {})).toEqual({ ok: false, why: 'net' });
    const drip = await get((_, r) => {
      const t = setInterval(() => r.write('x'), 50);
      r.on('close', () => clearInterval(t));
    });
    expect(drip).toEqual({ ok: false, why: 'net' });
    expect(await local.get('http://127.0.0.1:1/', never)).toEqual({ ok: false, why: 'net' });
  });
  it('медленное чтение прокси не съедает время запроса', async () => {
    const port = await on((_, r) => r.end(c.der));
    const proxy = () => new Promise<Record<string, string>>((ok) => setTimeout(() => ok({}), 300));
    const got = await new IssuerSource({ self: true, timeout: 200, proxy }).get(`http://127.0.0.1:${port}/`, never);
    expect(got.ok).toBe(true);
  });
  it('отмена обрывает запрос сразу', async () => {
    const port = await on(() => {});
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 30);
    const at = Date.now();
    expect(await new IssuerSource({ self: true }).get(`http://127.0.0.1:${port}/`, stop.signal)).toEqual({
      ok: false,
      why: 'net',
    });
    expect(Date.now() - at).toBeLessThan(1000);
  });
  it('серверу с неизвестным корнем не верит', async () => {
    const leaf = make({ name: 'localhost', ca: false, san: 'localhost', by: c });
    const s = secure({ key: leaf.key, cert: leaf.pem }, (_, r) => r.end(c.der));
    open.push(s);
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    const { port } = s.address() as AddressInfo;
    expect(await local.get(`https://localhost:${port}/`, never)).toEqual({ ok: false, why: 'tls' });
  });
});

describe('куда ходить нельзя', () => {
  const strict = new IssuerSource();
  const mine = Object.values(networkInterfaces())
    .flatMap((l) => l ?? [])
    .map((a) => (a.family === 'IPv6' ? `[${a.address}]` : a.address));
  it.each([
    '127.0.0.1',
    '127.1',
    '2130706433',
    '0x7f.1',
    '0.0.0.0',
    '169.254.169.254',
    '[::]',
    '[::1]',
    '[::127.0.0.1]',
    '[::ffff:127.0.0.1]',
    '[::ffff:169.254.169.254]',
    '[64:ff9b::127.0.0.1]',
    '[64:ff9b::a9fe:a9fe]',
    '[fe80::1]',
    'localhost',
    'localhost.',
    'a.localhost',
    ...mine,
  ])('%s', async (host) => {
    expect(strict.allowed(`http://${host}:8080/a`)).toBe(false);
    expect(await strict.get(`http://${host}:8080/a`, never)).toEqual({ ok: false, why: 'net' });
  });
  it('внутренние адреса компании открыты', () => {
    const made = '10.20.0.8'; // leak-ok: выдуманный
    for (const host of [made, '192.0.2.7', '[2001:db8::1]', 'ca.test', 'pki'])
      expect(strict.allowed(`http://${host}/a`), host).toBe(true);
  });
  it('имя, которое ведёт на этот Mac, отвергает, даже если оно там не одно', async () => {
    let hit = false;
    const port = await on((_, r) => ((hit = true), r.end(c.der)));
    for (const list of [['127.0.0.1'], ['192.0.2.1', '127.0.0.1'], ['::ffff:127.0.0.1']]) {
      const ask = (_: string, done: (e: null, all: { address: string; family: number }[]) => void) =>
        done(
          null,
          list.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
        );
      const url = `http://ca.test:${port}/a`;
      expect(await new IssuerSource({ ask, timeout: 400 }).get(url, never)).toEqual({ ok: false, why: 'net' });
      expect(hit).toBe(false);
      if (list[0] === '127.0.0.1') expect((await new IssuerSource({ ask, self: true }).get(url, never)).ok).toBe(true);
      hit = false;
    }
  });
  // В Node 22 прокси из окружения ещё нет, а в Electron, где живёт движок, он есть.
  it.runIf(Number(process.versions.node.split('.')[0]) >= 24)(
    'ходит через прокси человека, даже если тот на этом Mac и записан без схемы',
    async () => {
      const seen: string[] = [];
      const port = await on((q, r) => (seen.push(q.url ?? ''), r.end(c.der)));
      for (const at of [`127.0.0.1:${port}`, `http://localhost:${port}`]) {
        const s = new IssuerSource({ proxy: () => Promise.resolve({ http_proxy: at, no_proxy: 'x.test' }) });
        expect((await s.get('http://ca.test/a.crt', never)).ok, at).toBe(true);
        expect(await s.get('http://169.254.169.254/a', never)).toEqual({ ok: false, why: 'net' });
      }
      expect(seen).toEqual(['http://ca.test/a.crt', 'http://ca.test/a.crt']);
    },
  );
});

it('из связок ключей читает всё и помечает корни macOS', async () => {
  const mac = new Mac();
  const mid = make({ name: 'Mid', by: c });
  mac.lying.push(mid.der);
  const all = await new Keychain(mac.run, 'macOS').all();
  expect(all.map(({ x, system }) => [x.subject, system])).toEqual([
    ['CN=Public A', true],
    ['CN=Public B', true],
    ['CN=Mid', false],
  ]);
  expect(mac.calls.every(([, what]) => what === 'find-certificate')).toBe(true);
});
