import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Inner } from '../src/engine/serve.ts';
import type { EngineHost } from '../src/main/engine-host.ts';
import type { Requests } from '../src/shared/requests.ts';
import { fake } from './support/electron.ts';

let mac: ReturnType<typeof fake>;
let host: EngineHost;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  mac = fake();
  vi.doMock('electron', () => mac.electron);
  const { EngineHost } = await import('../src/main/engine-host.ts');
  host = new EngineHost('engine.js', () => [], { changed: () => {}, notify: () => {} });
  host.start();
});
afterEach(() => void vi.useRealTimers());
const runs = () => mac.children.length;
const last = () => mac.children.at(-1)!;

it('упавший движок поднимает сам, а тем, кто ждал ответа, говорит сразу', async () => {
  const wait = host.ask('snapshot', null);
  last().emit('exit');
  await expect(wait).rejects.toThrow('перезапускается');
  await expect(host.ask('check', null)).rejects.toThrow('перезапускается');
  vi.advanceTimersByTime(1999);
  expect(runs()).toBe(1);
  vi.advanceTimersByTime(1);
  expect(runs()).toBe(2);
  const again = host.ask('snapshot', null);
  last().answer('snapshot', { lang: 'ru' });
  expect(await again).toEqual({ lang: 'ru' });
});
it('падает подряд — ждёт всё дольше, но не больше полминуты; поработал минуту — счёт заново', () => {
  const pause = () => {
    const n = runs();
    last().emit('exit');
    let ms = 0;
    while (runs() === n && ms < 60_000) {
      vi.advanceTimersByTime(1000);
      ms += 1000;
    }
    return ms / 1000;
  };
  expect([pause(), pause(), pause(), pause(), pause(), pause()]).toEqual([2, 4, 8, 16, 30, 30]);
  vi.advanceTimersByTime(50_000);
  expect(pause()).toBe(30);
  vi.advanceTimersByTime(60_001);
  expect(pause()).toBe(2);
});
it('закрывает, только когда движок дописал начатое, и больше не поднимает', async () => {
  let done = false;
  const stop = host.stop().then(() => (done = true));
  await vi.advanceTimersByTimeAsync(0);
  expect(last().asked.map((m) => m.type)).toEqual(['idle']);
  expect(last().killed).toBe(false);
  last().answer('idle');
  await vi.advanceTimersByTimeAsync(0);
  expect(last().killed).toBe(true);
  expect(done).toBe(false);
  last().emit('exit');
  await stop;
  vi.advanceTimersByTime(120_000);
  expect(runs()).toBe(1);
});
it('пока прежний движок закрывается, второй рядом не запускает', () => {
  host.kill();
  host.start();
  expect(runs()).toBe(1);
  last().emit('exit');
  expect(runs()).toBe(2);
});
it('упал и ждёт перезапуска, а Yakor закрывают: больше не поднимает', async () => {
  last().emit('exit');
  await host.stop();
  vi.advanceTimersByTime(120_000);
  expect(runs()).toBe(1);
  host.start();
  last().emit('exit');
  host.kill();
  vi.advanceTimersByTime(120_000);
  expect(runs()).toBe(2);
});
it('сколько бы раз ни просили запустить, движок один, и закрывается он насовсем', () => {
  // Просьба пришла, пока упавший ждал перезапуска.
  last().emit('exit');
  host.start();
  expect(runs()).toBe(2);
  vi.advanceTimersByTime(120_000);
  expect(runs()).toBe(2);
  // И дважды, пока прежний закрывается.
  host.kill();
  host.start();
  host.start();
  last().emit('exit');
  expect(runs()).toBe(3);
  host.kill();
  last().emit('exit');
  vi.advanceTimersByTime(120_000);
  expect(runs()).toBe(3);
});
/** Можно ли закрыть Yakor сразу, пока идёт просьба. Новая просьба без ответа здесь не пройдёт проверку типов. */
const CALM: Record<keyof (Requests & Inner), boolean> = {
  snapshot: true,
  check: true,
  background: true,
  preview: true,
  connect: true,
  retrySource: true,
  addSite: true,
  find: true,
  findLoad: true,
  cancelFind: true,
  addFile: false,
  disconnect: false,
  approve: false,
  approveBare: false,
  doubt: false,
  cancelInstall: false,
  decline: false,
  remove: false,
  keep: false,
  fix: false,
  redo: false,
  accept: false,
  gotIt: false,
  undo: false,
  wipe: false,
  reset: false,
  removeSite: false,
  settings: false,
  idle: false,
};
it.each(Object.entries(CALM))('%s: закрыть сразу можно — %s', async (type, calm) => {
  const wait = host.ask(type as 'check', null);
  expect(host.changing).toBe(!calm);
  last().answer(type, null, false);
  await expect(wait).rejects.toThrow('не справился');
  expect(host.changing).toBe(false);
});
