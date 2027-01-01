import { expect, it } from 'vitest';
import type { Deps, Note } from '../src/engine/engine.ts';
import { serve, type FromEngine, type ToEngine } from '../src/engine/serve.ts';
import { say } from '../src/i18n/say.ts';
import type { Snapshot } from '../src/shared/model.ts';
import { Mac } from './support/mac.ts';

/** Движок за той же дверью, через которую с ним говорит main. */
async function open(mac = new Mac()) {
  const e = mac.raw();
  const { d } = e as unknown as { d: Deps };
  const checks: unknown[] = [];
  const check = e.check.bind(e);
  e.check = (o) => (checks.push(o), check(o));
  const sent: FromEngine[] = [];
  let hear: (e: { data: ToEngine }) => void = () => {};
  const ready = new Promise<void>((ok) =>
    serve(e, d, { on: (_, f) => (hear = f), postMessage: (m) => sent.push(m) }, ok),
  );
  let n = 0;
  const ask = async (type: string, body: unknown = null) => {
    const id = ++n;
    hear({ data: { id, type, body } });
    return expect
      .poll(() => sent.find((m) => 'id' in m && m.id === id))
      .toBeDefined()
      .then(() => sent.find((m) => 'id' in m && m.id === id) as { ok: boolean; value: unknown });
  };
  await ready;
  return { mac, d, ask, checks, sent };
}
const note: Note = { title: say('note.fix'), text: say('note.fix') };

it('настройки действуют сразу и переживают перезапуск', async () => {
  const { mac, d, ask, checks, sent } = await open();
  const notes = () => sent.filter((m) => 'tell' in m && m.tell === 'notify').length;
  d.notify!(note);
  expect(notes()).toBe(1);
  checks.length = 0;
  await ask('background');
  expect(checks).toEqual([{ sites: false }]);

  expect(await ask('settings', { notify: false, hourly: false })).toMatchObject({ ok: true, value: { ok: true } });
  d.notify!(note);
  expect(notes()).toBe(1);
  await ask('background');
  expect(checks).toHaveLength(1);

  const want = { login: true, hourly: false, notify: false, autoUpdate: true };
  expect(((await ask('snapshot')).value as Snapshot).settings).toMatchObject(want);
  const again = await open(mac);
  expect(((await again.ask('snapshot')).value as Snapshot).settings).toMatchObject(want);
});
it('об изменении сообщает окну одним снимком', async () => {
  const { ask, sent } = await open();
  const shots = () => sent.flatMap((m) => ('tell' in m && m.tell === 'changed' ? [m.value as Snapshot] : []));
  await new Promise((ok) => setTimeout(ok, 60));
  const was = shots().length;
  await Promise.all([ask('settings', { login: false }), ask('settings', { hourly: false }), ask('gotIt')]);
  await expect.poll(() => shots().length).toBe(was + 1);
  expect(shots().at(-1)!.settings).toMatchObject({ login: false, hourly: false });
});
it('незнакомую просьбу отклоняет, а причину сбоя не раскрывает', async () => {
  const { mac, d, ask, sent } = await open();
  for (const type of ['нет', 'toString', '__proto__', 'constructor'])
    expect(await ask(type)).toMatchObject({ ok: false, value: null });
  d.store.save = () => {
    throw new Error(`EACCES ${mac.home}`);
  };
  expect(await ask('settings', { login: false })).toMatchObject({ ok: false, value: null });
  expect(JSON.stringify(sent.filter((m) => 'id' in m))).not.toContain('EACCES');
});
