import type { Outcome, Snapshot } from './model.ts';
import type { Request, Requests } from './requests.ts';

export type UpdatePhase = 'current' | 'checking' | 'found' | 'loading' | 'ready' | 'offline' | 'forged' | 'off';
export interface UpdateView {
  phase: UpdatePhase;
  /** Что стоит сейчас. */
  version: string;
  next?: string | undefined;
  released?: string | undefined;
  percent?: number | undefined;
  checkedAt?: string | undefined;
  notes?: string[] | undefined;
}
export type UpdateAction = 'check' | 'load' | 'restart';
/** Куда окно должно перейти по просьбе main: из уведомления, меню или окошка у значка. */
export type Go = 'home' | 'certs' | 'sources' | 'log' | 'set' | `ask:${string}`;

/** Всё, что видит страница. Других дверей наружу у неё нет. */
export interface Bridge {
  ask: <K extends Request>(type: K, body: Requests[K]['in']) => Promise<Requests[K]['out']>;
  pickFile: () => Promise<(Outcome & { fp?: string }) | null>;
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
