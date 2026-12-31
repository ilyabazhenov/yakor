import { certsN, plural } from '../core/text.ts';
import type { CertView, SourceProblem, Snapshot, ToolView } from '../shared/model.ts';

export { certsN, plural };
export const cap = (t: string): string => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

/** «1 декабря 2046». */
export const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
const start = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** «сегодня», «вчера», «29 декабря», «3 июля 2025». */
export function dayWord(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const n = Math.round((start(now) - start(d)) / 86_400_000);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'вчера';
  if (d.getFullYear() !== now.getFullYear()) return day(iso);
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'long' });
}
export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
/** «сегодня в 10:12», а для давнего только день. */
export function when(iso: string, now = new Date()): string {
  const w = dayWord(iso, now);
  return w === 'сегодня' || w === 'вчера' ? `${w} в ${clock(iso)}` : w;
}
/** Как давно проверяли. */
export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '';
  const m = Math.floor((now - Date.parse(iso)) / 60_000);
  if (m < 1) return 'только что';
  if (m < 60) return `${m} ${plural(m, 'минуту', 'минуты', 'минут')} назад`;
  return when(iso, new Date(now));
}
export function left(days: number): string {
  if (days < 0) return 'срок закончился';
  if (days < 60) return `${days} ${plural(days, 'день', 'дня', 'дней')}`;
  const y = Math.floor(days / 365.25);
  if (y >= 1) return `${y} ${plural(y, 'год', 'года', 'лет')}`;
  const m = Math.floor(days / 30.4);
  return `${m} ${plural(m, 'месяц', 'месяца', 'месяцев')}`;
}

export const yes = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'yes');
export const waits = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'wait');
export const gone = (s: Snapshot): CertView | undefined => yes(s).find((c) => c.goneAt && !c.kept);
export const count = (t: ToolView, what: string): number => Object.values(t.pairs).filter((p) => p === what).length;

/** Замена узнаётся по имени без номера и года: «Root CA 2012» и «Root CA 2027». */
const stem = (n: string) => n.replace(/\bG?\d+\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase(); // prettier-ignore
export function replacement(s: Snapshot, c: CertView): string {
  const next = s.certs.find(
    (x) => x.fp !== c.fp && x.group === c.group && stem(x.name) === stem(c.name) && x.to > c.to,
  );
  if (next?.decision === 'yes') return `Замена, ${next.name}, уже установлена. Делать ничего не нужно`;
  if (next?.decision === 'wait') return `Замена, ${next.name}, ждёт вашего решения`;
  return 'Спросите команду безопасности о замене';
}

/** Что ответил репозиторий: коротко и что делать. */
export const PROBLEM: Record<SourceProblem, [short: string, help: string]> = {
  denied: [
    'Нет доступа',
    'Репозитория нет или ваш Git не может его открыть. Проверьте адрес. Если в терминале работает git clone, подойдёт тот же адрес.',
  ],
  host: [
    'Этот сервер вашему Mac незнаком',
    'Подключитесь к нему один раз в терминале и сверьте отпечаток сервера с порталом компании. Yakor не подтверждает новые серверы сам.',
  ],
  offline: ['Сервер не отвечает', 'Проверьте интернет и VPN компании.'],
  'no-git': [
    'На этом Mac нет Git',
    'Установите инструменты командной строки Apple: выполните в терминале xcode-select --install.',
  ],
  passphrase: [
    'Ключ SSH закрыт паролем',
    'Выполните в терминале ssh-add --apple-use-keychain и повторите. Yakor пароль не спрашивает и не хранит.',
  ],
  tls: [
    'Git не доверяет этому серверу',
    'Похоже, сервер подтверждён сертификатом компании, которого на этом Mac ещё нет. Добавьте его из файла, потом подключите репозиторий.',
  ],
  'too-big': [
    'Репозиторий слишком большой',
    'Yakor читает только небольшие репозитории с сертификатами. Укажите ссылку на нужную папку.',
  ],
  'no-branch': ['Такой ветки нет', 'Проверьте название ветки в ссылке.'],
  'no-folder': ['Такой папки нет', 'Проверьте путь к папке в ссылке.'],
  empty: [
    'Сертификатов не нашлось',
    'В репозитории нет подходящих корневых сертификатов. Укажите ссылку на папку, где они лежат.',
  ],
  wrong: [
    'Это не похоже на адрес репозитория',
    'Подойдёт ссылка из браузера или адрес для git clone, например git@bitbucket.org:company/certs.git.',
  ],
  failed: ['Не удалось прочитать репозиторий', 'Попробуйте ещё раз. Если не поможет, проверьте git clone в терминале.'],
};
