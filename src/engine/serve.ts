import type { Lang } from '../shared/langs.ts';
import type { Requests, Request } from '../shared/requests.ts';
import type { Picked } from '../shared/model.ts';
import type { Deps, Engine, Note } from './engine.ts';

/** Просьбы самого main: со страницы они не приходят. */
export interface Inner {
  addFile: { in: { path: string }; out: Picked };
  idle: { in: null; out: null };
  background: { in: null; out: null };
}
export type ToEngine = { id: number; type: string; body: unknown };
export type FromEngine =
  | { id: number; ok: boolean; value: unknown }
  | { tell: 'changed'; value: unknown }
  | { tell: 'notify'; value: Note; lang: Lang };
export interface Port {
  on(event: 'message', f: (e: { data: ToEngine }) => void): void;
  postMessage(m: FromEngine): void;
}

export function serve(e: Engine, deps: Deps, port: Port, after: () => void = () => {}): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Много мелких изменений сводим в один снимок.
  deps.changed = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      port.postMessage({ tell: 'changed', value: e.snapshot() });
    }, 30);
  };
  // Уведомление обгоняет первый снимок, поэтому несёт язык само.
  deps.notify = (n) => deps.store.state.settings.notify && port.postMessage({ tell: 'notify', value: n, lang: e.lang });

  type On = { [K in Request]: (b: Requests[K]['in']) => Requests[K]['out'] | Promise<Requests[K]['out']> } & {
    [K in keyof Inner]: (b: Inner[K]['in']) => Inner[K]['out'] | Promise<Inner[K]['out']>;
  };
  const on: On = {
    snapshot: () => e.snapshot(),
    check: () => e.check(),
    preview: (b) => e.preview(b.url),
    connect: (b) => e.connect(b.url),
    disconnect: (b) => e.disconnect(b.id),
    retrySource: (b) => e.retrySource(b.id),
    approve: (b) => e.approve(b.fp, b.typed),
    doubt: (b) => e.doubt(b.fp, b.typed),
    approveBare: (b) => e.approveBare(b.fp, b.by),
    cancelInstall: () => e.cancelInstall(),
    decline: (b) => e.decline(b.fp),
    remove: (b) => e.remove(b.fp),
    keep: (b) => e.keep(b.fp),
    fix: () => e.fix(),
    redo: (b) => e.redo(b.tool),
    accept: (b) => e.accept(b.tools),
    gotIt: () => e.gotIt(),
    undo: (b) => e.undo(b.event),
    wipe: () => e.wipe(),
    reset: () => e.reset(),
    find: (b) => e.find(b.url),
    findLoad: (b) => e.findLoad(b.id),
    cancelFind: () => e.cancelFind(),
    addSite: (b) => e.addSite(b.url),
    removeSite: (b) => e.removeSite(b.url),
    settings: (b) => e.settings(b),
    addFile: (b) => e.addFile(b.path),
    // Приложение закрывают: окно с паролем снимаем, начатое изменение дописываем.
    idle: async () => {
      await e.close();
      return null;
    },
    background: async () => {
      if (deps.store.state.settings.hourly) await e.check({ sites: false });
      return null;
    },
  };
  port.on('message', ({ data: { id, type, body } }) => {
    const f = (on as unknown as Record<string, (b: unknown) => unknown>)[type];
    void Promise.resolve()
      .then(() => {
        if (!Object.hasOwn(on, type) || !f) throw new Error('Неизвестная просьба');
        return f(body);
      })
      .then(
        (value) => port.postMessage({ id, ok: true, value }),
        // Подробности ошибки наружу не отдаём: в них бывают пути и адреса.
        () => port.postMessage({ id, ok: false, value: null }),
      )
      .finally(after);
  });
  void e.start().then(async () => {
    await e.check();
    after();
  });
}
