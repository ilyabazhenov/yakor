import type { AppUpdater, UpdateInfo } from 'electron-updater';
import { check, newer, type Release } from '../core/release.ts';
import type { News, UpdateView } from '../shared/bridge.ts';
import { UPDATE_KEYS } from '../shared/update-keys.ts';

const HOUR = 3_600_000;
const LIMIT = 20_000;
/** `electron-updater` всегда шлёт номер установки. У всех он одинаковый, поэтому никого не различает. */
const NOBODY = '00000000-0000-0000-0000-000000000000';

class Forged extends Error {}

/** Что нового: пункты под заголовками `en` и `ru` из описания выпуска. Без заголовков список один на всех. */
export function notes(raw: unknown): News {
  const html = Array.isArray(raw)
    ? raw.map((x: { note?: string | null }) => x.note ?? '').join('\n')
    : typeof raw === 'string'
      ? raw
      : '';
  const part = (lang: string) =>
    items(new RegExp(`<h2[^>]*>(?:<[^>]*>|\\s)*${lang}\\s*<([\\s\\S]*?)(?=<h2|$)`, 'i').exec(html)?.[1] ?? html);
  return { en: part('en'), ru: part('ru') };
}
function items(html: string): string[] {
  return [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)]
    .map((m) =>
      m[1]!
        .replace(/<[^>]*>/g, '')
        .replace(
          /&(lt|gt|quot|#39|amp);/g,
          (_, e: string) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[e]!,
        )
        .trim()
        .slice(0, 200),
    )
    .filter(Boolean)
    .slice(0, 5);
}

export class Updates {
  view: UpdateView;
  private auto = true;
  private going = false;
  private leaving = false;
  private release: Release | null = null;
  private readonly d: {
    version: string;
    updater: AppUpdater | null;
    changed: (v: UpdateView) => void;
    /** Установщик Apple внутри Electron. Только он знает, что подпись приложения сошлась и версия распакована. */
    native: { on(event: 'update-downloaded', f: () => void): unknown };
    ready: () => Promise<void>;
    /** Перезапуск сорвался: приложение остаётся, движок нужен снова. */
    stay: () => void;
  };

  constructor(d: Updates['d']) {
    this.d = d;
    this.view = { phase: d.updater ? 'current' : 'off', version: d.version };
    const u = d.updater;
    if (!u) return;
    u.logger = null;
    u.allowPrerelease = false;
    u.autoDownload = false;
    // Скачанное ставится при выходе, кто бы ни просил скачать. Выключатель решает только, качать ли самому.
    u.autoInstallOnAppQuit = true;
    u.disableWebInstaller = true;
    Object.defineProperty(u, 'stagingUserIdPromise', { value: { value: Promise.resolve(NOBODY) } });
    // После выбора канала: сам канал включает откат на старые версии.
    u.allowDowngrade = false;
    const system = u.isUpdateSupported?.bind(u);
    // Это описание потом и скачивают, поэтому проверка стоит здесь. Отказ — ошибка, а не «обновлений нет».
    u.isUpdateSupported = async (info: UpdateInfo) => {
      // Более старую и ту же версию отсеет сам electron-updater: это не подделка.
      if (info.version === d.version || newer(d.version, info.version)) return true;
      try {
        this.release = check(
          info as unknown as Record<string, unknown>,
          { version: d.version, platform: process.platform, arch: process.arch },
          UPDATE_KEYS,
        );
      } catch {
        throw new Forged();
      }
      return system ? await system(info) : true;
    };
    u.on('update-available', (i) => {
      this.put({
        phase: this.auto ? 'loading' : 'found',
        next: i.version,
        percent: 0,
        notes: notes(i.releaseNotes),
        released: this.release?.date,
      });
      if (this.auto) void this.load();
    });
    u.on('update-not-available', () => this.put({ phase: 'current' }));
    u.on('download-progress', (p) => this.put({ percent: Math.floor(p.percent) }));
    u.on('update-downloaded', () => this.put({ phase: 'loading', percent: 100 }));
    d.native.on('update-downloaded', () => this.put({ phase: 'ready' }));
    u.on('error', (e) => this.fail(e));
  }
  private put(p: Partial<UpdateView>): void {
    this.view = { ...this.view, ...p };
    this.d.changed(this.view);
  }
  private fail(e: unknown): void {
    const text = String((e as Error)?.message);
    const phase =
      e instanceof Forged || /sha512 checksum mismatch|code signature|not signed/i.test(text)
        ? 'forged'
        : /read-only volume/i.test(text)
          ? 'place'
          : /net::ERR_|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|timeout|timed out/i.test(text)
            ? 'offline'
            : 'failed';
    this.put({ phase });
    if (!this.leaving) return;
    this.leaving = false;
    this.d.stay();
  }

  start(auto: boolean): void {
    this.auto = auto;
    if (!this.d.updater) return;
    void this.check();
    setInterval(() => void this.check(), HOUR).unref();
  }
  setAuto(auto: boolean): void {
    if (auto === this.auto) return;
    this.auto = auto;
    if (auto && this.view.phase === 'found') void this.load();
  }
  async check(): Promise<void> {
    const u = this.d.updater;
    if (!u || this.going || this.view.phase === 'loading' || this.view.phase === 'ready') return;
    this.going = true;
    this.put({ phase: 'checking' });
    try {
      // Своего предела у проверки нет: на недоступной сети она висит минутами.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        u.checkForUpdates(),
        new Promise((_, no) => (timer = setTimeout(() => no(new Error('timeout')), LIMIT))),
      ]).finally(() => clearTimeout(timer));
      if (this.view.phase === 'checking') this.put({ phase: 'current' });
    } catch (e) {
      this.fail(e);
    } finally {
      this.going = false;
      this.put({ checkedAt: new Date().toISOString() });
    }
  }
  async load(): Promise<void> {
    if (!this.d.updater) return;
    this.put({ phase: 'loading', percent: 0 });
    await this.d.updater.downloadUpdate().catch((e: unknown) => this.fail(e));
  }
  /** Сначала движок заканчивает начатое, потом перезапуск. */
  async restart(): Promise<void> {
    if (this.view.phase !== 'ready' || !this.d.updater) return;
    this.leaving = true;
    await this.d.ready();
    this.d.updater.quitAndInstall(true, true);
  }
}
