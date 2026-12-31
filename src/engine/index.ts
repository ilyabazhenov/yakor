/** Точка входа движка: отдельный процесс, чтобы `keytool` и `git` не подвешивали окно. */
import { existsSync, watch, type FSWatcher } from 'node:fs';
import { release } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Keychain } from '../platform/mac/keychain.ts';
import { systemRoots } from '../platform/mac/roots.ts';
import { ShellEnv } from '../platform/mac/shell-env.ts';
import { places } from '../platform/places.ts';
import { run } from '../platform/run.ts';
import { GitSource } from '../sources/git.ts';
import { BrewTool } from '../tools/homebrew.ts';
import { JavaTool } from '../tools/java.ts';
import { NodeTool } from '../tools/node.ts';
import { PythonTool } from '../tools/python.ts';
import { UvTool } from '../tools/uv.ts';
import { Engine, type Deps } from './engine.ts';
import { serve, type Port } from './serve.ts';
import { Store } from './store.ts';

const data = process.argv[2];
if (!data) throw new Error('Нет папки для данных');

const at = places();
const env = new ShellEnv(run, at);
const keychain = new Keychain(run, `macOS ${process.argv[3] ?? release()}`, existsSync(join(at.apps, 'Docker.app')));
const deps: Deps = {
  store: new Store(data),
  keychain,
  env,
  git: new GitSource(run, data, () => env.proxy()),
  run,
  places: at,
  system: `macOS ${process.argv[3] ?? ''}`.trim(),
  tools: [
    new NodeTool(at, env),
    new JavaTool(at, run),
    new PythonTool(at, env, () => systemRoots(run)),
    new UvTool(at, env, run, () => engine.inKeychain()),
    new BrewTool(at),
  ],
};
const engine: Engine = new Engine(deps);

let watchers: FSWatcher[] = [];
let later: ReturnType<typeof setTimeout> | undefined;
/** Следим за папками, а не за файлами: при замене файла прежний наблюдатель слепнет. */
function follow(): void {
  for (const w of watchers) w.close();
  watchers = engine.watched().flatMap((file) => {
    try {
      return [
        watch(dirname(file), (_, name) => {
          if (name !== basename(file) || engine.working) return;
          // Homebrew пишет файлы пачкой: ждём, пока уляжется.
          clearTimeout(later);
          later = setTimeout(() => void engine.check({ sources: false, sites: false }).then(follow), 4000);
        }),
      ];
    } catch {
      return [];
    }
  });
}
serve(engine, deps, (process as unknown as { parentPort: Port }).parentPort, follow);
