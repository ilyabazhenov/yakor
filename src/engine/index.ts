/** Точка входа движка: отдельный процесс, чтобы `keytool` и `git` не подвешивали окно. */
import { existsSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import { findGit } from '../platform/mac/git.ts';
import { Keychain } from '../platform/mac/keychain.ts';
import { systemRoots } from '../platform/mac/roots.ts';
import { ShellEnv } from '../platform/mac/shell-env.ts';
import { places } from '../platform/places.ts';
import { isLang } from '../shared/langs.ts';
import { run } from '../platform/run.ts';
import { GitSource } from '../sources/git.ts';
import { IssuerSource } from '../sources/issuer.ts';
import { BrewTool } from '../tools/homebrew.ts';
import { JavaTool } from '../tools/java.ts';
import { NodeTool } from '../tools/node.ts';
import { PythonTool } from '../tools/python.ts';
import { UvTool } from '../tools/uv.ts';
import { Engine, type Deps } from './engine.ts';
import { serve, type Port } from './serve.ts';
import { Store } from './store.ts';
import { watching } from './watching.ts';

const data = process.argv[2];
if (!data) throw new Error('Нет папки для данных');

const at = places();
const env = new ShellEnv(run, at);
const keychain = new Keychain(run, `macOS ${process.argv[3] ?? release()}`, existsSync(join(at.apps, 'Docker.app')));
const deps: Deps = {
  store: new Store(data),
  keychain,
  env,
  git: new GitSource({ run, dir: data, find: () => findGit(run), proxy: () => env.proxy() }),
  issuer: new IssuerSource({ proxy: () => env.proxy() }),
  run,
  places: at,
  system: `macOS ${process.argv[3] ?? ''}`.trim(),
  lang: isLang(process.argv[4]) ? process.argv[4] : 'en',
  tools: [
    new NodeTool(at, env),
    new JavaTool(at, run),
    new PythonTool(at, env, () => systemRoots(run)),
    new UvTool(at, env, run, () => engine.inKeychain()),
    new BrewTool(at),
  ],
};
const engine: Engine = new Engine(deps);

serve(engine, deps, (process as unknown as { parentPort: Port }).parentPort, watching(engine));
