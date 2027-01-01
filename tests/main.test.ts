import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '../src/engine/engine.ts';
import { say } from '../src/i18n/say.ts';
import { PAGE } from '../src/main/page.ts';
import type { Lang } from '../src/shared/langs.ts';
import type { Snapshot } from '../src/shared/model.ts';
import { fake } from './support/electron.ts';

let mac: ReturnType<typeof fake>;
beforeEach(async () => {
  vi.resetModules();
  mac = fake();
  vi.doMock('electron', () => mac.electron);
  // Адреса выпусков у проверяемой копии нет, поэтому обновлять ей нечем.
  (process as { resourcesPath?: string }).resourcesPath = '/нет/такой/папки';
  await import('../src/main/index.ts');
  await vi.waitFor(() => expect(mac.trays).toHaveLength(1));
});
const yes = { fp: 'A', name: 'Root', decision: 'yes', group: 'g', to: '2040' };
const wait = { ...yes, fp: 'B', decision: 'wait' };
const tool = (pair: string) => ({ id: 'node', name: 'Node.js', pairs: { A: pair } });
const settings = { login: true, autoUpdate: true };
const tell = (more: object = {}) =>
  mac.children[0]!.say({
    tell: 'changed',
    value: { ready: true, damaged: false, lang: 'ru', certs: [yes], tools: [tool('ok')], sources: [], fresh: [], settings, mine: false, ...more } as unknown as Snapshot, // prettier-ignore
  });
const tray = () => mac.trays[0]!;

describe('значок в строке меню', () => {
  it.each([
    [{}, 'trayTemplate.png', 'Yakor: всё на месте'],
    [{ certs: [] }, 'trayTemplate.png', 'Yakor: сертификатов компании нет'],
    [{ certs: [yes, wait] }, 'trayMarkTemplate.png', 'Yakor: сертификат ждёт сверки'],
    [{ tools: [tool('lost')] }, 'trayMarkTemplate.png', 'Yakor: Node.js не доверяет сертификатам'],
    [{ certs: [{ ...yes, goneAt: '2027' }] }, 'trayMarkTemplate.png', 'Yakor: компания убрала сертификат'],
    [{ sources: [{ problem: { told: true } }] }, 'trayMarkTemplate.png', 'Yakor: репозиторий не читается'],
    [{ damaged: true }, 'trayMarkTemplate.png', 'Yakor: данные не прочитались'],
    // Это решил сам человек или осталось открыть терминал: звать не о чем.
    [{ tools: [tool('off')] }, 'trayTemplate.png', 'Yakor: настройка отменена вами'],
    [{ fresh: ['node'] }, 'trayTemplate.png', 'Yakor: откройте новый терминал'],
    [{ ready: false }, 'trayTemplate.png', 'Yakor'],
  ])('%j → %s, %s', (more, image, tip) => {
    tell(more);
    expect(tray().images.at(-1)).toBe(image);
    expect(tray().tip).toBe(tip);
  });
  it('точка появляется и пропадает, а без перемен значок не перерисовывает', () => {
    tell();
    tell({ certs: [yes, wait] });
    tell({ certs: [yes, wait] });
    tell();
    expect(tray().images).toEqual(['trayTemplate.png', 'trayMarkTemplate.png', 'trayTemplate.png']);
  });
  it('подсказка идёт за языком, который выбрали в настройках', () => {
    tell({ lang: 'en' });
    expect(tray().tip).toMatch(/^Yakor: [a-z ]+$/i);
  });
  it('окошко открывается под значком, а второе нажатие его прячет', () => {
    tray().emit('click');
    const [pop] = mac.windows;
    expect(pop!.url).toBe(`${PAGE}#tray`);
    expect(pop!.place).toEqual([845, 28]);
    expect(pop!.isVisible()).toBe(true);
    tray().emit('click');
    expect(pop!.isVisible()).toBe(false);
    tray().emit('click');
    expect(mac.windows).toHaveLength(1);
    pop!.emit('blur');
    expect(pop!.isVisible()).toBe(false);
  });
});

it('окошко закрыли через ⌘W: и значок, и главное окно открываются дальше', () => {
  tray().emit('click');
  mac.windows[0]!.close();
  tray().emit('click');
  expect(mac.windows).toHaveLength(2);
  expect(mac.windows[1]!.isVisible()).toBe(true);
  mac.windows[1]!.close();
  mac.app.emit('activate');
  expect(mac.windows.map((w) => w.url)).toEqual([`${PAGE}#tray`, `${PAGE}#tray`, PAGE]);
});

describe('запуск при входе', () => {
  it('включается с первым сертификатом и выключается, когда поддерживать нечего', () => {
    tell({ certs: [] });
    tell({ certs: [wait] });
    expect(mac.login.set).toEqual([]);
    tell();
    tell();
    expect(mac.login.set).toEqual([true]);
    // Сертификатов нет, но в инструментах остался след: его ещё надо убрать.
    tell({ certs: [], mine: true });
    expect(mac.login.on).toBe(true);
    tell({ certs: [] });
    expect(mac.login.set).toEqual([true, false]);
  });
  it('слушается настройки', () => {
    tell();
    tell({ settings: { ...settings, login: false } });
    expect(mac.login.set).toEqual([true, false]);
  });
  it('непрочитанные данные ничего не меняют', () => {
    tell();
    tell({ ready: false, certs: [] });
    tell({ damaged: true, certs: [] });
    expect(mac.login.set).toEqual([true]);
  });
});

describe('уведомление', () => {
  const note = (go?: string) => {
    const value: Note = { title: say('log.keptText'), text: say('log.keptText'), ...(go && { go: go as 'home' }) };
    mac.children[0]!.say({ tell: 'notify', value, lang: 'ru' as Lang });
    return mac.notes.at(-1)!;
  };
  const went = () => mac.windows[0]!.webContents.sent.filter(([c]) => c === 'go').map(([, to]) => to);
  it('открывает окно там, о чём говорит, когда страница загрузилась', () => {
    const x = note('certs');
    expect(mac.windows).toHaveLength(0);
    x.emit('click');
    expect(mac.windows[0]!.url).toBe(PAGE);
    expect(went()).toEqual([]);
    mac.windows[0]!.webContents.emit('did-finish-load');
    expect(went()).toEqual(['certs']);
    // Окно уже открыто: переходит сразу.
    note('log').emit('click');
    expect(went()).toEqual(['certs', 'log']);
    expect(mac.windows).toHaveLength(1);
  });
  it('из двух нажатий подряд, пока окно грузится, побеждает последнее', () => {
    note('certs').emit('click');
    note('log').emit('click');
    expect(went()).toEqual([]);
    mac.windows[0]!.webContents.emit('did-finish-load');
    expect(went()).toEqual(['log']);
  });
  it('без адреса и с незнакомым ведёт на обзор', () => {
    note().emit('click');
    mac.windows[0]!.webContents.emit('did-finish-load');
    note('https://example.com').emit('click');
    expect(went()).toEqual(['home', 'home']);
  });
});

describe('выход', () => {
  const quit = () => {
    const e = { stopped: false, preventDefault: () => void (e.stopped = true) };
    mac.app.emit('before-quit', e);
    return e.stopped;
  };
  const page = { senderFrame: { parent: null, url: PAGE } };
  it('обычная проверка его не держит', () => {
    void Promise.resolve(mac.handlers.get('ask')!(page, 'check', null)).catch(() => {});
    expect(quit()).toBe(false);
    expect(mac.children[0]!.killed).toBe(true);
  });
  it('начатое изменение сначала дописывается', async () => {
    const [engine] = mac.children;
    void Promise.resolve(mac.handlers.get('ask')!(page, 'fix', null)).catch(() => {});
    expect(quit()).toBe(true);
    expect(engine!.killed).toBe(false);
    // Второе ⌘Q ничего не ускоряет.
    expect(quit()).toBe(true);
    engine!.answer('idle');
    await vi.waitFor(() => expect(engine!.killed).toBe(true));
    expect(mac.app.quits).toBe(0);
    engine!.emit('exit');
    await vi.waitFor(() => expect(mac.app.quits).toBe(1));
    expect(quit()).toBe(false);
  });
});

it('просьбу слушает только от своей страницы', () => {
  const ask = mac.handlers.get('ask')!;
  const from = (url: string, parent: unknown = null) => ({ senderFrame: { parent, url } });
  for (const e of [from('https://example.com'), from(PAGE, {}), from(`${PAGE}?x`), { senderFrame: null }])
    expect(() => ask(e, 'check', null)).toThrow('отклонена');
  expect(() => ask(from(PAGE), 'idle', null)).toThrow('отклонена');
  expect(mac.children[0]!.asked.map((m) => m.type)).toEqual(['snapshot']);
});
