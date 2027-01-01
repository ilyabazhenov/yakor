import { utilityProcess, type UtilityProcess } from 'electron';
import type { Note } from '../engine/engine.ts';
import type { FromEngine, Inner, ToEngine } from '../engine/serve.ts';
import type { Lang } from '../shared/langs.ts';
import type { Snapshot } from '../shared/model.ts';
import type { Requests } from '../shared/requests.ts';

type All = Requests & Inner;
/** Пока идёт это, приложение можно закрыть сразу. Уборку остатков при проверке обрыв не портит: её сверит журнал. */
const CALM = new Set<string>([
  'snapshot',
  'check',
  'background',
  'preview',
  'connect',
  'retrySource',
  'addSite',
  'find',
  'findLoad',
  'cancelFind',
]);

interface Wait {
  type: string;
  done: (v: unknown) => void;
  fail: (e: Error) => void;
}

/** Процесс движка глазами main: запуск, вопросы, перезапуск после падения. */
export class EngineHost {
  private child: UtilityProcess | null = null;
  private readonly wait = new Map<number, Wait>();
  private n = 0;
  private falls = 0;
  private stopping = false;
  /** Запустить снова, как только прежний закроется. */
  private again = false;
  private later: ReturnType<typeof setTimeout> | undefined;
  private readonly file: string;
  /** Каждый запуск заново: за это время человек мог поменять язык macOS. */
  private readonly args: () => string[];
  private readonly tell: { changed: (s: Snapshot) => void; notify: (n: Note, lang: Lang) => void };

  constructor(file: string, args: () => string[], tell: EngineHost['tell']) {
    this.file = file;
    this.args = args;
    this.tell = tell;
  }

  start(): void {
    // Прежний ещё закрывается: два движка писали бы в одни файлы.
    if (this.child) return void (this.again = this.stopping);
    clearTimeout(this.later);
    const at = Date.now();
    this.stopping = this.again = false;
    const child = utilityProcess.fork(this.file, this.args(), { serviceName: 'Yakor Engine', stdio: 'ignore' });
    this.child = child;
    child.on('message', (m: FromEngine) => {
      if ('id' in m) {
        const w = this.wait.get(m.id);
        this.wait.delete(m.id);
        if (m.ok) w?.done(m.value);
        else w?.fail(new Error('Движок не справился'));
      } else if (m.tell === 'changed') {
        this.tell.changed(m.value as Snapshot);
      } else if (m.tell === 'notify') this.tell.notify(m.value, m.lang);
    });
    child.on('exit', () => {
      this.child = null;
      for (const w of this.wait.values()) w.fail(new Error('Движок перезапускается'));
      this.wait.clear();
      if (this.again) return this.start();
      if (this.stopping) return;
      this.falls = Date.now() - at > 60_000 ? 1 : this.falls + 1;
      this.later = setTimeout(() => this.start(), Math.min(30_000, 1000 * 2 ** this.falls));
      this.later.unref();
    });
  }
  ask<K extends keyof All>(type: K, body: All[K]['in']): Promise<All[K]['out']> {
    return new Promise((done, fail) => {
      if (!this.child) return fail(new Error('Движок перезапускается'));
      const id = ++this.n;
      this.wait.set(id, { type, done: done as (v: unknown) => void, fail });
      this.child.postMessage({ id, type, body } satisfies ToEngine);
    });
  }
  /** С этой минуты движок не поднимаем, даже если он упал и ждал перезапуска. */
  private leave(): void {
    this.stopping = true;
    this.again = false;
    clearTimeout(this.later);
  }
  get changing(): boolean {
    return [...this.wait.values()].some((w) => !CALM.has(w.type));
  }
  /** Сразу, без ожидания: для выхода, когда ничего не меняется. */
  kill(): void {
    this.leave();
    this.child?.kill();
  }
  /** Дожидается конца начатого изменения и закрывает движок. */
  async stop(): Promise<void> {
    const going = this.stopping;
    this.leave();
    if (going) return;
    await this.ask('idle', null).catch(() => {});
    const child = this.child;
    if (!child) return;
    const gone = new Promise((ok) => child.once('exit', ok));
    child.kill();
    await gone;
  }
}
