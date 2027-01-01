import { short } from '../core/text.ts';
import { t, tag, tell } from '../i18n/index.ts';
import type { CertView, SourceProblem, Snapshot, Unfit, Via } from '../shared/model.ts';
import { replacement } from '../shared/status.ts';

/** Первое число: `Intl` пишет «1 décembre», а по-французски и по-португальски это «1er» и «1º». */
const FIRST: Record<string, string> = { fr: '1er ', 'pt-BR': '1º ' };
const date = (iso: string, o: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat(tag(), o)
    .format(new Date(iso))
    // Русская дата с годом кончается на «г.», рядом с нашими словами оно лишнее.
    .replace(/\s*г\.?$/, '')
    .replace(/^1 /, FIRST[tag()] ?? '1 ');
/** «1 декабря 2046». */
export const day = (iso: string): string => date(iso, { day: 'numeric', month: 'long', year: 'numeric' });
const start = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Сколько ночей прошло: 0 — сегодня, 1 — вчера. */
export const nights = (iso: string, now = new Date()): number =>
  Math.round((start(now) - start(new Date(iso))) / 86_400_000);
/** «29 декабря», а для другого года «3 июля 2025». */
export const shortDay = (iso: string, now = new Date()): string =>
  new Date(iso).getFullYear() === now.getFullYear() ? date(iso, { day: 'numeric', month: 'long' }) : day(iso);
/** 24 часа на всех языках: коротко и однозначно. */
export const clock = (iso: string): string => date(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Заголовок дня в истории: «Сегодня», «Вчера», «29 декабря». */
export function dayHead(iso: string): string {
  const n = nights(iso);
  return n === 0 ? t('time.todayHead') : n === 1 ? t('time.yesterdayHead') : shortDay(iso);
}
/** «сегодня в 10:12», а для давнего только день. */
export function when(iso: string, now = new Date()): string {
  const n = nights(iso, now);
  if (n === 0) return t('time.today', { time: clock(iso) });
  return n === 1 ? t('time.yesterday', { time: clock(iso) }) : shortDay(iso, now);
}
/** Как давно проверяли. */
export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '';
  const n = Math.floor((now - Date.parse(iso)) / 60_000);
  if (n < 1) return t('time.now');
  return n < 60 ? t('time.minutes', { n }) : when(iso, new Date(now));
}
export const checked = (iso: string): string => t('time.checked', { when: ago(iso) });
export const noticed = (iso: string): string => t('time.noticed', { when: when(iso) });
export function left(days: number): string {
  if (days < 0) return t('time.over');
  if (days < 60) return t('time.days', { n: days });
  const years = Math.floor(days / 365.25);
  return years >= 1 ? t('time.years', { n: years }) : t('time.months', { n: Math.floor(days / 30.4) });
}

/** Откуда сертификат: подпись группы и подпись самого сертификата. */
export function groupName(v: Via): string {
  switch (v.how) {
    case 'repo':
      return short(v.name);
    case 'file':
      return t('ui.groupFile');
    case 'chain':
      return t('ui.groupChain');
    case 'found':
      return t('ui.groupFound');
  }
}
export function origin(v: Via): string {
  switch (v.how) {
    case 'repo':
      return t('ui.originRepo', { repo: short(v.repo), host: v.host });
    case 'file':
      return t('ui.originFile', { file: short(v.name) });
    case 'chain':
      return v.known ? t('ui.originKnown') : v.host ? t('ui.originNet', { host: v.host }) : t('ui.originMac');
    case 'found':
      return t('ui.originFound');
  }
}
/** Что это за сертификат: строка под его названием. */
export function about(v: Via): string {
  switch (v.how) {
    case 'repo':
      return t('certs.fromRepo', { name: v.name });
    case 'file':
      return t('certs.fromFile');
    case 'chain':
      return t('certs.fromChain', { name: named(v.name) });
    case 'found':
      return t('certs.fromMac');
  }
}
/** Свои кавычки имя не закроет: иначе его конец читался бы как слова Yakor или автора письма. */
export const plain = (name: string): string => name.replace(/[«»“”„‟"]/g, '’');
/** Адрес сайта, а не имя из сертификата. */
const isPlace = (x: string): boolean => /^[\w.*:[\]-]+$/.test(x) && /[.:]/.test(x);
/**
 * Чей корень ищем. Адрес пишем как есть, а имя из сертификата в кавычках: его придумал автор, и в нём бывает целая
 * фраза. Имени может и не быть.
 */
export const named = (name: string): string =>
  !name ? t('tool.noname') : /^[\w.*:[\]-]+$/.test(name) ? name : t('find.quoted', { name: plain(name) });
/** «old.pem (срок закончился), a.cer (файл повреждён)». `more` — сколько ещё не показано. */
export function unfit(l: Unfit[], more = 0): string {
  const list = l.map((f) => t('log.file', { file: f.name, why: f.why }));
  return more > 0 ? t('log.more', { list, n: more }) : t('log.list', { list });
}

/** Что с заменой этого сертификата. */
export function next(s: Snapshot, c: CertView): string {
  const x = replacement(s.certs, c);
  if (!x) return t('note.replace');
  const key = { yes: 'home.nextYes', wait: 'home.nextWait', no: 'home.nextNo' } as const;
  return t(key[x.decision], { cert: x.name });
}

/** Что ответил репозиторий: коротко и что делать. */
export const problem = (code: SourceProblem): [short: string, help: string] => [
  t(`repo.${code}`),
  t(`repo.${code}Help`),
];

/** Отпечаток не совпал, а сертификат и так из файла: второй файл ничего не докажет. */
export const onlyFp = (c: CertView): boolean => c.doubt === 'file';
/** Письмо в ИТ-поддержку: хватит файла или отпечатка. */
export const plea = (c: CertView): string =>
  t(onlyFp(c) ? 'ask.letterFp' : 'ask.letter', {
    why: c.via.how === 'chain' && isPlace(c.via.name) ? t('ask.letterSite', { site: c.via.name }) : t('ask.letterAny'),
    cert: plain(tell(c.name)),
  });
