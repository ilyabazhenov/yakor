import { utilityProcess, type UtilityProcess } from 'electron';
import type { FromEngine, Inner, ToEngine } from '../engine/serve.ts';
import type { Snapshot } from '../shared/model.ts';
import type { Request, Requests } from '../shared/requests.ts';

type All = Requests & Inner;
interface Wait {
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
  last: Snapshot | null = null;
  private readonly file: string;
  private readonly args: string[];
  private readonly tell: { changed: (s: Snapshot) => void; notify: (n: { title: string; text: string }) => void };

  constructor(file: string, args: string[], tell: EngineHost['tell']) {
    this.file = file;
    this.args = args;
    this.tell = tell;
  }

  start(): void {
    const at = Date.now();
    const child = utilityProcess.fork(this.file, this.args, { serviceName: 'Yakor Engine', stdio: 'ignore' });
    this.child = child;
    child.on('message', (m: FromEngine) => {
      if ('id' in m) {
        const w = this.wait.get(m.id);
        this.wait.delete(m.id);
        if (m.ok) w?.done(m.value);
        else w?.fail(new Error('Движок не справился'));
      } else if (m.tell === 'changed') {
        this.last = m.value as Snapshot;
        this.tell.changed(this.last);
      } else if (m.tell === 'notify') this.tell.notify(m.value);
    });
    child.on('exit', () => {
      this.child = null;
      for (const w of this.wait.values()) w.fail(new Error('Движок перезапускается'));
      this.wait.clear();
      if (this.stopping) return;
      this.falls = Date.now() - at > 60_000 ? 1 : this.falls + 1;
      setTimeout(() => this.start(), Math.min(30_000, 1000 * 2 ** this.falls)).unref();
    });
  }
  ask<K extends keyof All>(type: K, body: All[K]['in']): Promise<All[K]['out']> {
    return new Promise((done, fail) => {
      if (!this.child) return fail(new Error('Движок перезапускается'));
      const id = ++this.n;
      this.wait.set(id, { done: done as (v: unknown) => void, fail });
      this.child.postMessage({ id, type, body } satisfies ToEngine);
    });
  }
  /** Дожидается конца начатого изменения и закрывает движок. */
  async stop(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    await this.ask('idle', null).catch(() => {});
    this.child?.kill();
  }
}
export type { Request };
