import type { Lang } from './langs.ts';
import type { Picked, Snapshot } from './model.ts';
import type { Request, Requests } from './requests.ts';

/** `place` — Yakor запущен не из «Программ», и macOS не даёт его заменить. `failed` — выпуск не прочитался или не встал. */
export type UpdatePhase =
  'current' | 'checking' | 'found' | 'loading' | 'ready' | 'offline' | 'failed' | 'place' | 'forged' | 'off';
/** Что нового. Русский текст для русского окна, английский для остальных языков. */
export type News = Record<'en' | 'ru', string[]>;
export interface UpdateView {
  phase: UpdatePhase;
  /** Что стоит сейчас. */
  version: string;
  next?: string | undefined;
  released?: string | undefined;
  percent?: number | undefined;
  checkedAt?: string | undefined;
  notes?: News | undefined;
}
export type UpdateAction = 'check' | 'load' | 'restart' | 'page';
/** Куда окно должно перейти по просьбе main: из уведомления, меню или окошка у значка. */
export type Go = 'home' | 'certs' | `source:${string}` | 'log' | 'set' | 'set:sites' | 'set:updates' | `ask:${string}`;

/** Всё, что видит страница. Других дверей наружу у неё нет. */
export interface Bridge {
  /** Язык, пока не пришёл первый снимок движка. Дальше его говорит снимок. */
  lang: Lang;
  ask: <K extends Request>(type: K, body: Requests[K]['in']) => Promise<Requests[K]['out']>;
  pickFile: () => Promise<Picked | null>;
  update: (action: UpdateAction) => Promise<void>;
  updateState: () => Promise<UpdateView>;
  /** Только из окошка у значка: открыть главное окно. */
  open: (go: Go) => void;
  resizeTray: (height: number) => void;
  onChange(f: (s: Snapshot) => void): () => void;
  onUpdate(f: (u: UpdateView) => void): () => void;
  onGo(f: (go: Go) => void): () => void;
}
declare global {
  interface Window {
    yakor: Bridge;
  }
}
