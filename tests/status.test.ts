import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Pair, Snapshot, ToolView } from '../src/shared/model.ts';
import { except, matters, replacement } from '../src/shared/status.ts';
import { valid } from '../src/shared/requests.ts';
import { make, tmp, type Made } from './support/certs.ts';
import { Mac, type Talking } from './support/mac.ts';

const cert = (name: string) => make({ name });
async function add(e: Talking, ...all: Made[]): Promise<void> {
  for (const c of all) {
    const f = join(tmp(), 'ca.pem');
    writeFileSync(f, c.pem);
    await e.addFile(f);
    expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: true });
  }
}
const is = (e: Talking) => matters({ ...e.snapshot(), ready: true }).map((m) => m.is);
/** Файл Homebrew закрыт, пока человек убирает всё: сертификат там остаётся. */
async function keepBrew(mac: Mac, act: () => Promise<unknown>): Promise<void> {
  const dir = join(mac.brewFile, '..');
  chmodSync(mac.brewFile, 0o444);
  chmodSync(dir, 0o555);
  await act();
  chmodSync(dir, 0o755);
}
/** `~/.zshenv` ведёт в папку, которую менять нельзя: так бывает с nix. */
async function shutShell(act: (mac: Mac) => Promise<void>): Promise<void> {
  const mac = new Mac();
  const nix = join(mac.home, 'nix');
  mkdirSync(nix);
  writeFileSync(join(nix, 'zshenv'), '');
  symlinkSync(join(nix, 'zshenv'), join(mac.home, '.zshenv'));
  chmodSync(nix, 0o555);
  await act(mac);
  chmodSync(nix, 0o755);
}
const tool = (e: Talking, kind: string) => e.snapshot().tools.find((t) => t.kind === kind)!;

describe('порядок дел', () => {
  const t = (id: string, pair: Pair, more: Partial<ToolView> = {}): ToolView =>
    ({ id, name: id, pairs: { A: pair }, ...more }) as ToolView;
  const trouble = (kind: string, more = {}) =>
    ({ trouble: { kind, title: '', text: '', ...more } }) as Partial<ToolView>;
  const s = (more: object): Snapshot =>
    ({
      ready: true,
      damaged: false,
      certs: [{ fp: 'A', name: 'Root', decision: 'yes', group: 'g', to: '2040' }],
      tools: [t('node', 'ok')],
      sources: [],
      fresh: [],
      ...more,
    }) as unknown as Snapshot;
  const all = (more: object) => matters(s(more)).map((m) => m.is);
  const wait = { fp: 'B', name: 'New', decision: 'wait', group: 'g', to: '2041' };
  const yes = { fp: 'A', name: 'Root', decision: 'yes', group: 'g', to: '2040' };

  it('пусто только тогда, когда всё на месте', () => {
    expect(all({})).toEqual([]);
    expect(all({ ready: false, tools: [t('node', 'lost')] })).toEqual([]);
    expect(all({ damaged: true, ready: false })).toEqual(['damaged']);
    for (const [name, more] of Object.entries({
      torn: { tools: [t('keychain', 'none', trouble('left', { fp: 'B', certs: ['New'] }))] },
      gone: { certs: [{ ...yes, goneAt: '2026' }] },
      lost: { tools: [t('node', 'lost')] },
      wait: { certs: [yes, wait] },
      left: { tools: [t('java', 'ok', trouble('left'))] },
      help: { tools: [t('node', 'own', trouble('own'))] },
      site: { tools: [t('node', 'ok', trouble('site'))] },
      deaf: { sources: [{ problem: { told: true } }] },
      off: { tools: [t('node', 'off')] },
      fresh: { fresh: ['node'] },
    }))
      expect(all(more), name).toEqual([name]);
  });
  it('всё сразу: лишнее доверие первым, новый терминал последним', () => {
    expect(
      all({
        certs: [{ ...yes, goneAt: '2026' }, wait],
        tools: [
          t('keychain', 'ok', trouble('left', { fp: 'B', certs: ['New'] })),
          t('java', 'lost'),
          t('brew', 'ok', trouble('left')),
          t('node', 'admin', trouble('admin')),
          t('python', 'ok', trouble('site')),
          t('uv', 'off'),
        ],
        sources: [{ problem: { told: true } }],
        fresh: ['node'],
      }),
    ).toEqual(['torn', 'gone', 'lost', 'wait', 'left', 'help', 'site', 'deaf', 'off', 'fresh']);
  });
  it('случайный сбой репозитория и оставленное как есть делами не считает', () => {
    expect(all({ sources: [{ problem: { told: false } }] })).toEqual([]);
    const tools = [t('node', 'own', { ...trouble('own'), accepted: true }), t('java', 'sealed', trouble('sealed'))];
    expect(all({ tools })).toEqual([]);
    expect(except(s({ tools })).map((x) => x.id)).toEqual(['node', 'java']);
  });
  it('без установленных сертификатов команды не нужны, а остаток после удаления виден', () => {
    expect(all({ certs: [], tools: [t('node', 'none', trouble('own'))] })).toEqual([]);
    expect(all({ certs: [], tools: [t('java', 'none', trouble('left'))] })).toEqual(['left']);
  });
  it('замену узнаёт по имени, а безымянные не сравнивает', () => {
    const c = (fp: string, name: unknown, to: string, decision = 'yes') =>
      ({ fp, name, to, decision, group: 'g' }) as Snapshot['certs'][number];
    const old = c('A', 'Root CA 2012', '2027');
    expect(replacement([old, c('B', 'Root CA 2027', '2040', 'no'), c('C', 'Root CA G3', '2045')], old)?.fp).toBe('C');
    expect(replacement([old, c('B', 'Other CA 2027', '2040')], old)).toBeUndefined();
    const none = c('D', { k: 'x' }, '2027');
    expect(replacement([none, c('E', { k: 'x' }, '2040')], none)).toBeUndefined();
  });
});

describe.concurrent('новый терминал', () => {
  it('нужен после первого сертификата, а после второго уже нет', async () => {
    const e = new Mac().engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a);
    expect(e.snapshot().fresh).toEqual(['node', 'python', 'uv']);
    expect(is(e)).toEqual(['fresh']);
    e.gotIt();
    expect(is(e)).toEqual([]);
    await add(e, b);
    expect(is(e)).toEqual([]);
  });
  it('нужен снова, если строку убрали, а Yakor её вернул, в том числе при запуске', async () => {
    const mac = new Mac();
    await add(mac.engine(), cert('A'));
    writeFileSync(join(mac.home, '.zshenv'), '');
    const e = mac.engine();
    await e.start();
    await e.check();
    expect(e.snapshot().fresh).toEqual(['node', 'python', 'uv']);
  });
  it('не поможет в fish и при закрытом ~/.zshenv: там нужны руки человека', async () => {
    const look = async (mac: Mac) => {
      const e = mac.engine();
      await add(e, cert('A'));
      expect(e.snapshot().fresh).toEqual([]);
      expect(is(e)).toEqual(['help']);
    };
    const fish = new Mac();
    fish.shell = '/opt/homebrew/bin/fish';
    await look(fish);
    await shutShell(look);
  });
  it('отказ в окне macOS о терминале не заикается', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const f = join(tmp(), 'ca.pem');
    const c = cert('A');
    writeFileSync(f, c.pem);
    await e.addFile(f);
    mac.deny = true;
    await e.approve(c.fp, c.fp);
    expect(e.snapshot().fresh).toEqual([]);
    expect(is(e)).toEqual(['wait']);
  });
  it('удаление о нём забывает и говорит, что убрано всё', async () => {
    const e = new Mac().engine();
    await add(e, cert('A'));
    await e.wipe();
    expect(e.snapshot()).toMatchObject({
      fresh: [],
      certs: [],
      wiped: 'Теперь приложение можно удалить. Уже открытые терминалы откройте заново',
    });
    expect(is(e)).toEqual([]);
  });
  it('о прошлом удалении не напоминает, когда в этот раз осталось чужое', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    await e.wipe();
    expect(e.snapshot().wiped).toBeDefined();
    // Дальше тот же корень поставил MDM.
    mac.chain.set(c.fp, Buffer.from(''));
    mac.system.add(c.fp);
    await add(e, c);
    await e.wipe();
    expect(e.snapshot().wiped).toBeUndefined();
  });
  it('если что-то осталось, «убрал всё» не говорит', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('A'));
    await keepBrew(mac, () => e.wipe());
    expect(e.snapshot().wiped).toBeUndefined();
    expect(is(e)).toEqual(['left']);
  });
});

describe.concurrent('что сделать самому', () => {
  const NODE = 'export NODE_EXTRA_CA_CERTS=';
  it('о своей переменной говорит то, что знает', async () => {
    const [a, b] = [cert('A'), cert('B')];
    const own = join(tmp(), 'own.pem');
    writeFileSync(own, a.pem);
    const less = new Mac({ zshenv: `${NODE}${own}\n` }).engine();
    await add(less, a);
    expect(tool(less, 'node').trouble).toBeUndefined();
    await add(less, b);
    expect(tool(less, 'node').trouble).toMatchObject({
      kind: 'own',
      text: expect.stringMatching(/~\/\.zshenv, но в том файле не хватает/) as string,
    });
    // Папку не прочесть как файл, но она есть: убирать рабочую строку не советуем.
    const dir = new Mac({ zshenv: `export REQUESTS_CA_BUNDLE=${tmp()}\n` }).engine();
    await add(dir, a);
    expect(tool(dir, 'python').trouble).toMatchObject({
      kind: 'own',
      text: expect.not.stringContaining('такого файла нет') as string,
    });
    const none = new Mac({ zshenv: `${NODE}/no/such.pem\nexport UV_SYSTEM_CERTS=0\n` }).engine();
    await add(none, a);
    expect(tool(none, 'node').trouble).toMatchObject({ text: expect.stringContaining('такого файла нет') as string });
    expect(tool(none, 'uv').trouble).toMatchObject({
      text: expect.stringContaining('выключили для uv связку') as string,
    });
  });
  it('команду от строки отличает, а у чужой оболочки проверить не обещает', async () => {
    const fish = new Mac();
    fish.shell = '/opt/homebrew/bin/fish';
    const f = fish.engine();
    await add(f, cert('A'));
    const no = tool(f, 'node').trouble!;
    expect(no.command).toMatch(/^set -Ux NODE_EXTRA_CA_CERTS \//);
    expect([no.line, no.unseen]).toEqual([undefined, undefined]);
    for (const { trouble } of f.snapshot().tools) {
      const m = /^set -Ux (\S+) (.+)$/.exec(trouble?.command ?? '');
      if (m) fish.fish[m[1]!] = m[2]!;
    }
    await f.check();
    expect(is(f)).toEqual([]);

    await shutShell(async (mac) => {
      const s = mac.engine();
      await add(s, cert('A'));
      expect(tool(s, 'node').trouble).toMatchObject({ line: true });
      // Одна строка на всех: на обзоре она должна быть одна.
      expect(tool(s, 'node').trouble!.command).toBe(tool(s, 'uv').trouble!.command);
    });

    const other = new Mac();
    other.shell = '/opt/homebrew/bin/nu';
    const o = other.engine();
    await add(o, cert('A'));
    expect(tool(o, 'node').trouble).toMatchObject({ line: true, unseen: true });
  });
});

describe.concurrent('«Оставить как есть»', () => {
  const zshenv = 'export NODE_EXTRA_CA_CERTS=/no/such.pem\n';
  it('переживает перезапуск и отменяется из истории', async () => {
    const mac = new Mac({ zshenv });
    const e = mac.engine();
    await add(e, cert('A'));
    e.gotIt();
    expect(is(e)).toEqual(['help']);
    const r = e.accept(['node']);
    expect(r).toMatchObject({ ok: true, text: 'Node.js: оставлено как есть' });
    expect(is(e)).toEqual([]);
    const again = mac.engine();
    await again.start();
    again.gotIt();
    expect(is(again)).toEqual([]);
    // О новом сертификате для него тоже молчим.
    await add(again, cert('B'));
    expect(is(again)).toEqual([]);
    const { id } = again.snapshot().events.find((x) => x.title === 'Node.js: оставлено как есть')!;
    expect(await again.undo(id)).toMatchObject({ ok: true });
    expect(is(again)).toEqual(['help']);
  });
  it('забывается, когда своя настройка исчезла', async () => {
    const mac = new Mac({ zshenv });
    const e = mac.engine();
    await add(e, cert('A'));
    e.accept(['node']);
    writeFileSync(join(mac.home, '.zshenv'), '');
    await e.check();
    expect(e.store_.state.accepted).toEqual({});
    expect(is(e)).toContain('lost');
  });
  it('принимается и посреди проверки: окно не видит осмотренного наполовину', async () => {
    const mac = new Mac({ zshenv });
    const e = mac.engine();
    await add(e, cert('A'));
    e.gotIt();
    const all = e.snapshot().tools.length;
    const seen = new Set<number>();
    let r: unknown;
    mac.before = () => {
      seen.add(e.snapshot().tools.length);
      r ??= e.accept(['node']);
    };
    await e.check();
    mac.before = undefined;
    expect([...seen]).toEqual([all]);
    expect(r).toMatchObject({ ok: true });
    expect(is(e)).toEqual([]);
  });
  it('не принимается для лишнего доверия, исправного и незнакомого', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('A'));
    for (const id of ['node', 'нет такого']) expect(e.accept([id])).toMatchObject({ ok: false });
    await keepBrew(mac, () => e.wipe());
    const id = tool(e, 'brew').id;
    expect(e.accept([id])).toMatchObject({ ok: false, text: expect.stringContaining('молчать не может') as string });
    expect(is(e)).toEqual(['left']);
  });
  it('данные 1.0 открываются, кривое поле отбрасывается', async () => {
    const mac = new Mac({ zshenv });
    const e = mac.engine();
    await add(e, cert('A'));
    const file = join(mac.home, 'data/state.json');
    for (const accepted of [undefined, 'x', [], { node: 5 }]) {
      writeFileSync(file, JSON.stringify({ ...e.store_.state, accepted }));
      const old = mac.engine();
      expect(old.store_.damaged).toBe(false);
      expect(old.store_.state.accepted).toEqual({});
    }
  });
  it('просьба проверяется до движка', () => {
    expect(valid('accept', { tools: ['node'] })).toBe(true);
    for (const bad of [{ tools: [] }, { tools: 'node' }, { tools: [1] }, { tool: 'node' }, null])
      expect(valid('accept', bad)).toBe(false);
  });
});
