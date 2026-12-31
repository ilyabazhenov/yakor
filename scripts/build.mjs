// Сборка: main и движок одним файлом каждый, без node_modules в готовом приложении. Окно собирает Vite.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build as vite } from 'vite';
import { collector, writeLicenses } from './licenses.mjs';

rmSync('dist', { recursive: true, force: true });
/** Пробное обновление идёт с одноразовыми ключами. Выпуск с ними не собрать: scripts/release.mjs эту переменную не пропускает. */
const trial = process.env.YAKOR_TRIAL_KEYS;
const keys = {
  name: 'trial-keys',
  setup: (b) =>
    trial && b.onLoad({ filter: /update-keys\.ts$/ }, () => ({ contents: `export const UPDATE_KEYS = ${trial}` })),
};
const common = {
  plugins: [keys],
  bundle: true,
  platform: 'node',
  target: 'node22',
  // Иначе иероглифы превратятся в `\uXXXX`, и проверка на утечки примет их за ключи.
  charset: 'utf8',
  external: ['electron'],
  legalComments: 'none',
  logLevel: 'warning',
  minifySyntax: true,
  metafile: true,
};
// Внутри `electron-updater` — CommonJS, ему нужен `require`.
const banner = { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" };
const test = process.argv.includes('--test');
const used = collector();
const ship = (options) => build({ ...common, ...options }).then(used.esbuild);
await Promise.all([
  ship({ banner, format: 'esm', entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.js' }),
  ship({ banner, format: 'esm', entryPoints: ['src/engine/index.ts'], outfile: 'dist/engine/index.js' }),
  ship({ format: 'cjs', entryPoints: ['src/main/preload.ts'], outfile: 'dist/main/preload.cjs' }),
  ...(test
    ? [
        build({
          ...common,
          banner,
          format: 'esm',
          entryPoints: ['tests/support/fake-engine.ts'],
          outfile: 'dist-test/engine.mjs',
        }),
      ]
    : []),
  vite({ logLevel: 'warn', plugins: [used.vite] }),
]);
mkdirSync('dist/assets', { recursive: true });
cpSync('build/tray', 'dist/assets', { recursive: true });
writeLicenses(used.files, 'dist/LICENSES.yakor.txt');
