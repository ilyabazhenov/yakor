import { expect, it } from 'vitest';
import { cleanFp, short, visible, isOurs } from '../src/core/text.ts';
import { masked, verdict } from '../src/renderer/verdict.ts';
import type { CertView, Decision } from '../src/shared/model.ts';

const cert = (fp: string, name: string, decision: Decision = 'wait') => ({ fp, name, decision }) as CertView;
const A = cert('A1'.repeat(32), 'Root CA 2027');
const B = cert('B2'.repeat(32), 'Root CA 2024');
const ask = (typed: string, c = A, all = [A, B]) => verdict(typed, c, all);

it('узнаёт, что ввели', () => {
  expect(ask('  ')).toEqual({ is: 'empty' });
  expect(ask('отпечаток')).toEqual({ is: 'junk' });
  expect(ask(A.fp)).toEqual({ is: 'same' });
  expect(ask(`SHA-256: ${A.fp.match(/../g)!.join(':').toLowerCase()}`)).toEqual({ is: 'same' });
  expect(ask('A1'.repeat(20))).toEqual({ is: 'sha1' });
  expect(ask(`${A.fp}00`)).toEqual({ is: 'long', n: 66 });
  expect(ask(B.fp)).toEqual({ is: 'other', cert: B });
  expect(ask('0'.repeat(64))).toEqual({ is: 'alarm', got: '0'.repeat(64), twin: false });
});
it('до конца ввода не говорит, верно ли начало', () => {
  for (let n = 1; n < 64; n++) expect(ask(A.fp.slice(0, n)), String(n)).toEqual(ask('0'.repeat(n)));
});
it('другой сертификат с тем же именем — тревога, а не подсказка', () => {
  for (const name of ['Root CA 2027', ' root  ca 2027 ', 'Ｒoot CA 2027'])
    expect(ask(B.fp, A, [A, cert(B.fp, name)])).toEqual({ is: 'alarm', got: B.fp, twin: true });
});
it('отпечаток из команды или файла самого Yakor не годится', () => {
  for (const x of [
    `sudo keytool -delete -cacerts -alias yakor-${A.fp.toLowerCase()}`,
    `sudo sed -i '' -e '/^# Yakor ${A.fp}/,/^-----END/d' cert.pem`,
    `# Yakor ${A.fp}`,
    `~/.yakor/certs/${A.fp.toLowerCase()}.pem`,
  ]) {
    expect(isOurs(x), x).toBe(true);
    expect(ask(x)).toEqual({ is: 'ours' });
  }
  expect(isOurs(`Fingerprint: ${A.fp}`)).toBe(false);
});
it('отпечаток в имени файла или сертификата сокращает: списанный оттуда прошёл бы сверку', () => {
  for (const x of [A.fp, A.fp.toLowerCase(), A.fp.match(/../g)!.join(':'), A.fp.match(/.{4}/g)!.join('_'), `${A.fp}FF`])
    expect(visible(`root-${x}.pem`), x).toMatch(/^root-a1:?a?…pem$|^root-a1a1…\.?pem$/i);
  // Хеш коммита и обычные имена остаются как есть.
  for (const x of ['a'.repeat(40), 'Meridian Root CA 2027', 'dead-beef.cafe.pem']) expect(short(x)).toBe(x);
});
it('каким бы ни был разделитель, показанное сверку не пройдёт', () => {
  const marks = [...' !"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~·•–—…«»\u00a0\u200b\u0301\n\t'];
  for (const m of marks)
    for (const size of [1, 2, 4]) {
      const x = A.fp.match(new RegExp(`.{${size}}`, 'g'))!.join(m);
      expect(cleanFp(short(`Root ${x}`)), JSON.stringify(m)).not.toBe(A.fp);
      expect(cleanFp(visible(x, 1000)), JSON.stringify(m)).not.toBe(A.fp);
    }
});
it('в показанной команде целиком виден только отпечаток принятого сертификата', () => {
  const yes = cert(B.fp, 'B', 'yes');
  expect(masked(`-alias yakor-${A.fp.toLowerCase()} -alias yakor-${B.fp.toLowerCase()}`, [A, yes])).toBe(
    `-alias yakor-a1a1… -alias yakor-${B.fp.toLowerCase()}`,
  );
  // Убранного в списке уже нет.
  expect(masked(`yakor-${A.fp}`, [])).toBe('yakor-A1A1…');
});
