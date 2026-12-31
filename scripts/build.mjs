// Сборка: main и движок одним файлом каждый, без node_modules в готовом приложении. Окно собирает Vite.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build as vite } from 'vite';

rmSync('dist', { recursive: true, force: true });
const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron'],
  legalComments: 'none',
  logLevel: 'warning',
  minifySyntax: true,
};
// Внутри `electron-updater` — CommonJS, ему нужен `require`.
const banner = { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" };
const test = process.argv.includes('--test');
await Promise.all([
  build({ ...common, banner, format: 'esm', entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.js' }),
  build({ ...common, banner, format: 'esm', entryPoints: ['src/engine/index.ts'], outfile: 'dist/engine/index.js' }),
  build({ ...common, format: 'cjs', entryPoints: ['src/main/preload.ts'], outfile: 'dist/main/preload.cjs' }),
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
  vite({ logLevel: 'warn' }),
]);
mkdirSync('dist/assets', { recursive: true });
cpSync('build/tray', 'dist/assets', { recursive: true });
