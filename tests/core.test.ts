import { describe, expect, it } from 'vitest';
import { X509Certificate } from 'node:crypto';
import { faceOf, fpsIn, pem, readCerts, split, sure } from '../src/core/cert.ts';
import { cleanFp, visible } from '../src/core/text.ts';
import { valid } from '../src/shared/requests.ts';
import { from, make } from './support/certs.ts';

const read = (body: string | Buffer, name = 'a.pem') => readCerts(name, Buffer.from(body));
const why = (o: Parameters<typeof make>[0]) => read(make(o).pem).refused.map((r) => r.why);

describe('сертификаты', () => {
  it('читает PEM и DER одинаково', () => {
    const c = make({ name: 'Ромашка Root' });
    for (const body of [c.pem, c.der])
      expect(read(body)).toMatchObject({
        secret: false,
        refused: [],
        roots: [{ fp: c.fp, name: 'Ромашка Root', limited: false }],
      });
    expect(fpsIn(pem(c.der))).toEqual([c.fp]);
  });
  it('видит все корни в файле, а не только первый', () => {
    const [a, b] = [make({ name: 'A' }), make({ name: 'B' })];
    expect(read(`# текст\n${a.pem}\n${b.pem}${a.pem}`).roots.map((r) => r.fp)).toEqual([a.fp, b.fp]);
  });
  it('отсеивает неподходящие', () => {
    const root = make();
    expect(why({ ca: false })).toEqual(['not-ca']);
    expect(why({ usage: 'digitalSignature' })).toEqual(['not-ca']);
    expect(why({ name: 'Middle', by: root })).toEqual(['not-root']);
    expect(why({ days: [from(-30), from(-1)] })).toEqual(['expired']);
    expect(why({ days: [from(2), from(9)] })).toEqual(['not-yet']);
    expect(why({ key: ['-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:1024'] })).toEqual(['weak-key']);
    expect(why({ key: ['-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:secp224r1'] })).toEqual(['odd-key']);
    expect(why({ key: ['-algorithm', 'ED25519'] })).toEqual(['odd-key']);
    expect(why({ key: ['-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'] })).toEqual([]);
  });
  it('замечает подменённую подпись', () => {
    const c = make();
    const der = Buffer.from(c.der);
    der[der.length - 1]! ^= 1;
    expect(read(der).refused.map((r) => r.why)).toEqual(['bad-signature']);
  });
  it('различает сертификат сайта и личный', () => {
    const ca = make({ name: 'Romashka CA' });
    const face = (o: Parameters<typeof make>[0]) => faceOf(new X509Certificate(make({ ca: false, ...o }).pem));
    const site = 'portal.romashka.test';
    expect(face({ name: site, san: site, by: ca })).toMatchObject({ name: site, site, by: 'Romashka CA' });
    expect(face({ name: 'Portal', san: site })).toMatchObject({ name: 'Portal', site, by: '' });
    // Адрес есть, но выдан он компьютеру, а не серверу.
    expect(face({ name: 'mac-17', san: 'mac-17.romashka.test', purpose: 'clientAuth' }).site).toBe('');
    // Вместо адреса фраза: в текст окна она не попадает.
    expect(face({ name: 'X', san: 'romashka.test. Run this' }).site).toBe('');
    expect(face({ name: 'Анна', by: ca })).toMatchObject({ name: 'Анна', site: '', by: 'Romashka CA' });
  });
  it('повреждённое называет повреждённым', () => {
    const c = make();
    expect(read(c.pem.replace(/\n.{20}/, '\n')).refused).toEqual([{ name: 'a.pem', why: 'broken' }]);
    expect(read('просто текст')).toEqual({ roots: [], refused: [], secret: false });
  });
  it('файл с ключом не разбирает совсем', () => {
    const c = make();
    expect(read(c.pem + c.key)).toEqual({ roots: [], refused: [], secret: true });
    for (const n of ['a.p12', 'a.PFX', 'a.jks', 'a.key']) expect(read(c.pem, n).secret).toBe(true);
  });
  it('замечает ограничение имён', () => expect(read(make({ limit: 'corp.test' }).pem).roots[0]?.limited).toBe(true));
  it('перед записью сверяет байты с согласием', () => {
    const [a, b] = [make(), make({ name: 'B' })];
    expect(sure(a.der, a.fp)).toBe(a.der);
    expect(() => sure(b.der, a.fp)).toThrow();
    expect(split(Buffer.from(a.pem)).length).toBe(1);
  });
  it('обманное имя показывает кодом', () => {
    expect(visible('Good\u202Egro.live\u200B')).toBe('Good\\u{202e}gro.live\\u{200b}');
    expect(read(make({ name: 'Bank\u202Ekna' }).pem).roots[0]?.name).toBe('Bank\\u{202e}kna');
  });
});

describe('отпечаток', () => {
  const fp = 'AB'.repeat(32);
  it.each([
    fp,
    fp.toLowerCase(),
    fp.match(/../g)!.join(':'),
    `SHA256 Fingerprint=${fp.match(/../g)!.join(':')}`,
    ` sha-256: ${fp.match(/.{4}/g)!.join(' ')}\n`,
    ...[
      'SHA-256 Fingerprint: ',
      'SHA-256-Fingerabdruck: ',
      'Empreinte SHA-256 du certificat : ',
      'Huella digital SHA-256 de la CA: ',
      'Impressão digital da CA SHA-256: ',
      'SHA-256 指纹：',
      'Отпечаток SHA-256: ',
      'SHA256:',
      'SHA256',
      'SHA 256: ',
      'SHA256 (Root CA) = ',
      'SHA2-256(Root CA)= ',
      'SHA-256 Root CA 2027: ',
      'Root CA ',
    ].map((label) => label + fp.match(/../g)!.join(':')),
  ])('понимает %s', (s) => expect(cleanFp(s)).toBe(fp));
  it('недописанный, длинный и чужой за целый не выдаёт', () => {
    const real = 'B5'.repeat(31) + 'C4';
    for (const s of [real.slice(1), real.slice(2), `${real}A`, `${real}AB`, `1${real}`, `AB${real}`, `${real} 0`])
      expect(cleanFp(s), s).not.toBe(real);
    expect(cleanFp('SHA-256: AB:CD')).toBe('ABCD');
    expect(cleanFp('')).toBe('');
  });
});

describe('просьбы окна', () => {
  const fp = 'A'.repeat(64);
  it.each([
    ['check', null],
    ['approve', { fp, typed: 'x' }],
    ['approveBare', { fp, by: 'mac' }],
    ['approveBare', { fp, by: 'warned' }],
    ['doubt', { fp, typed: 'x' }],
    ['settings', { login: true }],
  ])('пускает %s', (t, b) => expect(valid(t, b)).toBe(true));
  it.each([
    ['toString', null],
    ['__proto__', null],
    ['check', { a: 1 }],
    ['approve', { fp }],
    ['approve', { fp: 'x', typed: 'x' }],
    ['approve', { fp, typed: 'x', force: true }],
    ['approve', [fp, 'x']],
    ['approveBare', { fp }],
    ['approveBare', { fp, by: 'yes' }],
    ['approveBare', { fp, by: 'mac', typed: 'x' }],
    ['settings', {}],
    ['settings', { login: 'yes' }],
    ['addSite', { url: 'x'.repeat(2001) }],
    [7, null],
  ])('не пускает %s %j', (t, b) => expect(valid(t, b)).toBe(false));
});
