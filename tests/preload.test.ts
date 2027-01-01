import { beforeEach, expect, it, vi } from 'vitest';
import type { Bridge, Go } from '../src/shared/bridge.ts';

const main = vi.hoisted((): { hear: Map<string, (e: unknown, v: unknown) => void>; bridge: unknown } => ({
  hear: new Map(),
  bridge: null,
}));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_: string, b: unknown) => (main.bridge = b) },
  ipcRenderer: { on: (channel: string, f: (e: unknown, v: unknown) => void) => main.hear.set(channel, f) },
}));
const go = (to: Go) => main.hear.get('go')!({}, to);
let page: Bridge;
beforeEach(async () => {
  vi.resetModules();
  main.hear.clear();
  await import('../src/main/preload.ts');
  page = main.bridge as Bridge;
});

it('просьба перейти до подписки ждёт страницу: побеждает последняя и приходит один раз', () => {
  go('certs');
  go('log');
  const got: Go[] = [];
  const off = page.onGo((x) => got.push(x));
  expect(got).toEqual(['log']);
  go('home');
  expect(got).toEqual(['log', 'home']);
  off();
  const next: Go[] = [];
  page.onGo((x) => next.push(x));
  expect(next).toEqual([]);
});
it('между отпиской и новой подпиской просьба не пропадает, а поздняя отписка нового слушателя не снимает', () => {
  const [a, b]: [Go[], Go[]] = [[], []];
  const off = page.onGo((x) => a.push(x));
  off();
  go('log');
  page.onGo((x) => b.push(x));
  off();
  go('certs');
  expect(a).toEqual([]);
  expect(b).toEqual(['log', 'certs']);
});
