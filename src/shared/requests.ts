import { isChoice } from './langs.ts';
import type { Found, Outcome, Preview, Settings, Snapshot } from './model.ts';

/** Всё, о чём окно может попросить движок. Окну не верим: каждое поле проверяется здесь. */
export interface Requests {
  snapshot: { in: null; out: Snapshot };
  check: { in: null; out: Outcome };
  preview: { in: { url: string }; out: Preview };
  connect: { in: { url: string }; out: Outcome };
  disconnect: { in: { id: string }; out: Outcome };
  retrySource: { in: { id: string }; out: Outcome };
  /** Согласие: движок сам сравнивает введённый отпечаток с сертификатом. */
  approve: { in: { fp: string; typed: string }; out: Outcome };
  /** Согласие без отпечатка. `by` — что увидел человек: «Mac ему уже доверяет» или предупреждение. */
  approveBare: { in: { fp: string; by: 'mac' | 'warned' }; out: Outcome };
  /** Введён чужой отпечаток: сертификат могли подменить. Движок сравнивает сам. */
  doubt: { in: { fp: string; typed: string }; out: null };
  cancelInstall: { in: null; out: Outcome };
  decline: { in: { fp: string }; out: Outcome };
  remove: { in: { fp: string }; out: Outcome };
  keep: { in: { fp: string }; out: Outcome };
  fix: { in: null; out: Outcome };
  redo: { in: { tool: string }; out: Outcome };
  /** Больше не напоминать об инструменте, с которым Yakor не справится сам. */
  accept: { in: { tools: string[] }; out: Outcome };
  /** Человек открыл новый терминал. */
  gotIt: { in: null; out: Outcome };
  undo: { in: { event: string }; out: Outcome };
  wipe: { in: null; out: Outcome };
  reset: { in: null; out: Outcome };
  /** Найти корень по адресу сайта. */
  find: { in: { url: string }; out: Found };
  /** Скачать то, что предложил поиск с этим номером. */
  findLoad: { in: { id: string }; out: Found };
  cancelFind: { in: null; out: null };
  addSite: { in: { url: string }; out: Outcome };
  removeSite: { in: { url: string }; out: Outcome };
  settings: { in: Partial<Settings>; out: Outcome };
}
export type Request = keyof Requests;

const str = (max: number) => (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= max;
const fp = (v: unknown) => typeof v === 'string' && /^[0-9A-F]{64}$/.test(v);
const bool = (v: unknown) => typeof v === 'boolean';
type Shape = Record<string, (v: unknown) => boolean>;
const SHAPES: Record<Request, Shape | null> = {
  snapshot: null,
  check: null,
  preview: { url: str(2000) },
  connect: { url: str(2000) },
  disconnect: { id: str(80) },
  retrySource: { id: str(80) },
  approve: { fp, typed: str(400) },
  approveBare: { fp, by: (v) => v === 'mac' || v === 'warned' },
  doubt: { fp, typed: str(400) },
  cancelInstall: null,
  decline: { fp },
  remove: { fp },
  keep: { fp },
  fix: null,
  redo: { tool: str(600) },
  accept: { tools: (v) => Array.isArray(v) && v.length > 0 && v.length <= 100 && v.every(str(600)) },
  gotIt: null,
  undo: { event: str(80) },
  wipe: null,
  reset: null,
  find: { url: str(2000) },
  findLoad: { id: str(80) },
  cancelFind: null,
  addSite: { url: str(2000) },
  removeSite: { url: str(2000) },
  settings: { login: bool, hourly: bool, notify: bool, autoUpdate: bool, lang: isChoice },
};
/** Поля, которых может не быть. */
const PARTIAL = new Set<Request>(['settings']);

/** `true`, только если имя известно, поля ровно те и значения нужного вида. */
export function valid(type: unknown, body: unknown): type is Request {
  if (typeof type !== 'string' || !Object.hasOwn(SHAPES, type)) return false;
  const shape = SHAPES[type as Request];
  if (!shape) return body === null || body === undefined;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const got = body as Record<string, unknown>;
  const names = Object.keys(got);
  if (!names.every((k) => Object.hasOwn(shape, k) && shape[k]!(got[k]))) return false;
  return PARTIAL.has(type as Request) ? names.length > 0 : names.length === Object.keys(shape).length;
}
