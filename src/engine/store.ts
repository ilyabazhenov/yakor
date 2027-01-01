import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeAtomic } from '../platform/files.ts';
import type { Refusal } from '../core/cert.ts';
import type { Label } from '../i18n/say.ts';
import { isChoice } from '../shared/langs.ts';
import type { Decision, Settings, SourceProblem, Via } from '../shared/model.ts';

export const FORMAT = 1;

export interface Commit {
  author: string;
  date: string;
}
export interface Skipped {
  name: string;
  why: Refusal | 'secret';
  fp?: string | undefined;
}
export interface SourceRecord {
  id: string;
  url: string;
  name: string;
  host: string;
  repo: string;
  /** Что просил человек; пусто — ветка по умолчанию и поиск по всему репозиторию. */
  wantBranch: string;
  wantFolder: string;
  branch: string;
  folder: string;
  commit?: Commit | undefined;
  checkedAt?: string | undefined;
  /**
   * `since` — с какого времени не читается по этой причине: из-за сети или из-за отказа. `fails` — неудачи, которые
   * идут в счёт: отказы все, а сеть только после первых суток. `told` — о чём уже сказали.
   */
  problem?: { code: SourceProblem; since: string; fails?: number; told?: 'net' | 'hard' | undefined } | undefined;
  /** Что в репозитории не подошло. По этому списку видно новое, поэтому храним код, а не слова. */
  skipped?: Skipped[] | undefined;
}
export interface CertRecord {
  der: string;
  name: string;
  from: string;
  to: string;
  limited: boolean;
  decision: Decision;
  /** Источники, где он есть сейчас. */
  sources: string[];
  via: Via;
  commit?: Commit | undefined;
  addedAt: string;
  installedAt?: string | undefined;
  /**
   * На чём держится согласие: отпечаток, доверие macOS или предупреждение. У старых записей пусто: тогда отпечаток
   * сверяли всегда.
   */
  by?: 'typed' | 'mac' | 'warned' | undefined;
  /**
   * Введённый отпечаток не совпал: без верного уже не ставим. `file` — у сертификата из файла: тот же файл ничего не
   * докажет. Иначе хватит файла от компании.
   */
  doubt?: 'file' | 'other' | undefined;
  /** macOS перестала доверять, а человеку об этом ещё не сказали. */
  lapsed?: boolean | undefined;
  goneAt?: string | undefined;
  /** Было `goneAt` до установки: если согласие отзовут, пометка вернётся. */
  wasGone?: string | undefined;
  kept?: boolean | undefined;
  /** Убран человеком, и в источниках его нет: в списке не показываем. */
  hidden?: boolean | undefined;
  /** О чём уже предупредили. */
  warned?: 'soon' | 'over' | undefined;
}

/** Как вернуть действие. Хранится в истории, поэтому только простые данные. */
export type Undo =
  | { do: 'install'; fp: string; tools: string[] }
  | { do: 'fix'; pairs: [tool: string, fp: string][] }
  | { do: 'redo'; pairs: [tool: string, fp: string][] }
  | {
      do: 'remove';
      fp: string;
      gone: boolean;
      /** На чём держалось согласие: запись к возврату могли создать заново. */
      by?: CertRecord['by'];
      addedAt?: string | undefined;
    }
  | { do: 'decline'; fp: string }
  | { do: 'keep'; fp: string }
  | { do: 'accept'; tools: string[] }
  | {
      do: 'wipe';
      certs: string[];
      /** Отклонённые: после возврата отказ остаётся в силе. */ no?: string[];
      sources: SourceRecord[];
      off: Record<string, string[]>;
    };

export interface EventRecord {
  id: string;
  at: string;
  icon: string;
  /** Фраза хранится ключом: сменится язык, сменится и история. */
  title: Label;
  text: Label;
  undo?: Undo | undefined;
  undone?: boolean | undefined;
}

export interface State {
  format: number;
  sources: SourceRecord[];
  certs: Record<string, CertRecord>;
  /** Пары, которые человек отменил: `инструмент → отпечатки`. Поломкой не считаются. */
  off: Record<string, string[]>;
  /** Что поставил сам Yakor: `инструмент → отпечатки`. Чужое не убираем. */
  owned: Record<string, string[]>;
  /** Что человек оставил как есть: `инструмент → в чём было дело`. Дело сменилось — напоминаем снова. */
  accepted: Record<string, string>;
  /** Когда инструмент потерял доверие. */
  broken: Record<string, string>;
  events: EventRecord[];
  sites: string[];
  settings: Settings;
}

/** Начатое изменение. Пишется до изменения и стирается после: по нему при старте видно обрыв. */
export interface Pending {
  id: string;
  tool: string;
  add: string[];
  remove: string[];
  at: string;
}

export const empty = (): State => ({
  format: FORMAT,
  sources: [],
  certs: {},
  off: {},
  owned: {},
  accepted: {},
  broken: {},
  events: [],
  sites: [],
  settings: { login: true, hourly: true, notify: true, autoUpdate: true, lang: 'auto' },
});

const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const lists = (v: unknown): boolean =>
  rec(v) && Object.values(v).every((x) => Array.isArray(x) && x.every((y) => typeof y === 'string'));
/** До языков здесь лежали русские слова: «Из файла», «На этом Mac», «repo в GitHub». */
function via(c: Record<string, unknown>): Via {
  if (rec(c.via)) return c.via as Via;
  const word = (v: unknown) => (typeof v === 'string' ? v : '');
  if (c.file === 'На этом Mac') return { how: 'found' };
  if (c.file) return { how: 'file', name: word(c.file) };
  const [repo = '', host = ''] = word(c.origin).split(' в ');
  return { how: 'repo', name: word(c.group), repo, host };
}
/** Форма, без которой движок работать не может. Лишние поля не мешают: их оставила более новая версия. */
export function looksRight(v: unknown): v is State {
  return (
    rec(v) &&
    v.format === FORMAT &&
    Array.isArray(v.sources) &&
    v.sources.every((s) => rec(s) && typeof s.id === 'string' && typeof s.url === 'string') &&
    rec(v.certs) &&
    Object.entries(v.certs).every(
      ([k, c]) =>
        /^[0-9A-F]{64}$/.test(k) &&
        rec(c) &&
        typeof c.der === 'string' &&
        ['wait', 'yes', 'no'].includes(c.decision as string) &&
        Array.isArray(c.sources),
    ) &&
    lists(v.off) &&
    lists(v.owned) &&
    rec(v.broken) &&
    Array.isArray(v.events) &&
    v.events.every((e) => rec(e) && typeof e.id === 'string') &&
    Array.isArray(v.sites) &&
    v.sites.every((s) => typeof s === 'string') &&
    rec(v.settings)
  );
}

export class Store {
  state: State;
  /** Файл был, но не прочитался. */
  damaged = false;
  /** Данных ещё нет: первый запуск или папку удалили. */
  readonly fresh: boolean;
  private readonly file: string;
  private readonly journal: string;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    this.file = join(dir, 'state.json');
    this.journal = join(dir, 'pending.json');
    this.fresh = !existsSync(this.file);
    this.state = this.load();
  }

  private load(): State {
    if (!existsSync(this.file)) return empty();
    try {
      const v: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      if (looksRight(v)) {
        for (const c of Object.values(v.certs)) {
          c.via = via(c as unknown as Record<string, unknown>);
          if (c.name === 'Сертификат без имени') c.name = '';
        }
        const settings = { ...empty().settings, ...v.settings };
        if (!isChoice(settings.lang)) settings.lang = 'auto';
        // До 1.1 этого поля не было. Кривое значение стоит лишнего напоминания, а не всех данных.
        const accepted = Object.fromEntries(
          Object.entries(rec(v.accepted) ? v.accepted : {}).filter(([, k]) => typeof k === 'string'),
        );
        return { ...v, accepted, settings };
      }
    } catch {
      /* ниже */
    }
    // Файл не трогаем, пока человек не решил: иначе следующий запуск счёл бы Yakor новым и убрал настройки.
    this.damaged = true;
    return empty();
  }
  /** Человек решил начать заново. Нечитаемое откладываем, а не затираем: по нему можно разобраться. */
  reset(): void {
    if (existsSync(this.file))
      renameSync(this.file, `${this.file}.${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}.bad`);
    this.damaged = false;
    this.save();
  }

  save(): void {
    if (this.damaged) return;
    // История не растёт бесконечно.
    this.state.events = this.state.events.slice(0, 500);
    writeAtomic(this.file, `${JSON.stringify(this.state, null, 1)}\n`);
  }

  begin(p: Omit<Pending, 'id' | 'at'>): void {
    writeAtomic(
      this.journal,
      JSON.stringify({ ...p, id: randomUUID(), at: new Date().toISOString() } satisfies Pending),
    );
  }
  end(): void {
    rmSync(this.journal, { force: true });
  }
  pending(): Pending | null {
    try {
      const v: unknown = JSON.parse(readFileSync(this.journal, 'utf8'));
      return rec(v) && typeof v.tool === 'string' && Array.isArray(v.add) && Array.isArray(v.remove)
        ? (v as unknown as Pending)
        : null;
    } catch {
      return null;
    }
  }
}
