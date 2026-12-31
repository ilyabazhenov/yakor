/** Слова на языке человека. Берут окно и main; движку хватает `say.ts`. */
import type { Lang } from '../shared/langs.ts';
import { de } from './de.ts';
import { en } from './en.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { pt } from './pt.ts';
import { ru } from './ru.ts';
import { say, type Key, type Label, type Say, type Value, type Values } from './say.ts';
import { zh } from './zh.ts';

export type { Label };
export type Phrase = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export type Words = Record<Key, Phrase>;

export const DICTS: Record<Lang, Words> = { de, en, es, fr, pt, ru, zh };
/** Метка языка для дат, форм числа, `<html lang>` и чтения вслух. */
const TAGS: Record<Lang, string> = { de: 'de', en: 'en', es: 'es', fr: 'fr', pt: 'pt-BR', ru: 'ru', zh: 'zh-Hans' };

let now: Lang = 'en';
/** Язык у страницы один. Меняем до перерисовки, чтобы экран не собрался из двух языков. */
export const setLang = (l: Lang): void => {
  now = l;
};
export const tag = (): string => TAGS[now];

const rules = new Map<Lang, Intl.PluralRules>();
function form(p: Phrase, n: unknown, lang: Lang): string {
  if (typeof p === 'string') return p;
  let r = rules.get(lang);
  if (!r) rules.set(lang, (r = new Intl.PluralRules(TAGS[lang])));
  return p[r.select(Number(n))] ?? p.other ?? p.many ?? '';
}
const isSay = (v: unknown): v is Say => typeof v === 'object' && v !== null && typeof (v as Say).k === 'string';

/**
 * Историю могла записать другая версия Yakor, поэтому незнакомый ключ и испорченная запись окно не роняют.
 * Подстановка идёт в один проход: `{n}` в имени сертификата остаётся буквами.
 */
export function tellIn(lang: Lang, x: Label | undefined): string {
  if (typeof x === 'string') return x;
  if (!x) return '';
  const words = DICTS[lang];
  if (!isSay(x) || !Object.hasOwn(words, x.k)) return words.unknown as string;
  const v = x.v ?? {};
  const list = (l: readonly Label[], glue: Key) => l.map((y) => tellIn(lang, y)).join(words[glue] as string);
  if (x.k === '$stop') return Array.isArray(v.all) ? list(v.all as Label[], '$stop') : '';
  return form(words[x.k], v.n, lang).replace(/\{(\w+)\}/g, (_, name: string) => {
    const y: Value | undefined = Object.hasOwn(v, name) ? v[name] : undefined;
    return Array.isArray(y)
      ? list(y as Label[], '$list')
      : typeof y === 'number'
        ? String(y)
        : tellIn(lang, y as Label);
  });
}
export const tell = (x: Label | undefined): string => tellIn(now, x);
export const t = <K extends Key>(k: K, ...v: Values<K>): string => tellIn(now, say(k, ...v));
