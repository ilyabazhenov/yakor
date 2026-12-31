import { t, tag, tell } from '../i18n/index.ts';
import type { CertView, SourceProblem, Snapshot, ToolView, Unfit, Via } from '../shared/model.ts';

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

export const yes = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'yes');
export const waits = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'wait');
export const gone = (s: Snapshot): CertView | undefined => yes(s).find((c) => c.goneAt && !c.kept);
export const count = (t: ToolView, what: string): number => Object.values(t.pairs).filter((p) => p === what).length;

/** Откуда сертификат: подпись группы и подпись самого сертификата. */
export const groupName = (v: Via): string =>
  v.how === 'repo' ? v.name : t(v.how === 'file' ? 'ui.groupFile' : 'ui.groupFound');
export const origin = (v: Via): string =>
  v.how === 'repo'
    ? t('ui.originRepo', { repo: v.repo, host: v.host })
    : v.how === 'file'
      ? t('ui.originFile', { file: v.name })
      : t('ui.originFound');
/** «old.pem (срок закончился), a.cer (файл повреждён)». `more` — сколько ещё не показано. */
export function unfit(l: Unfit[], more = 0): string {
  const list = l.map((f) => t('log.file', { file: f.name, why: f.why }));
  return more > 0 ? t('log.more', { list, n: more }) : t('log.list', { list });
}

/** Замена узнаётся по имени без номера и года: «Root CA 2012» и «Root CA 2027». */
const stem = (n: string) => n.replace(/\bG?\d+\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase(); // prettier-ignore
export function replacement(s: Snapshot, c: CertView): string {
  const next = s.certs.find(
    (x) => x.fp !== c.fp && x.group === c.group && stem(tell(x.name)) === stem(tell(c.name)) && x.to > c.to,
  );
  if (next?.decision === 'yes') return t('home.nextYes', { cert: next.name });
  if (next?.decision === 'wait') return t('home.nextWait', { cert: next.name });
  return t('note.replace');
}

/** Что ответил репозиторий: коротко и что делать. */
export const problem = (code: SourceProblem): [short: string, help: string] => [
  t(`repo.${code}`),
  t(`repo.${code}Help`),
];
