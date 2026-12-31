import { join } from 'node:path';
import { fpsIn, pem, rootsIn, sure, type Root } from '../core/cert.ts';
import { say } from '../i18n/say.ts';
import { byVersion, list, real, text, writeAtomic } from '../platform/files.ts';
import type { ShellEnv } from '../platform/mac/shell-env.ts';
import type { Places } from '../platform/places.ts';
import type { Cert, Change, Installation, Look, Target } from '../platform/types.ts';
import { existsSync, rmSync } from 'node:fs';

const VAR = 'NODE_EXTRA_CA_CERTS';
export interface Found {
  version: string;
  bin: string;
}

/** Все Node.js в известных местах. Версию читаем из файлов, сами программы не запускаем. */
export function findNodes(at: Places): Found[] {
  const out = new Map<string, Found>();
  const add = (bin: string, version?: string) => {
    const r = real(bin);
    const v =
      version ??
      (r && /\/(\d+\.\d+\.\d+)[^/]*\/bin\/node$/.exec(r)?.[1]) ??
      (r && fromHeader(join(r, '../../include/node/node_version.h')));
    if (r && v && !out.has(r)) out.set(r, { version: v, bin });
  };
  for (const b of at.brew) {
    for (const n of list(join(b, 'opt'))) if (/^node(@\d+)?$/.test(n)) add(join(b, 'opt', n, 'bin/node'));
    add(join(b, 'bin/node'));
  }
  const each = (dir: string, tail: string) =>
    list(join(at.home, dir)).forEach((v) => /^v?\d/.test(v) && add(join(at.home, dir, v, tail), v.replace(/^v/, '')));
  each('.nvm/versions/node', 'bin/node');
  each('.volta/tools/image/node', 'bin/node');
  each('.asdf/installs/nodejs', 'bin/node');
  each('.local/share/mise/installs/node', 'bin/node');
  each('.nodenv/versions', 'bin/node');
  each('Library/Application Support/fnm/node-versions', 'installation/bin/node');
  each('.local/share/fnm/node-versions', 'installation/bin/node');
  return [...out.values()].sort((a, b) => byVersion(a.version, b.version));
}
function fromHeader(file: string): string | undefined {
  const t = text(file);
  const n = (k: string) => t && new RegExp(`#define NODE_${k}_VERSION (\\d+)`).exec(t)?.[1];
  return n('MAJOR') ? `${n('MAJOR')}.${n('MINOR')}.${n('PATCH')}` : undefined;
}

/** Файл с сертификатами и переменная. Связка ключей не подходит: docs/research/macos-trust.md. */
export class NodeTool implements Target {
  private readonly at: Places;
  private readonly env: ShellEnv;
  readonly file: string;

  constructor(at: Places, env: ShellEnv) {
    this.at = at;
    this.env = env;
    this.file = join(at.yakor, 'node.pem');
  }

  detect(): Promise<Installation[]> {
    const all = findNodes(this.at);
    if (!all.length) return Promise.resolve([]);
    const n = all.length;
    const detail = n === 1 ? all[0]!.version : say('tool.versions', { n });
    return Promise.resolve([
      {
        id: 'node',
        kind: 'node',
        name: 'Node.js',
        detail,
        who: say('tool.nodeWho'),
        path: this.file,
        versions: n > 1 ? all.map((x) => x.version).join(', ') : undefined,
      },
    ]);
  }

  async inspect(_: Installation, want: Cert[]): Promise<Look> {
    const value = await this.env.value(VAR);
    // Своя переменная человека может указывать на файл, где нужные сертификаты уже есть.
    const file = value.replace(/^~/, this.at.home);
    const body = value ? text(file) : null;
    const inside = new Set(fpsIn(body ?? ''));
    const has = want.filter((c) => inside.has(c.fp)).map((c) => c.fp);
    // Папку и закрытый файл не прочесть, но сказать, что их нет, нельзя.
    const own =
      body === null
        ? existsSync(file)
          ? 'trouble.ownText'
          : 'trouble.ownNoFile'
        : has.length < want.length
          ? 'trouble.ownLess'
          : 'trouble.ownText';
    return { has, trouble: await this.env.trouble(VAR, this.file, want.length ? own : undefined) };
  }

  apply(_: Installation, { keep }: Change): Promise<void> {
    const body = keep.map((c) => pem(sure(c.der, c.fp))).join('');
    if (body) writeAtomic(this.file, body, 0o644);
    else rmSync(this.file, { force: true });
    return Promise.resolve();
  }
  mine(): Promise<Root[]> {
    return Promise.resolve(rootsIn(text(this.file) ?? ''));
  }

  needs() {
    return [{ name: VAR, value: this.file, file: this.file }];
  }
  watch() {
    return [this.file];
  }
  words() {
    const bash = this.env.kind === 'bash';
    return {
      now: say('tool.nodeNow'),
      then: say(bash ? 'tool.nodeThenBash' : 'tool.nodeThen'),
      file: say(bash ? 'tool.nodeFileBash' : 'tool.nodeFile'),
    };
  }
}
