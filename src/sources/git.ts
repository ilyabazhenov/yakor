import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CERT_FILE, MAX_FILE, maybeSecret, readCerts, type Refusal, type Root } from '../core/cert.ts';
import { visible } from '../core/text.ts';
import { TOOL_PATH } from '../platform/run.ts';
import type { Ran, Run } from '../platform/types.ts';
import type { SourceProblem } from '../shared/model.ts';
import { splitRest, type Address } from './address.ts';

export interface Fetched {
  branch: string;
  folder: string;
  roots: Root[];
  refused: { name: string; why: Refusal; fp?: string }[];
  secrets: string[];
  commit: { author: string; date: string };
}
/** Причина понятна человеку. Слова самого Git не храним: в них бывают адреса с паролями. */
export class SourceError extends Error {
  readonly code: SourceProblem;
  constructor(code: SourceProblem) {
    super(code);
    this.code = code;
  }
}

const MAX_REPO = 200 * 1024 * 1024;
const MAX_FILES = 300;
/** Корней у компании единицы. Сотня заняла бы всю историю и засыпала человека уведомлениями. */
const MAX_ROOTS = 60;

export function problemOf(err: string): SourceProblem {
  if (
    /host key verification failed|no .*host key is known|remote host identification has changed|authenticity of host/i.test(
      err,
    )
  )
    return 'host';
  if (/passphrase/i.test(err)) return 'passphrase';
  if (/ssl certificate|certificate problem|certificate verif|self.signed|unable to get local issuer/i.test(err))
    return 'tls';
  if (
    /could not resolve|timed? ?out|timeout|connection refused|network is (unreachable|down)|no route to host|couldn't connect|failed to connect|connection (reset|closed)/i.test(
      err,
    )
  )
    return 'offline';
  if (
    /permission denied|authentication failed|could not read (username|password)|repository .*not found|not found|does not (exist|appear)|access denied|403|401|terminal prompts disabled|could not read from remote/i.test(
      err,
    )
  )
    return 'denied';
  return 'failed';
}

/** Чужие `StrictHostKeyChecking no` и `ProxyCommand` остаются в настройках человека, но наши параметры стоят раньше и побеждают. */
export function sshCommand(own: string): string {
  const cmd = own.trim() || 'ssh';
  const first = /^("[^"]+"|'[^']+'|\S+)([\s\S]*)$/.exec(cmd)!;
  return `${first[1]} -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15 -o PermitLocalCommand=no${first[2]}`;
}

/** Адрес без имени и пароля: из `insteadOf` туда попадает токен, а аргументы программы видны всем на этом Mac. */
function bare(url: string): string {
  try {
    const u = new URL(url);
    u.username = u.password = '';
    return u.href;
  } catch {
    return url;
  }
}

export class GitSource {
  private readonly run: Run;
  private readonly find: () => Promise<string | null>;
  private readonly tmp: string;
  private readonly protocols: string;
  private readonly proxy: () => Promise<Record<string, string>>;

  constructor(o: {
    run: Run;
    dir: string;
    /** Где Git на этом компьютере. */
    find: () => Promise<string | null>;
    proxy?: () => Promise<Record<string, string>>;
    /** Расширяют только тесты: им нужен репозиторий на диске. */
    protocols?: string;
  }) {
    this.run = o.run;
    this.find = o.find;
    this.tmp = join(o.dir, 'tmp');
    this.proxy = o.proxy ?? (() => Promise.resolve({}));
    this.protocols = o.protocols ?? 'https:ssh';
    // От прошлого запуска мог остаться скачанный репозиторий.
    rmSync(this.tmp, { recursive: true, force: true });
  }

  async fetch(
    a: Address,
    want: { branch: string; folder: string } = { branch: a.branch, folder: a.folder },
  ): Promise<Fetched> {
    const git = await this.find();
    if (!git) throw new SourceError('no-git');
    mkdirSync(this.tmp, { recursive: true, mode: 0o700 });
    const dir = mkdtempSync(join(this.tmp, 'git-'));
    const env: Record<string, string> = {
      ...(await this.proxy()),
      PATH: `${TOOL_PATH}:/opt/homebrew/bin:/usr/local/bin`,
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: '/usr/bin/false',
      SSH_ASKPASS: '/usr/bin/false',
      SSH_ASKPASS_REQUIRE: 'never',
      GCM_INTERACTIVE: 'never',
      GIT_ALLOW_PROTOCOL: this.protocols,
      GIT_NO_LAZY_FETCH: '1',
      GIT_OPTIONAL_LOCKS: '0',
      LC_ALL: 'C',
    };
    const call = (args: string[], timeout = 60_000, signal?: AbortSignal) =>
      this.run(git, args, { env, cwd: dir, timeout, signal, max: 64 * 1024 * 1024 });
    const must = (r: Ran) => {
      if (r.code !== 0) throw new SourceError(/too much output/.test(r.err) ? 'too-big' : problemOf(r.err));
      return r.out;
    };
    try {
      const own = await call(['config', '--get', 'core.sshCommand']);
      env.GIT_SSH_COMMAND = sshCommand(own.code === 0 ? own.out : '');
      // `insteadOf` в настройках человека мог подменить адрес. Проверку TLS включаем для того, куда пойдёт запрос.
      const real = bare(must(await call(['ls-remote', '--get-url', a.url])).trim());
      const safe = [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'protocol.ext.allow=never',
        '-c',
        'http.sslVerify=true',
        '-c',
        'fetch.recurseSubmodules=false',
        '-c',
        'credential.interactive=false',
        '-c',
        'log.showSignature=false',
      ];
      for (const u of new Set([a.url, real]))
        if (u.startsWith('https://') && !u.includes('\n')) safe.push('-c', `http.${u}.sslVerify=true`);
      const heads = must(await call([...safe, 'ls-remote', '--symref', a.url, 'HEAD', 'refs/heads/*']));
      const names = [...heads.matchAll(/^[0-9a-f]+\trefs\/heads\/(.+)$/gm)].map((m) => m[1]!);
      if (!names.length) throw new SourceError('empty');
      let { branch, folder } = want;
      if (!branch && a.rest) ({ branch, folder } = splitRest(a.rest, names) ?? { branch: '?', folder: '' });
      branch ||= /^ref: refs\/heads\/(.+)\tHEAD$/m.exec(heads)?.[1] ?? names[0]!;
      if (!names.includes(branch)) throw new SourceError('no-branch');

      must(await call(['init', '-q', '--bare', '--template=', '.']));
      const stop = new AbortController();
      const watch = setInterval(() => sizeOf(dir) > MAX_REPO && stop.abort(), 500);
      try {
        const got = await call(
          [
            ...safe,
            'fetch',
            '-q',
            '--depth=1',
            '--no-tags',
            `--filter=blob:limit=${MAX_FILE}`,
            '--no-write-fetch-head',
            a.url,
            `+refs/heads/${branch}:refs/yakor/head`,
          ],
          120_000,
          stop.signal,
        );
        if (stop.signal.aborted) throw new SourceError('too-big');
        must(got);
      } finally {
        clearInterval(watch);
      }

      folder = folder.replace(/^\/+|\/+$/g, '');
      const tree = must(
        await call(['ls-tree', '-r', '-z', '--full-tree', 'refs/yakor/head', ...(folder ? ['--', `${folder}/`] : [])]),
      );
      const files = tree.split('\0').flatMap((l) => {
        const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(l);
        // Только обычные файлы: ссылка и подмодуль ведут за пределы репозитория.
        return m && m[2] === 'blob' && m[1]!.startsWith('100') ? [{ id: m[3]!, name: m[4]! }] : [];
      });
      if (folder && !files.length) throw new SourceError('no-folder');
      const out: Fetched = {
        branch,
        folder,
        roots: [],
        refused: [],
        secrets: files.filter((f) => maybeSecret(f.name)).map((f) => visible(f.name)),
        commit: { author: '', date: '' },
      };
      const pick = files.filter((f) => CERT_FILE.test(f.name));
      if (pick.length > MAX_FILES) throw new SourceError('too-big');
      for (const f of pick) {
        const body = await this.blob(git, dir, env, f.id);
        if (!body) {
          out.refused.push({ name: visible(f.name), why: 'broken' });
          continue;
        }
        const r = readCerts(f.name, body);
        if (r.secret) out.secrets.push(visible(f.name));
        out.refused.push(...r.refused);
        for (const root of r.roots) if (!out.roots.some((x) => x.fp === root.fp)) out.roots.push(root);
      }
      if (out.roots.length > MAX_ROOTS) throw new SourceError('too-big');
      const [author = '', date = ''] = must(
        await call([...safe, 'log', '-1', '--format=%an%x00%aI', 'refs/yakor/head']),
      )
        .trim()
        .split('\0');
      out.commit = { author: visible(author, 60), date: Number.isNaN(Date.parse(date)) ? '' : date };
      return out;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  private async blob(git: string, dir: string, env: Record<string, string>, id: string): Promise<Buffer | null> {
    const r = await this.run(git, ['cat-file', 'blob', id], { env, cwd: dir, max: MAX_FILE + 1, binary: true });
    return r.code === 0 ? Buffer.from(r.out, 'latin1') : null;
  }
}

function sizeOf(dir: string): number {
  let n = 0;
  try {
    for (const e of readdirSync(dir, { withFileTypes: true }))
      n += e.isDirectory() ? sizeOf(join(dir, e.name)) : statSync(join(dir, e.name)).size;
  } catch {
    /* файл уже переехал */
  }
  return n;
}
