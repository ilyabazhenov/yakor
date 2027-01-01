import { createPackage } from '@electron/asar';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

interface Config {
  inside: RegExp[];
}
const common = '../scripts/kit/app-check.mjs';
const own = '../scripts/app-check.mjs';
const { layout, readConfig } = (await import(common)) as {
  layout: (app: string, config: Config) => string[];
  readConfig: (text: string) => Config;
};
const { strict } = (await import(own)) as { strict: (app: string, words: RegExp[]) => string[] };
const { default: settings } = (await import('../scripts/app-check.json')) as { default: object };
const config = readConfig(JSON.stringify(settings));

const root = mkdtempSync(join(tmpdir(), 'yakor-app-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** Папка, похожая на собранный Yakor. `code` попадёт в app.asar. */
async function make(code = 'export {};', more: Record<string, string> = {}): Promise<string> {
  const dir = join(root, `a${n++}`);
  const app = join(dir, 'Yakor.app');
  const put = (f: string, text: string) => {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  };
  put(join(dir, 'src/dist/main/index.js'), code);
  const files = {
    'Info.plist': '',
    PkgInfo: '',
    'MacOS/Yakor': '',
    'Frameworks/Yakor Helper.app/Contents/MacOS/Yakor Helper': '',
    'Resources/ru.lproj/InfoPlist.strings': '',
    'Resources/app-update.yml': 'provider: github\n',
    'Resources/LICENSES.yakor.txt': 'Автор <ivan@petrov.ru>', // leak-ok
    ...more,
  };
  for (const [f, text] of Object.entries(files)) put(join(app, 'Contents', f), text);
  await createPackage(join(dir, 'src'), join(app, 'Contents/Resources/app.asar'));
  return app;
}

describe('готовое приложение', () => {
  it('обычный состав проходит', async () => {
    const app = await make();
    expect(layout(app, config)).toEqual([]);
    expect(strict(app, [])).toEqual([]);
  });

  it.each([
    'extra/run.sh',
    'MacOS/helper',
    'Frameworks/libevil.dylib',
    'Frameworks/Yakor Helper.app/Contents/MacOS/evil',
    'Resources/evil.js',
  ])('видит лишнее: %s', async (f) => {
    const bad = layout(await make(undefined, { [f]: 'x' }), config);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('лишнее в приложении');
  });

  it.each([
    ['почта', ['ivan', 'petrov.ru'].join('@')],
    ['личный путь', ['', 'Users', 'petrov', 'x'].join('/')],
    ['внутренний адрес', ['10', '20', '30', '40'].join('.')],
  ])('в своём коде не терпит: %s', async (kind, text) => {
    expect(strict(await make(`// ${text}`), [])).toEqual([`dist/main/index.js:1: ${kind}`]);
  });

  it('видит лишний язык, пропажу лицензий и утечку в настройках обновлений', async () => {
    const app = await make(undefined, {
      'Resources/it.lproj/InfoPlist.strings': '',
      'Resources/app-update.yml': `url: http://${['10', '20', '30', '40'].join('.')}/\n`,
    });
    rmSync(join(app, 'Contents/Resources/LICENSES.yakor.txt'));
    expect(strict(app, [])).toEqual([
      'лишний язык: it.lproj',
      'нет лицензий: LICENSES.yakor.txt',
      'app-update.yml:1: внутренний адрес',
    ]);
  });

  it('сборка проходит и общую проверку, и строгую', async () => {
    vi.resetModules();
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.doMock('../scripts/kit/app-check.mjs', () => ({ problems: () => Promise.resolve(['общая']) }));
    try {
      const { problems } = (await import(own)) as { problems: (app: string) => Promise<string[]> };
      const app = await make(undefined, { 'Resources/it.lproj/InfoPlist.strings': '' });
      expect(await problems(app)).toEqual(['общая', 'лишний язык: it.lproj']);
    } finally {
      vi.doUnmock('../scripts/kit/app-check.mjs');
      vi.unstubAllEnvs();
    }
  });

  it('в app.asar только файлы сборки', () => {
    const fits = (f: string) => config.inside.some((r) => r.test(f));
    expect(['dist/main/index.js', 'dist/renderer/assets/a-1.woff2', 'package.json'].every(fits)).toBe(true);
    expect(['dist/main/index.js.map', '.env', 'node_modules/a/index.js', 'x/package.json'].some(fits)).toBe(false);
  });
});
