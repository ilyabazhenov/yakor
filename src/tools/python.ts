import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fpsIn, pem, sure } from '../core/cert.ts';
import { plural } from '../core/text.ts';
import { byVersion, list, real, text, writeAtomic } from '../platform/files.ts';
import type { ShellEnv } from '../platform/mac/shell-env.ts';
import type { Places } from '../platform/places.ts';
import type { Cert, Installation, Look, Target } from '../platform/types.ts';

const VAR = 'REQUESTS_CA_BUNDLE';
const OURS = '# Yakor: сертификаты компании\n';

/** Python, который человек поставил сам. Системный из `/usr/bin` не считаем. */
export function findPythons(at: Places): { version: string; bin: string }[] {
  const out = new Map<string, { version: string; bin: string }>();
  const add = (bin: string, version?: string) => {
    const r = real(bin);
    const v = version ?? (r && /\/python@[\d.]+\/(\d+\.\d+\.\d+)/.exec(r)?.[1]);
    if (r && v && !out.has(r)) out.set(r, { version: v, bin });
  };
  for (const b of at.brew)
    for (const n of list(join(b, 'opt')))
      if (/^python@3\.\d+$/.test(n)) add(join(b, 'opt', n, 'bin', `python${n.slice(7)}`));
  for (const v of list(join(at.home, '.pyenv/versions')))
    if (/^3\.\d+\.\d+$/.test(v)) add(join(at.home, '.pyenv/versions', v, 'bin/python3'), v);
  for (const v of list(join(at.home, '.local/share/uv/python')))
    add(join(at.home, '.local/share/uv/python', v, 'bin/python3'), /^cpython-(3\.\d+\.\d+)/.exec(v)?.[1]);
  for (const v of list(at.pythonSystem)) if (/^3\.\d+$/.test(v)) add(join(at.pythonSystem, v, 'bin/python3'), v);
  return [...out.values()].sort((a, b) => byVersion(a.version, b.version));
}

/** Общий файл: корни macOS и сертификаты компании. Он заменяет весь список, поэтому собираем его осторожно. */
export class PythonTool implements Target {
  private readonly at: Places;
  private readonly env: ShellEnv;
  private readonly roots: () => Promise<string[]>;
  readonly file: string;

  constructor(at: Places, env: ShellEnv, roots: () => Promise<string[]>) {
    this.at = at;
    this.env = env;
    this.roots = roots;
    this.file = join(at.yakor, 'bundle.pem');
  }

  detect(): Promise<Installation[]> {
    const all = findPythons(this.at);
    const aws = this.at.brew.some((b) => real(join(b, 'bin/aws')));
    if (!all.length && !aws) return Promise.resolve([]);
    const n = all.length;
    const detail = n === 0 ? 'AWS CLI' : n === 1 ? all[0]!.version : `${n} ${plural(n, 'версия', 'версии', 'версий')}`;
    return Promise.resolve([
      {
        id: 'python',
        kind: 'python',
        name: 'Python',
        detail,
        who: 'requests, AWS CLI',
        path: this.file,
        versions: n > 1 ? all.map((x) => x.version).join(', ') : undefined,
      },
    ]);
  }

  async inspect(_: Installation, want: Cert[]): Promise<Look> {
    const trouble = await this.env.trouble(VAR, this.file);
    const value = await this.env.value(VAR);
    const inside = new Set(value ? fpsIn(text(value.replace(/^~/, this.at.home)) ?? '') : []);
    const has = want.filter((c) => inside.has(c.fp)).map((c) => c.fp);
    return { has, trouble: has.length === want.length && want.length ? undefined : trouble };
  }

  async apply(_: Installation, add: Cert[], remove: Cert[]): Promise<void> {
    const gone = new Set([...add, ...remove].map((c) => c.fp));
    const mine = this.mine().filter((b) => !gone.has(fpsIn(b)[0] ?? ''));
    await this.build([...mine, ...add.map((c) => pem(sure(c.der, c.fp)))]);
  }

  /** Корни macOS обновились или запрещены: собираем файл заново с теми же сертификатами компании. */
  async refresh(): Promise<void> {
    const mine = this.mine();
    if (mine.length) await this.build(mine);
  }

  private mine(): string[] {
    const t = text(this.file);
    return t?.includes(OURS)
      ? (t.slice(t.indexOf(OURS)).match(/-----BEGIN[\s\S]*?-----END [A-Z ]+-----\n?/g) ?? [])
      : [];
  }
  private async build(mine: string[]): Promise<void> {
    if (!mine.length) return rmSync(this.file, { force: true });
    const body = `${(await this.roots()).join('')}${OURS}${mine.join('')}`;
    if (body !== text(this.file)) writeAtomic(this.file, body, 0o644);
  }

  needs() {
    return [{ name: VAR, value: this.file, file: this.file }];
  }
  watch() {
    return [this.file];
  }
  words() {
    return {
      now: 'Общий файл ~/.yakor/bundle.pem: корни macOS и сертификаты компании',
      then: 'Yakor соберёт общий файл ~/.yakor/bundle.pem: корни macOS и сертификаты компании',
      file: '~/.yakor/bundle.pem',
    };
  }
}
