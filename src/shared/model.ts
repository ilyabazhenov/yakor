/** Договор между движком и окном: простые данные, без функций. Проверка входящих — в `requests.ts`. */
export type ToolKind = 'keychain' | 'node' | 'java' | 'python' | 'uv' | 'brew';

/** Одна пара «сертификат + инструмент». */
export type Pair =
  | 'ok'
  | 'lost' // был и пропал
  | 'busy'
  | 'off' // человек отменил
  | 'own' // занято своей настройкой
  | 'admin' // нужен администратор
  | 'sealed' // внутри чужой подписанной программы
  | 'unsure' // не удалось посмотреть
  | 'none'; // ещё не ставили

export interface ToolView {
  id: string;
  kind: ToolKind;
  name: string;
  /** «Homebrew», «3 версии». */
  detail: string;
  /** Кто пользуется: «Maven, Gradle». */
  who: string;
  where?: string | undefined;
  versions?: string | undefined;
  /** Как настроено сейчас, что изменится и что изменено. */
  now: string;
  then: string;
  file?: string | undefined;
  /** Почему Yakor не справится сам. `left` — человек сертификат убрал, а здесь он остался. `site` — дело в сайте. */
  trouble?:
    | {
        kind: 'own' | 'admin' | 'sealed' | 'unsure' | 'left' | 'site';
        title: string;
        text: string;
        command?: string | undefined;
        /** Что убрать кнопкой: так бывает со связкой ключей. */
        fp?: string | undefined;
      }
    | undefined;
  pairs: Record<string, Pair>;
}

export type Decision = 'wait' | 'yes' | 'no';
export interface CertView {
  fp: string;
  name: string;
  from: string;
  to: string;
  daysLeft: number;
  /** Доля прошедшего срока, 0–100. */
  past: number;
  soon: boolean;
  limited: boolean;
  decision: Decision;
  group: string;
  /** «meridian/ca-certificates в Bitbucket» или «Файл lab-ca.pem на этом Mac». */
  origin: string;
  commit?: { author: string; date: string } | undefined;
  installedAt?: string | undefined;
  /** Исчез из всех репозиториев, когда. */
  goneAt?: string | undefined;
  /** Человек решил оставить исчезнувший. */
  kept?: boolean | undefined;
}

export interface SourceView {
  id: string;
  name: string;
  host: string;
  repo: string;
  branch: string;
  folder: string;
  certs: number;
  commit?: { author: string; date: string } | undefined;
  checkedAt?: string | undefined;
  /** `told` — это уже не случайный сбой: о нём сказано уведомлением. */
  problem?: { code: SourceProblem; since: string; told: boolean } | undefined;
  /** Первые из файлов, которые Yakor не берёт, и сколько их всего. */
  skipped: { name: string; why: string }[];
  skippedAll: number;
}
export type SourceProblem =
  | 'denied'
  | 'host'
  | 'offline'
  | 'no-git'
  | 'passphrase'
  | 'tls'
  | 'too-big'
  | 'no-branch'
  | 'no-folder'
  | 'empty'
  | 'wrong'
  | 'failed';

export interface EventView {
  id: string;
  at: string;
  icon: string;
  title: string;
  text: string;
  /** Что можно сделать с событием сейчас. */
  back?: 'undo' | 'return' | undefined;
  undone?: boolean | undefined;
}

export interface SiteView {
  url: string;
  /** Отпечаток корня сайта или `wait`, `public` (публичный), `none` (не ответил), `unknown`. */
  root: string;
  name?: string | undefined;
}

export interface Busy {
  what: 'fix' | 'install' | 'check' | 'remove' | 'connect';
  /** Инструмент, сколько сделано и всего. */
  tool?: string | undefined;
  step?: number | undefined;
  of?: number | undefined;
  /** Ждём человека в окне macOS. */
  human?: boolean | undefined;
}

export interface Settings {
  login: boolean;
  hourly: boolean;
  notify: boolean;
  autoUpdate: boolean;
}

export interface Snapshot {
  ready: boolean;
  /** Ни источников, ни сертификатов: показываем первый запуск. */
  first: boolean;
  /** Файл с данными не прочитался: до решения человека ничего не меняем. */
  damaged: boolean;
  checkedAt?: string | undefined;
  system: string;
  tools: ToolView[];
  certs: CertView[];
  sources: SourceView[];
  events: EventView[];
  sites: SiteView[];
  settings: Settings;
  /** Есть что убирать: на этом Mac лежит то, что поставил Yakor. */
  mine: boolean;
  busy: Busy | null;
  /** Когда и из-за чего сломалось: для заголовка обзора. */
  broken?: { tool: string; at: string } | undefined;
  failed?: { tool: string; text: string } | undefined;
}

export interface Preview {
  ok: boolean;
  problem?: SourceProblem | undefined;
  branch?: string | undefined;
  folder?: string | undefined;
  certs: { fp: string; name: string; to: string }[];
  /** Пропущенные файлы, где может быть закрытый ключ. */
  secrets: string[];
  refused: { name: string; why: string }[];
}
export type Outcome =
  { ok: true; text?: string | undefined; event?: string | undefined } | { ok: false; code: string; text: string };
