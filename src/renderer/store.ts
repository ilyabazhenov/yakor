import { useCallback, useEffect, useRef, useState } from 'react';
import { setLang, tag, type Label } from '../i18n/index.ts';
import { say as phrase } from '../i18n/say.ts';
import type { Outcome, Snapshot } from '../shared/model.ts';
import type { Request, Requests } from '../shared/requests.ts';

const y = window.yakor;
const LATER: Outcome = {
  ok: false,
  code: 'engine',
  text: phrase('no.later'),
};

/** Язык ставим до снимка: экран рисуется сразу на нём. */
function speak(s: Snapshot): Snapshot {
  setLang(s.lang);
  document.documentElement.lang = tag();
  return s;
}

/** Снимок движка. Пока движок поднимается, спрашиваем ещё раз. */
export function useSnapshot(): Snapshot | null {
  const [s, set] = useState<Snapshot | null>(null);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const off = y.onChange((x) => live && set(speak(x)));
    const first = () =>
      void y.ask('snapshot', null).then(
        (x) => live && set((old) => old ?? speak(x)),
        () => {
          if (live) timer = setTimeout(first, 700);
        },
      );
    first();
    return () => {
      live = false;
      clearTimeout(timer);
      off();
    };
  }, []);
  return s;
}

export interface Toast {
  id: number;
  text: Label;
  ok: boolean;
  event?: string | undefined;
  word?: 'undo' | 'return' | undefined;
}
export type Send = <K extends Request>(type: K, body: Requests[K]['in'], quiet?: boolean) => Promise<Outcome>;

/** Просьба к движку и ответ на неё в виде сообщения с «Отменить». */
export function useActions(): {
  toast: Toast | null;
  close: () => void;
  say: (t: Omit<Toast, 'id'>) => void;
  send: Send;
} {
  const [toast, set] = useState<Toast | null>(null);
  const n = useRef(0);
  const say = useCallback((t: Omit<Toast, 'id'>) => set({ ...t, id: ++n.current }), []);
  const id = toast?.id;
  useEffect(() => {
    if (!id) return;
    const t = setTimeout(() => set((x) => (x?.id === id ? null : x)), 7000);
    return () => clearTimeout(t);
  }, [id]);
  const send: Send = useCallback(
    async (type, body, quiet) => {
      const r = (await y.ask(type, body).catch(() => LATER)) as Outcome;
      if (!quiet && r.text)
        say({
          text: r.text,
          ok: r.ok,
          event: r.ok ? r.event : undefined,
          word: type === 'remove' || type === 'wipe' ? 'return' : 'undo',
        });
      return r;
    },
    [say],
  );
  return { toast, close: useCallback(() => set(null), []), say, send };
}

/** Нажатая кнопка после действия часто исчезает. Фокус тогда переходит на заголовок, а не теряется. */
export function useFocusKeeper(): void {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const seen = (e: FocusEvent) => (last.current = e.target as Element);
    document.addEventListener('focusin', seen);
    return () => document.removeEventListener('focusin', seen);
  }, []);
  useEffect(() => {
    if (document.activeElement !== document.body || !last.current || last.current.isConnected) return;
    last.current = null;
    const to = document.querySelector('[aria-modal]') ?? document.querySelector('.yk-main h1');
    (to as HTMLElement | null)?.focus({ preventScroll: true });
  });
}
/** Перерисовка раз в полминуты: «3 минуты назад» должно идти само. */
export function useTick(): void {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
}
/** «Скопировано» на полторы секунды. */
export function useCopy(): [string, (key: string, text: string) => void] {
  const [done, set] = useState('');
  const copy = (key: string, text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => {
        set(key);
        setTimeout(() => set((x) => (x === key ? '' : x)), 1500);
      },
      () => {},
    );
  return [done, copy];
}
