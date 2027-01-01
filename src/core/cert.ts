import { createHash, X509Certificate } from 'node:crypto';
import { extensions, maySign, NAME_CONSTRAINTS } from './der.ts';
import { isFp, visible } from './text.ts';

/** Корневой сертификат, который прошёл все правила. `der` — ровно эти байты попадут в инструменты. */
export interface Root {
  fp: string;
  /** Пусто, если имени в сертификате нет. */
  name: string;
  from: string;
  to: string;
  der: Buffer;
  /** В самом корне ограничены имена сайтов. Java этого не соблюдает. */
  limited: boolean;
}

export type Refusal =
  | 'broken' // не разобрать
  | 'not-ca' // обычный сертификат, а не центр сертификации
  | 'not-root' // промежуточный: подписан другим
  | 'bad-signature'
  | 'weak-key' // короткий RSA
  | 'odd-key' // вид ключа не поддерживаем: он не слабый, а незнакомый, например постквантовый
  | 'expired'
  | 'not-yet';

export interface Read {
  roots: Root[];
  /** Почему часть сертификатов из файла не подошла. Имя показываем человеку. */
  refused: { name: string; why: Refusal; fp?: string }[];
  /** В файле есть или может быть закрытый ключ. Такой файл не разбираем совсем. */
  secret: boolean;
}

const KEY_FILE = /\.(p12|pfx|jks|keystore|bks|key|p8|ppk)$/i;
export const CERT_FILE = /\.(pem|crt|cer|der|cert|ca-bundle)$/i;
export const maybeSecret = (file: string): boolean => KEY_FILE.test(file);
export const MAX_FILE = 1024 * 1024;

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex').toUpperCase();

export function nameOf(x: X509Certificate, whose: 'subject' | 'issuer' = 'subject'): string {
  const s = x.toLegacyObject()[whose] as unknown as Record<string, string | string[] | undefined> | undefined;
  const pick = (k: string) => {
    const v = s?.[k];
    return Array.isArray(v) ? v.at(-1) : v;
  };
  return visible(pick('CN') ?? pick('O') ?? pick('OU') ?? '');
}

/** Кем сертификат назвался и для чего выдан. Всё это написал его автор, поэтому только показываем. */
export interface Face {
  name: string;
  /** Адрес сайта, если сертификат выдан сайту. */
  site: string;
  /** Кто подписал. Пусто, если подписал себя сам. */
  by: string;
  from: string;
  to: string;
}
const SERVER = '1.3.6.1.5.5.7.3.1';
export function faceOf(x: X509Certificate): Face {
  const name = nameOf(x);
  // Берём только похожее на адрес: иначе автор сертификата вписал бы в наше окно свою фразу.
  const sites = [...(x.subjectAltName ?? '').matchAll(/(?:^|, )DNS:([\w*.-]+)(?=,|$)/g)].map((m) => visible(m[1]!));
  // Адрес бывает и в личных сертификатах, и в сертификатах компьютеров: их выдают не для сервера.
  const forSite = !x.keyUsage || x.keyUsage.includes(SERVER);
  return {
    name,
    site: (forSite && (sites.find((s) => s === name) ?? sites[0])) || '',
    by: x.subject === x.issuer ? '' : nameOf(x, 'issuer'),
    from: new Date(x.validFrom).toISOString(),
    to: new Date(x.validTo).toISOString(),
  };
}

function badKey(x: X509Certificate): 'weak-key' | 'odd-key' | null {
  const k = x.publicKey;
  const d = k.asymmetricKeyDetails;
  if (k.asymmetricKeyType === 'rsa') return (d?.modulusLength ?? 0) >= 2048 ? null : 'weak-key';
  const known = ['prime256v1', 'secp384r1', 'secp521r1'].includes(d?.namedCurve ?? '');
  return k.asymmetricKeyType === 'ec' && known ? null : 'odd-key';
}

/** Годится ли сертификат в корневые. `null` — годится. */
export function refuse(x: X509Certificate, now: Date): Refusal | null {
  if (!x.ca || maySign(extensions(x.raw)) === false) return 'not-ca';
  if (x.subject !== x.issuer) return 'not-root';
  try {
    const key = badKey(x);
    if (key) return key;
    if (!x.verify(x.publicKey)) return 'bad-signature';
  } catch {
    return 'broken';
  }
  if (now > new Date(x.validTo)) return 'expired';
  if (now < new Date(x.validFrom)) return 'not-yet';
  return null;
}

function parse(part: string | Buffer): X509Certificate | null {
  try {
    return new X509Certificate(part);
  } catch {
    return null;
  }
}

/** Делит файл на отдельные сертификаты: в одном файле их бывает несколько, а `X509Certificate` видит только первый. */
export function split(body: Buffer): (X509Certificate | null)[] {
  const text = body.toString('latin1');
  const blocks = text.match(
    /-----BEGIN (?:TRUSTED |X509 )?CERTIFICATE-----[\s\S]*?-----END (?:TRUSTED |X509 )?CERTIFICATE-----/g,
  );
  if (blocks) return blocks.map((b) => parse(b.replace(/(BEGIN|END) (?:TRUSTED |X509 )/g, '$1 ')));
  return body[0] === 0x30 ? [parse(body)] : [];
}

const rootOf = (x: X509Certificate): Root => ({
  fp: sha256(x.raw),
  name: nameOf(x),
  from: new Date(x.validFrom).toISOString(),
  to: new Date(x.validTo).toISOString(),
  der: Buffer.from(x.raw),
  limited: extensions(x.raw).has(NAME_CONSTRAINTS),
});
/** Всё, что лежит в тексте PEM, без проверки: так узнаём то, что поставили раньше. */
export const rootsIn = (text: string): Root[] =>
  split(Buffer.from(text, 'latin1')).flatMap((x) => (x ? [rootOf(x)] : []));

export function readCerts(file: string, body: Buffer, now = new Date()): Read {
  const out: Read = { roots: [], refused: [], secret: false };
  if (maybeSecret(file) || body.includes('PRIVATE KEY')) return { ...out, secret: true };
  if (body.length > MAX_FILE) return { ...out, refused: [{ name: visible(file), why: 'broken' }] };
  for (const x of split(body)) {
    if (!x) {
      out.refused.push({ name: visible(file), why: 'broken' });
      continue;
    }
    const why = refuse(x, now);
    const fp = sha256(x.raw);
    if (why) out.refused.push({ name: nameOf(x), why, fp });
    else if (!out.roots.some((r) => r.fp === fp)) out.roots.push(rootOf(x));
  }
  return out;
}

/** Последняя проверка перед записью: байты те самые, с которыми согласился человек. */
export function sure(der: Buffer, fp: string): Buffer {
  if (!isFp(fp) || sha256(der) !== fp) throw new Error('Отпечаток сертификата не совпал с подтверждённым');
  return der;
}
export const fpOf = sha256;

export function pem(der: Uint8Array): string {
  const lines =
    Buffer.from(der)
      .toString('base64')
      .match(/.{1,64}/g) ?? [];
  // Заголовок собран из частей: в самом коде сертификатов быть не должно, за этим следит scripts/kit/leaks.mjs.
  const line = (w: string) => `-----${w} ${'CERTIFICATE'}-----`;
  return `${line('BEGIN')}\n${lines.join('\n')}\n${line('END')}\n`;
}
/** Отпечатки всех сертификатов в тексте PEM. */
export const fpsIn = (text: string): string[] =>
  split(Buffer.from(text, 'latin1')).flatMap((x) => (x ? [sha256(x.raw)] : []));
