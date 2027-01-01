import type { X509Certificate } from 'node:crypto';
import { extensions, maySign } from './der.ts';
import { short } from './text.ts';

/** Откуда взяли сертификат: прислал сайт, лежит в файле, знает Yakor, нашёлся на Mac, скачали. */
export type From = 'site' | 'file' | 'yakor' | 'mac' | 'net';
export interface Link {
  x: X509Certificate;
  from: From;
  /** С какого сервера скачан. */
  host?: string | undefined;
}

/** Столько чужих сертификатов берём за раз: каждая проверка подписи стоит времени, а настоящая цепочка коротка. */
export const MOST = 20;
/** Длиннее цепочек в жизни не бывает, а чужая не должна занять нас надолго. */
const DEEPEST = 8;

/** Подписал сам себя. Имя в сертификате пишет автор, поэтому проверяем и подпись. */
export function own(x: X509Certificate): boolean {
  try {
    return x.subject === x.issuer && x.verify(x.publicKey);
  } catch {
    return false;
  }
}

/** Выдал ли один сертификат другой. У двух центров с одним именем ключи разные, поэтому решает подпись. */
export function issued(by: X509Certificate, child: X509Certificate): boolean {
  try {
    return by.ca && maySign(extensions(by.raw)) !== false && child.checkIssued(by) && child.verify(by.publicKey);
  } catch {
    // Ключ незнакомого вида: подпись проверить нечем.
    return false;
  }
}

/** Кто мог выдать сертификат. Сначала действующие, среди них корневые, затем те, чей срок дольше. */
export function issuers(child: X509Certificate, pool: Link[], now = new Date()): Link[] {
  const order = ({ x }: Link) => [now > new Date(x.validTo) ? 1 : 0, own(x) ? 0 : 1, -Date.parse(x.validTo)];
  return pool
    .filter(({ x }) => x.fingerprint256 !== child.fingerprint256 && issued(x, child))
    .map((l) => ({ l, k: order(l) }))
    .sort((a, b) => a.k[0]! - b.k[0]! || a.k[1]! - b.k[1]! || a.k[2]! - b.k[2]!)
    .map(({ l }) => l);
}

/**
 * Путь вверх от сертификата: каждый следующий выдал предыдущий. Порядку, в каком их прислал сервер, не верим: в нём
 * бывают лишние. Последний либо корневой, либо тот, чьего издателя нет под рукой.
 */
export function climb(start: Link, pool: Link[], now = new Date()): Link[] {
  const seen = new Set<string>();
  let best: Link[] = [];
  const go = (path: Link[]): Link[] | null => {
    const { x } = path.at(-1)!;
    if (own(x)) return path;
    seen.add(x.fingerprint256);
    if (path.length <= DEEPEST)
      for (const l of issuers(x, pool, now)) {
        if (seen.has(l.x.fingerprint256)) continue;
        const done = go([...path, l]);
        if (done) return done;
      }
    // Первый тупик — лучшая догадка, чего не хватает: до него шли по самым подходящим.
    if (!best.length) best = path;
    return null;
  };
  return go([start]) ?? best;
}

/** Сертификат, с которого начинать: тот, что не выдавал остальных. */
export const lowest = (all: X509Certificate[]): X509Certificate | undefined =>
  all.find((x) => !all.some((y) => y !== x && issued(x, y))) ?? all[0];

/** Человек читает адрес целиком, прежде чем согласиться. Такой длинный он не прочтёт. */
const LONGEST = 300;
/** Годится ли адрес, который написал автор сертификата. Возвращает ровно то, что покажем и куда пойдём. */
export function place(raw: string): string | null {
  let u: URL;
  let plain: string;
  try {
    u = new URL(raw);
    plain = decodeURIComponent(u.href);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  if (u.href.includes('?') || u.href.includes('#') || u.href.length > LONGEST) return null;
  // В адресе бывает отпечаток корня: списанный отсюда, он прошёл бы сверку. Сокращённый адрес — уже другой адрес.
  return short(u.href) === u.href && short(plain) === plain ? u.href : null;
}

/** Где, по словам самого сертификата, лежит сертификат его издателя. */
export function places(x: X509Certificate): string[] {
  const out = new Set<string>();
  for (const line of (x.infoAccess ?? '').split('\n')) {
    const raw = /^CA Issuers - URI:(.*)$/.exec(line)?.[1];
    if (!raw) continue;
    try {
      // Значение со знаками, которые можно спутать с разметкой, Node пишет строкой JSON.
      const url = place(raw.startsWith('"') ? (JSON.parse(raw) as string) : raw);
      if (url) out.add(url);
    } catch {
      /* не адрес */
    }
  }
  return [...out];
}
