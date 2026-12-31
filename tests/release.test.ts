import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppUpdater } from 'electron-updater';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { check, newer } from '../src/core/release.ts';

interface Signer {
  pair: () => { open: string; secret: string };
  read: (t: string) => Record<string, unknown>;
  zipOnly: (t: string) => string;
  signFile: (f: string, secret: string, keys: string[]) => void;
}
const signer = '../scripts/release-sign.mjs';
const { pair, read, signFile } = (await import(signer)) as Signer;
const [ours, spare, foreign] = [pair(), pair(), pair()];
const KEYS = [ours.open, spare.open];
const now = { version: '0.1.0', platform: 'darwin' };
const YML = `version: 0.2.0
files:
  - url: Yakor-0.2.0-universal.zip
    sha512: AAAA==
    size: 100
  - url: Yakor-0.2.0-universal.dmg
    sha512: BBBB==
    size: 200
path: Yakor-0.2.0-universal.zip
sha512: AAAA==
releaseDate: '2026-12-31T10:00:00.000Z'
`;
function signed(secret = ours.secret, keys = KEYS): Record<string, unknown> {
  const f = join(mkdtempSync(join(tmpdir(), 'yakor-test-')), 'latest-mac.yml');
  writeFileSync(f, YML);
  signFile(f, secret, keys);
  const text = readFileSync(f, 'utf8');
  return { ...read(text), yakorSignature: /^yakorSignature: (.+)$/m.exec(text)![1] };
}

describe('описание выпуска', () => {
  it('подходит с рабочим и запасным ключом, dmg в нём нет', () => {
    for (const k of [ours, spare])
      expect(check(signed(k.secret), now, KEYS)).toMatchObject({
        version: '0.2.0',
        file: 'Yakor-0.2.0-universal.zip',
        size: 100,
      });
  });
  it('любая правка ломает подпись', () => {
    const good = signed();
    const files = good.files as { url: string; sha512: string; size: number }[];
    const bad: Record<string, unknown>[] = [
      { ...good, version: '0.3.0' },
      { ...good, releaseDate: '2027-01-01T00:00:00.000Z' },
      { ...good, files: [{ ...files[0], sha512: 'CCCC==' }] },
      { ...good, files: [{ ...files[0], size: 101 }] },
      { ...good, files: [{ ...files[0], url: 'https://evil.test/x.zip' }] },
      { ...good, files: [...files, ...files] },
      { ...good, files: [] },
      { ...good, yakorSignature: undefined },
      { ...good, yakorSignature: 'AAAA' },
      signed(foreign.secret, [foreign.open]),
    ];
    for (const x of bad) expect(() => check(x, now, KEYS)).toThrow('отклонено');
    expect(() => check(good, { ...now, platform: 'win32' }, KEYS)).toThrow('подпись');
    expect(() => check(good, now, [])).toThrow('подпись');
  });
  it('старую и ту же версию не берёт, даже подписанную', () => {
    for (const version of ['0.2.0', '0.10.0', '1.0.0'])
      expect(() => check(signed(), { ...now, version }, KEYS)).toThrow('не новее');
    expect([newer('0.10.0', '0.9.9'), newer('1.0.0', '1.0.0'), newer('1.0.0-beta.1', '0.1.0')]).toEqual([
      true,
      false,
      false,
    ]);
  });
  it('подписать негодное описание нельзя', () => {
    expect(() => signed(ours.secret, [spare.open])).toThrow('подпись');
  });
});

type Fake = EventEmitter & {
  info: Record<string, unknown> | null;
  downloads: number;
  isUpdateSupported: (x: unknown) => Promise<boolean>;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  quitAndInstall: ReturnType<typeof vi.fn>;
};
describe('обновления', () => {
  async function make() {
    vi.resetModules();
    vi.doMock('../src/shared/update-keys.ts', () => ({ UPDATE_KEYS: KEYS }));
    const { Updates, notes } = await import('../src/main/updates.ts');
    const info: Record<string, unknown> | null = signed();
    const supported: (x: unknown) => Promise<boolean> = () => Promise.resolve(true);
    const u: Fake = Object.assign(new EventEmitter(), {
      info,
      downloads: 0,
      isUpdateSupported: supported,
      // Порядок событий как у electron-updater: сначала проверка описания, потом «есть обновление».
      async checkForUpdates() {
        if (!u.info) throw new Error('net::ERR_INTERNET_DISCONNECTED');
        try {
          await u.isUpdateSupported(u.info);
        } catch (e) {
          u.emit('error', e);
          throw e;
        }
        u.emit(u.info.version === '0.1.0' ? 'update-not-available' : 'update-available', u.info);
      },
      downloadUpdate() {
        u.downloads++;
        u.emit('update-downloaded', u.info);
        return Promise.resolve();
      },
      quitAndInstall: vi.fn(),
    });
    const native = new EventEmitter();
    const stay = vi.fn();
    const ready = vi.fn(() => Promise.resolve());
    const x = new Updates({
      version: '0.1.0',
      updater: u as unknown as AppUpdater,
      changed: () => {},
      native,
      ready,
      stay,
    });
    return { x, u, native, stay, ready, notes };
  }
  it('качает сам, а перезапускает только после движка', async () => {
    const { x, u, native, ready } = await make();
    x.start(true);
    // Скачано, но подпись Apple ещё не проверена: обещать рано.
    await vi.waitFor(() => expect(x.view).toMatchObject({ phase: 'loading', percent: 100 }));
    await x.restart();
    expect(ready).not.toHaveBeenCalled();
    native.emit('update-downloaded');
    expect(x.view.phase).toBe('ready');
    expect(x.view).toMatchObject({ next: '0.2.0', released: '2026-12-31T10:00:00.000Z' });
    ready.mockImplementation(() => (expect(u.quitAndInstall).not.toHaveBeenCalled(), Promise.resolve()));
    await x.restart();
    expect(ready).toHaveBeenCalledOnce();
    expect(u.quitAndInstall).toHaveBeenCalledOnce();
  });
  it('с выключенным автообновлением только сообщает', async () => {
    const { x, u, native } = await make();
    x.setAuto(false);
    x.start(false);
    await vi.waitFor(() => expect(x.view.phase).toBe('found'));
    expect(u.downloads).toBe(0);
    await x.load();
    native.emit('update-downloaded');
    expect(x.view.phase).toBe('ready');
  });
  it('отказ установщика Apple виден, а сорванный перезапуск возвращает движок', async () => {
    const { x, u, native, stay } = await make();
    x.start(true);
    await vi.waitFor(() => expect(x.view.percent).toBe(100));
    u.emit('error', new Error('Cannot update while running on a read-only volume.'));
    expect(x.view.phase).toBe('place');
    u.emit('error', new Error('Code signature at URL file:///x did not pass validation'));
    expect(x.view.phase).toBe('forged');
    u.emit('error', new Error('Cannot find latest-mac.yml in the latest release artifacts: HttpError: 404'));
    expect(x.view.phase).toBe('failed');
    expect(stay).not.toHaveBeenCalled();
    native.emit('update-downloaded');
    await x.restart();
    u.emit('error', new Error('ditto failed'));
    expect(stay).toHaveBeenCalledOnce();
    expect(x.view.phase).toBe('failed');
  });
  it('поддельное описание не качает и называет причину, нет сети — другую', async () => {
    const { x, u } = await make();
    u.info = signed(foreign.secret, [foreign.open]);
    x.start(true);
    await vi.waitFor(() => expect(x.view.phase).toBe('forged'));
    expect(u.downloads).toBe(0);
    u.info = null;
    await x.check();
    expect(x.view.phase).toBe('offline');
  });
  it('пункты «Что нового» чистит от разметки', async () => {
    const { notes } = await make();
    const one = ['Раз два', '<script> &amp;'];
    expect(notes('<ul><li>Раз <b>два</b></li><li>&lt;script&gt; &amp;amp;</li></ul>')).toEqual({ en: one, ru: one });
    expect(notes(null)).toEqual({ en: [], ru: [] });
  });
  it('у каждого языка свои пункты', async () => {
    const { notes } = await make();
    const five = (w: string) => `<ul>${[1, 2, 3, 4, 5].map((n) => `<li>${w} ${n}</li>`).join('')}</ul>`;
    for (const [en, ru] of [
      ['<h2>en</h2>', '<h2>ru</h2>'],
      ['<h2 dir="auto"><a id="en" href="#en"></a>en</h2>', '<h2 dir="auto">\nru</h2>'],
    ]) {
      const news = notes(`${en}\n${five('new')}\n${ru}\n${five('новое')}`);
      expect(news.en).toEqual([1, 2, 3, 4, 5].map((n) => `new ${n}`));
      expect(news.ru).toEqual([1, 2, 3, 4, 5].map((n) => `новое ${n}`));
    }
  });
});
