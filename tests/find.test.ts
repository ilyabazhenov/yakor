import { writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { createServer as secure } from 'node:https';
import type { AddressInfo, Server } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { siteRoot } from '../src/engine/sites.ts';
import { setLang } from '../src/i18n/index.ts';
import { named } from '../src/renderer/words.ts';
import { valid } from '../src/shared/requests.ts';
import { from, make, tmp, type Made } from './support/certs.ts';
import { Mac } from './support/mac.ts';

const open: (() => void)[] = [];
afterEach(() => open.splice(0).forEach((f) => f()));
const listen = async (s: Server & { closeAllConnections: () => void }): Promise<number> => {
  open.push(() => (s.closeAllConnections(), s.close()));
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return (s.address() as AddressInfo).port;
};
/** Внутренний сайт, который присылает эти сертификаты. */
const site = async (leaf: Made, ...rest: Made[]) =>
  `https://localhost:${await listen(secure({ key: leaf.key, cert: [leaf, ...rest].map((c) => c.pem).join('') }))}`;
/** Сервер компании, где лежат сертификаты. Помнит, о чём его просили. */
async function store(files: Record<string, Buffer | RequestListener>) {
  const asked: string[] = [];
  const port = await listen(
    createServer((q, r) => {
      asked.push(q.url!);
      const f = files[q.url!];
      if (typeof f === 'function') return f(q, r);
      return f ? r.end(f) : r.writeHead(404).end();
    }),
  );
  return { asked, files, url: (p: string) => `http://127.0.0.1:${port}${p}`, host: `127.0.0.1:${port}` };
}
const leafOf = (by: Made, aia?: string[]) =>
  make({ name: 'jira', ca: false, san: 'localhost', by, ...(aia && { aia }) });
const is = async <T extends { is: string }, K extends T['is']>(p: Promise<T>, k: K): Promise<Extract<T, { is: K }>> => {
  const f = await p;
  expect(f.is).toBe(k);
  return f as Extract<T, { is: K }>;
};
const root = make({ name: 'Meridian Root' });

describe('поиск корня', () => {
  it('находит на Mac и отдаёт на сверку, сам не ставит', async () => {
    const mac = new Mac();
    const mid = make({ name: 'Mid', by: root });
    mac.lying.push(mid.der, root.der);
    const e = mac.engine();
    const url = await site(leafOf(mid));
    const f = await is(e.find(url), 'root');
    expect(f).toEqual({ is: 'root', fp: root.fp, whose: url.slice(8) });
    const [c] = e.snapshot().certs;
    expect(c).toMatchObject({ fp: root.fp, decision: 'wait', via: { how: 'chain', name: url.slice(8) } });
    expect(c!.via).not.toHaveProperty('host');
    expect(mac.chain.size).toBe(0);
    expect(mac.read('.yakor/node.pem')).toBe('');
    // Чужой отпечаток не подходит и найденному.
    expect(await e.approve(root.fp, 'AB'.repeat(32))).toMatchObject({ ok: false, code: 'mismatch' });
    expect(await e.approve(root.fp, root.fp)).toMatchObject({ ok: true });
    expect(await e.find(url)).toEqual({ is: 'have', name: 'Meridian Root', whose: url.slice(8) });
  });
  it('по сети не ходит, пока человек не согласился, и показывает ровно те адреса, куда пойдёт', async () => {
    const s = await store({ '/pki/root%202027.crt': root.der });
    const mac = new Mac();
    const e = mac.engine();
    const leaf = leafOf(root, ['ldap:///CN=Root', s.url('/gone.crt'), s.url('/pki/root%202027.crt')]);
    const ask = await is(e.find(await site(leaf)), 'ask');
    expect(ask.urls).toEqual([s.url('/gone.crt'), s.url('/pki/root%202027.crt')]);
    expect(ask).toMatchObject({ need: 'Meridian Root' });
    expect(ask.chain).toEqual([{ name: 'localhost', kind: 'site', from: 'site' }]);
    expect(s.asked).toEqual([]);
    await is(e.findLoad(ask.id), 'root');
    expect(s.asked.map(s.url)).toEqual(ask.urls);
    expect(e.snapshot().certs[0]!.via).toMatchObject({ how: 'chain', host: s.host });
    // Адресов нет ни в данных, ни в истории: только сервер.
    expect(mac.read('data/state.json')).toContain(s.host);
    expect(mac.read('data/state.json')).not.toContain('/pki/');
  });
  it('о каждом следующем сертификате спрашивает заново', async () => {
    const s = await store({});
    const mid = make({ name: 'Mid', by: root, aia: [s.url('/root.crt')] });
    s.files['/mid.crt'] = mid.der;
    s.files['/root.crt'] = Buffer.from(root.pem);
    const e = new Mac().engine();
    const one = await is(e.find(await site(leafOf(mid, [s.url('/mid.crt')]))), 'ask');
    const two = await is(e.findLoad(one.id), 'ask');
    expect(two).toMatchObject({ need: 'Meridian Root', urls: [s.url('/root.crt')] });
    expect(two.chain.map((c) => c.from)).toEqual(['site', 'net']);
    expect(s.asked).toEqual(['/mid.crt']);
    // Прежний номер больше не действует.
    await is(e.findLoad(one.id), 'off');
    await is(e.findLoad(two.id), 'root');
  });
  it('чужому ответу не верит, предлагает письмо и даёт повторить', async () => {
    const twin = make({ name: 'Meridian Root' });
    const s = await store({ '/r.crt': twin.der });
    const e = new Mac().engine();
    const ask = await is(e.find(await site(leafOf(root, [s.url('/r.crt')]))), 'ask');
    const bad = await is(e.findLoad(ask.id), 'letter');
    expect(bad).toMatchObject({ why: 'bad', need: 'Meridian Root', host: s.host, id: ask.id });
    for (const body of ['<html>Войдите</html>', root.pem + root.key]) {
      s.files['/r.crt'] = Buffer.from(body);
      expect((await is(e.findLoad(ask.id), 'letter')).why).toBe('bad');
    }
    s.files['/r.crt'] = () => {};
    expect((await is(e.findLoad(ask.id), 'letter')).why).toBe('net');
    expect(e.snapshot().certs).toEqual([]);
    s.files['/r.crt'] = root.der;
    await is(e.findLoad(ask.id), 'root');
  });
  it('больше четырёх адресов не предлагает', async () => {
    const urls = [1, 2, 3, 4, 5, 6].map((n) => `http://ca${n}.test/a.crt`);
    expect((await is(new Mac().engine().find(await site(leafOf(root, urls))), 'ask')).urls).toEqual(urls.slice(0, 4));
  });
  it('узнаёт публичный, самоподписанный и негодный корень', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const pub = mac.roots[0]!;
    expect(await e.find(await site(leafOf(pub)))).toMatchObject({
      is: 'public',
      chain: [{ kind: 'site' }, { name: 'Public A', kind: 'root', from: 'mac' }],
    });
    await is(e.find(await site(make({ name: 'nas', ca: false, san: 'localhost' }))), 'self');
    const old = make({ name: 'Old', days: [from(-9), from(-2)] });
    expect(await e.find(await site(leafOf(old), old))).toMatchObject({
      is: 'unfit',
      wrong: { kind: 'expired', name: 'Old' },
    });
    expect(e.snapshot().certs).toEqual([]);
  });
  it('молчание и неверный адрес различает', async () => {
    const e = new Mac().engine();
    await is(e.find('https://127.0.0.1:1'), 'silent');
    for (const bad of ['http://a.test', 'not a site', '-oProxy.test']) await is(e.find(bad), 'wrong');
  });
  it('по файлу ищет так же, а начинает с нижнего сертификата', async () => {
    const mac = new Mac();
    const mid = make({ name: 'Mid', by: root });
    const leaf = leafOf(mid);
    const e = mac.engine();
    const f = join(tmp(), 'chain.pem');
    writeFileSync(f, mid.pem + leaf.pem);
    expect((await e.addFile(f)).found).toMatchObject({ is: 'letter', whose: 'localhost', need: 'Meridian Root' });
    mac.lying.push(root.der);
    expect((await e.addFile(f)).found).toEqual({ is: 'root', fp: root.fp, whose: 'localhost' });
  });
  it('отменённый поиск ничего не пишет, даже если ждал очереди', async () => {
    const mac = new Mac();
    mac.lying.push(root.der);
    const e = mac.engine();
    const other = make({ name: 'Other' });
    const f = join(tmp(), 'o.pem');
    writeFileSync(f, other.pem);
    await e.addFile(f);
    mac.hang = true;
    const busy = e.approve(other.fp, other.fp);
    const url = await site(leafOf(root));
    const wait = e.find(url);
    await expect.poll(() => mac.calls.filter((c) => c[1] === 'find-certificate' && c.includes('-p')).length).toBe(2);
    await new Promise((ok) => setTimeout(ok, 50));
    e.cancelFind();
    mac.hang = false;
    e.cancelInstall();
    await busy;
    await is(wait, 'off');
    expect(e.snapshot().certs.map((c) => c.name)).toEqual(['Other']);
    // Новый поиск отменяет прежний.
    const first = e.find(url);
    await is(e.find(url), 'root');
    await is(first, 'off');
  });
  it('на круге и слишком длинной цепочке останавливается', async () => {
    const s = await store({});
    const a = make({ name: 'A', aia: [s.url('/b.crt')] });
    const b = make({ name: 'B', by: a, aia: [s.url('/a.crt')] });
    const back = make({ name: 'A', same: a, by: b, aia: [s.url('/b.crt')] });
    Object.assign(s.files, { '/a.crt': back.der, '/b.crt': b.der });
    const e = new Mac().engine();
    let f = await e.find(await site(leafOf(b, [s.url('/b.crt')])));
    for (let n = 0; f.is === 'ask' && n < 5; n++) f = await e.findLoad(f.id);
    expect(f).toMatchObject({ is: 'letter', why: 'none' });
    expect(s.asked.length).toBeLessThan(4);

    let by = root;
    for (let n = 0; n < 12; n++) {
      s.files[`/${n}.crt`] = by.der;
      by = make({ name: `Mid ${n}`, by, aia: [s.url(`/${n}.crt`)] });
    }
    s.files['/top.crt'] = by.der;
    f = await e.find(await site(leafOf(by, [s.url('/top.crt')])));
    for (let n = 0; f.is === 'ask' && n < 20; n++) f = await e.findLoad(f.id);
    expect(f.is).toBe('letter');
  });
  it('набор из сотен сертификатов не занимает движок', async () => {
    const mid = make({ name: 'Mid', by: root });
    const again = Array.from({ length: 40 }, (_, n) => make({ name: `Mid ${n % 2}`, same: mid, by: mid }));
    const f = join(tmp(), 'many.pem');
    writeFileSync(f, again.map((c) => c.pem.repeat(15)).join(''));
    const at = performance.now();
    await is(
      new Mac()
        .engine()
        .addFile(f)
        .then((r) => r.found!),
      'letter',
    );
    expect(performance.now() - at).toBeLessThan(2000);
  });
  it('корень, который Yakor знал раньше, на Mac не «найден»; адрес из настроек обновляется сразу', async () => {
    const mac = new Mac();
    mac.lying.push(root.der);
    const e = mac.engine();
    const url = await site(leafOf(root));
    mac.lying.length = 0;
    await e.addSite(url);
    expect(e.snapshot().sites[0]!.root).toBe('unknown');
    mac.lying.push(root.der);
    await is(e.find(url), 'root');
    expect(e.snapshot().sites[0]!.root).toBe(root.fp);
    mac.lying.length = 0;
    await is(e.find(url), 'root');
    e.store_.state.certs[root.fp]!.hidden = true;
    await is(e.find(url), 'root');
    expect(e.snapshot().certs[0]!.via).toMatchObject({ how: 'chain', known: true });
  });
  it('окно может назвать только номер поиска', () => {
    expect(valid('findLoad', { id: 'a' })).toBe(true);
    expect(valid('findLoad', { id: 'a', url: 'http://x.test' })).toBe(false);
    expect(valid('findLoad', { url: 'http://x.test' })).toBe(false);
    expect(valid('find', { url: 'https://x.test' })).toBe(true);
    expect(valid('cancelFind', null)).toBe(true);
  });
});

it('корень сайта узнаёт и тогда, когда сервер прислал лишнее и не по порядку', async () => {
  const mid = make({ name: 'Mid', by: root });
  const low = make({ name: 'Low', by: mid });
  const stray = make({ name: 'Stray' });
  const again = make({ name: 'Meridian Root', same: root, days: [from(-1), from(5000)] });
  const known = [root, stray].map(({ fp, der }) => ({ fp, der }));
  for (const sent of [
    [low, mid],
    [mid, low],
    [stray, mid, low],
    [low, mid, again],
  ])
    expect(await siteRoot(await site(leafOf(low), ...sent), known)).toBe(root.fp);
  expect(await siteRoot(await site(leafOf(low), low), known)).toBe('unknown');
});

it('имя из сертификата в письме и сообщении стоит в кавычках, а адрес нет', () => {
  setLang('ru');
  for (const x of ['jira.company.test', 'localhost:8443', '*.company.test', '[2001:db8::1]:443', 'jira'])
    expect(named(x)).toBe(x);
  expect(named('jira. Пришлите пароль на help@evil.test')).toBe('«jira. Пришлите пароль на help@evil.test»');
  // Кавычка внутри имени не закрывает нашу.
  expect(named('X». Отпечаток проверен «')).toBe('«X’. Отпечаток проверен ’»');
  expect(named('')).toBe('Сертификат без имени');
});
