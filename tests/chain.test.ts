import { X509Certificate } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { climb, issued, lowest, own, place, places, type Link } from '../src/core/chain.ts';
import { from, make, type Made } from './support/certs.ts';

const x = (m: Made) => new X509Certificate(m.pem);
const link = (m: Made): Link => ({ x: x(m), from: 'site' });
const names = (l: Link[]) => l.map((c) => c.x.subject.replace('CN=', ''));
const root = make({ name: 'Root' });
const mid = make({ name: 'Mid', by: root });
const low = make({ name: 'Low', by: mid });
const site = make({ name: 'site.test', ca: false, san: 'site.test', by: low });
const up = (start: Made, ...pool: Made[]) => names(climb(link(start), pool.map(link)));

describe('цепочка', () => {
  it('доходит до корня при любом порядке и лишних сертификатах', () => {
    const stray = make({ name: 'Stray' });
    for (const pool of [
      [low, mid, root],
      [root, mid, low],
      [stray, root, low, stray, mid],
    ])
      expect(up(site, ...pool)).toEqual(['site.test', 'Low', 'Mid', 'Root']);
  });
  it('останавливается там, где издателя нет', () => {
    expect(up(site, low, root)).toEqual(['site.test', 'Low']);
    expect(up(site)).toEqual(['site.test']);
    expect(up(root)).toEqual(['Root']);
  });
  it('из двух корней с одним именем берёт того, чья подпись сошлась', () => {
    const twin = make({ name: 'Root' });
    const way = climb(link(mid), [link(twin), link(root)]);
    expect(way.at(-1)!.x.fingerprint256).toBe(x(root).fingerprint256);
    expect(issued(x(twin), x(mid))).toBe(false);
  });
  it('без номеров ключей поддельный корень с тем же именем выдаёт только подпись', () => {
    const real = make({ name: 'Old Root', plain: true });
    const twin = make({ name: 'Old Root', plain: true });
    const child = make({ name: 'Old Mid', by: real, plain: true });
    // По имени подходит и чужой: значит, решает именно подпись.
    expect(x(child).checkIssued(x(twin))).toBe(true);
    expect(issued(x(twin), x(child))).toBe(false);
    expect(issued(x(real), x(child))).toBe(true);
    expect(up(child, twin)).toEqual(['Old Mid']);
    expect(climb(link(child), [link(twin), link(real)]).at(-1)!.x.fingerprint256).toBe(x(real).fingerprint256);
  });
  it('из перевыпущенных берёт действующий с самым поздним сроком', () => {
    const old = make({ name: 'Root', same: root, days: [from(-900), from(-1)] });
    const late = make({ name: 'Root', same: root, days: [from(-2), from(4000)] });
    for (const pool of [
      [old, root, late],
      [late, root, old],
    ])
      expect(climb(link(mid), pool.map(link)).at(-1)!.x.fingerprint256).toBe(x(late).fingerprint256);
  });
  it('при перекрёстной подписи выбирает путь, который кончается корнем', () => {
    const other = make({ name: 'Other' });
    const cross = make({ name: 'Root', same: root, by: other, days: [from(-2), from(5000)] });
    expect(up(mid, cross)).toEqual(['Mid', 'Root']);
    expect(up(mid, cross, root)).toEqual(['Mid', 'Root']);
    expect(own(climb(link(mid), [link(cross), link(root)]).at(-1)!.x)).toBe(true);
    expect(up(mid, cross, other)).toEqual(['Mid', 'Root', 'Other']);
  });
  it('по кругу не ходит', () => {
    const a = make({ name: 'A' });
    const b = make({ name: 'B', by: a });
    const loop = make({ name: 'A', same: a, by: b });
    expect(up(b, loop)).toEqual(['B', 'A']);
  });
  it('обычный сертификат издателем не считает, даже если ему разрешено подписывать', () => {
    const fake = make({ name: 'Fake', ca: false, usage: 'keyCertSign,digitalSignature' });
    const child = make({ name: 'child.test', ca: false, san: 'child.test', by: fake });
    expect(x(child).verify(x(fake).publicKey)).toBe(true);
    expect(up(child, fake)).toEqual(['child.test']);
  });
  it('начинает с того, кто никого не выдавал', () => {
    expect(lowest([root, mid, site, low].map(x))!.subject).toBe('CN=site.test');
    expect(lowest([])).toBeUndefined();
  });
});

describe('адреса издателя', () => {
  const fp = 'AB'.repeat(32);
  it('берёт только http и https, без пароля, параметров и отпечатков', () => {
    for (const bad of [
      'ldap:///CN=Root?cACertificate?base',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'http://me:pass@ca.test/a.crt', // leak-ok
      'http://me@ca.test/a.crt',
      'http://ca.test/reboot?now=1',
      'http://ca.test/a.crt?',
      'http://ca.test/a.crt#x',
      `http://ca.test/${'long/'.repeat(70)}a.crt`,
      `http://ca.test/${fp}.crt`,
      `http://ca.test/${fp.match(/../g)!.join('/')}/a.crt`,
      `http://ca.test/${fp.match(/../g)!.join('%2C')}`,
      `http://ca.test/${[...fp].map((c) => `%${c.charCodeAt(0).toString(16)}`).join('')}`,
      'http://ca.test/%E0%A4%A',
      'ca.test/a.crt',
      '',
    ])
      expect(place(bad), bad).toBeNull();
    expect(place('http://ca.test:9080/aia/cert')).toBe('http://ca.test:9080/aia/cert');
    expect(place('http://ca.test/Root%20CA(3).crt')).toBe('http://ca.test/Root%20CA(3).crt');
    // Отпечаток SHA-1 в имени файла — обычное дело, сверку он не пройдёт.
    expect(place(`http://ca.test/${'ab'.repeat(20)}.crt`)).not.toBeNull();
    // Домен из похожих букв показываем таким, какой он на самом деле.
    expect(place('http://са.test/a.crt')).toMatch(/^http:\/\/xn--/);
  });
  it('достаёт адреса из сертификата по порядку и без повторов', () => {
    const c = make({
      by: root,
      aia: ['ldap:///CN=Root', 'http://ca.test/a.crt', 'http://ca.test/a.crt', 'https://pki.test/b.crt'],
    });
    expect(places(x(c))).toEqual(['http://ca.test/a.crt', 'https://pki.test/b.crt']);
    expect(places(x(root))).toEqual([]);
  });
});
