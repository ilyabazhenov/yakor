import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Known = Record<'c27' | 'c24' | 'c12' | 'vos', { fp: string }> & {
  home: string;
  /** Внутренние сайты сцены `find`. */
  sites: Record<'mac' | 'net' | 'down' | 'public' | 'self' | 'trust', string>;
};
export interface Yakor {
  app: ElectronApplication;
  page: Page;
  data: string;
  known: Known;
  /** Команда поддельному Mac: `deny`, `allow`, `hang`, `break`, `slip`, `typed`, `down`, `up`. */
  order: (what: string) => Promise<void>;
  /** Что «выберет» человек в окне выбора файла. `null` — передумает. */
  willPick: (body: string | null) => Promise<void>;
}
/** Каждый тест получает своё приложение со своим поддельным Mac. */
export const test = base.extend<{ open: (scene: string, env?: Record<string, string>) => Promise<Yakor> }>({
  // eslint-disable-next-line no-empty-pattern
  open: async ({}, use) => {
    const all: { app: ElectronApplication; dirs: string[] }[] = [];
    await use(async (scene, env = {}) => {
      const data = mkdtempSync(join(tmpdir(), 'yakor-e2e-'));
      const app = await _electron.launch({
        args: ['.', `--user-data-dir=${data}`],
        env: {
          ...process.env,
          YAKOR_TEST_ENGINE: join(process.cwd(), 'dist-test/engine.mjs'),
          YAKOR_TEST_SCENE: scene,
          ...env,
        },
      });
      const page = await app.firstWindow();
      await page.locator('h1').first().waitFor({ timeout: 25_000 });
      const known = JSON.parse(readFileSync(join(data, 'test.json'), 'utf8')) as Known;
      all.push({ app, dirs: [data, known.home] });
      const order = async (what: string) => {
        const f = join(data, 'order');
        // Файл появляется сразу с командой: пустой движок прочитал бы и удалил, а команда пропала бы.
        writeFileSync(`${f}.new`, what);
        renameSync(`${f}.new`, f);
        while (existsSync(f)) await new Promise((ok) => setTimeout(ok, 20));
        await new Promise((ok) => setTimeout(ok, 60));
      };
      const willPick = async (body: string | null) => {
        const f = join(data, 'picked.pem');
        if (body !== null) writeFileSync(f, body);
        await app.evaluate((_, x) => void (process.env.YAKOR_TEST_FILE = x), body === null ? '' : f);
      };
      return { app, page, data, known, order, willPick };
    });
    for (const { app, dirs } of all) {
      await app.close();
      // Движок, который тест уронил, поднялся с новым поддельным Mac: убираем оба.
      dirs.push((JSON.parse(readFileSync(join(dirs[0]!, 'test.json'), 'utf8')) as Known).home);
      for (const home of dirs.slice(1)) {
        const shut = join(home, 'brew/etc/ca-certificates');
        if (existsSync(shut)) chmodSync(shut, 0o755);
      }
      for (const d of dirs) rmSync(d, { recursive: true, force: true });
    }
  },
});
export { expect } from '@playwright/test';
