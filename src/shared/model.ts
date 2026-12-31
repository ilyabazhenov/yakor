/** Договор между движком и окном: простые данные, без функций. Проверка входящих — в `requests.ts`. */
import type { Label } from '../i18n/say.ts';
import type { Lang, LangChoice } from './langs.ts';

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
  name: Label;
  /** «Homebrew», «3 версии». */
  detail: Label;
  /** Кто пользуется: «Maven, Gradle». */
  who: Label;
  where?: string | undefined;
  versions?: string | undefined;
  /** Как настроено сейчас, что изменится и что изменено. */
  now: Label;
  then: Label;
  file?: Label | undefined;
  /** Почему Yakor не справится сам. `left` — человек сертификат убрал, а здесь он остался. `site` — дело в сайте. */
  trouble?:
    | {
        kind: 'own' | 'admin' | 'sealed' | 'unsure' | 'left' | 'site';
        title: Label;
        text: Label;
        command?: string | undefined;
        /** Это не команда, а строка для файла настроек. */
        line?: boolean | undefined;
        /** Сделанное человеком Yakor не увидит: звать «Проверить» незачем. */
        unseen?: boolean | undefined;
        /** Что убрать кнопкой: так бывает со связкой ключей. */
        fp?: string | undefined;
        certs?: Label[] | undefined;
      }
    | undefined;
  /** Человек решил оставить как есть: не напоминаем. */
  accepted?: boolean | undefined;
  pairs: Record<string, Pair>;
}

export type Decision = 'wait' | 'yes' | 'no';
/** Откуда сертификат взялся впервые: для подписи, когда источника уже нет. */
export type Via =
  | { how: 'repo'; name: string; repo: string; host: string }
  | { how: 'file'; name: string }
  /** Yakor поставил его раньше, а запись об этом потерялась. */
  | { how: 'found' };
export interface CertView {
  fp: string;
  name: Label;
  from: string;
  to: string;
  daysLeft: number;
  /** Доля прошедшего срока, 0–100. */
  past: number;
  soon: boolean;
  limited: boolean;
  decision: Decision;
  via: Via;
  /** Ключ группы в списке, не для показа. */
  group: string;
  /** Подключённый репозиторий, к которому он относится: там он сейчас или оттуда его убрали. */
  source?: string | undefined;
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
  skipped: Unfit[];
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
  title: Label;
  text: Label;
  /** Что можно сделать с событием сейчас. */
  back?: 'undo' | 'return' | undefined;
  undone?: boolean | undefined;
}

export interface SiteView {
  url: string;
  /** Отпечаток корня сайта или `wait`, `public` (публичный), `none` (не ответил), `unknown`. */
  root: string;
  name?: Label | undefined;
}

export interface Busy {
  what: 'fix' | 'install' | 'check' | 'remove' | 'connect';
  /** Инструмент, сколько сделано и всего. */
  id?: string | undefined;
  tool?: Label | undefined;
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
  lang: LangChoice;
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
  /** На каком языке говорить сейчас и какой выбрал бы `auto`. */
  lang: Lang;
  macLang: Lang;
  /** Есть что убирать: на этом Mac лежит то, что поставил Yakor. */
  mine: boolean;
  /** Инструменты, которые увидят сертификаты только в новом терминале. */
  fresh: string[];
  /** Только что убрали всё, и нигде ничего не осталось. Здесь же — что сделать с открытыми терминалами. */
  wiped?: Label | undefined;
  busy: Busy | null;
  /** Когда и из-за чего сломалось: для заголовка обзора. */
  broken?: { tool: Label; at: string } | undefined;
  failed?: { id: string; text: Label } | undefined;
}

/** Файл или сертификат, который не подошёл, и почему. */
export interface Unfit {
  name: Label;
  why: Label;
}
export interface Preview {
  ok: boolean;
  problem?: SourceProblem | undefined;
  branch?: string | undefined;
  folder?: string | undefined;
  certs: { fp: string; name: Label; to: string }[];
  /** Пропущенные файлы, где может быть закрытый ключ. */
  secrets: string[];
  refused: Unfit[];
}
/** Выбранный файл не подошёл: что в нём лежит. Что с этим делать, говорит окно. */
export interface Wrong {
  kind: 'site' | 'plain' | 'middle' | 'expired' | 'early' | 'weak' | 'unsure' | 'damaged';
  name?: string | undefined;
  site?: string | undefined;
  by?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}
export type Outcome =
  { ok: true; text?: Label | undefined; event?: string | undefined } | { ok: false; code: string; text: Label };
/** Ответ на выбранный файл: сертификат ждёт сверки или файл не подошёл. */
export type Picked = Outcome & { fp?: string; wrong?: Wrong };
