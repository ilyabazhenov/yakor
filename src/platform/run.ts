import { spawn } from 'node:child_process';
import { homedir, tmpdir, userInfo } from 'node:os';
import type { Ran, Run } from './types.ts';

export const TOOL_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';

/** Окружение по списку: чужие `NODE_OPTIONS`, `JAVA_TOOL_OPTIONS`, `GIT_*` и токены программам не достаются. */
export function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const u = userInfo();
  const keep: Record<string, string> = {};
  for (const k of ['SSH_AUTH_SOCK', 'TMPDIR', '__CF_USER_TEXT_ENCODING']) if (process.env[k]) keep[k] = process.env[k];
  return {
    PATH: TOOL_PATH,
    HOME: homedir(),
    USER: u.username,
    LOGNAME: u.username,
    LANG: 'en_US.UTF-8',
    TMPDIR: tmpdir(),
    ...keep,
    ...extra,
  };
}

export const run: Run = (bin, args, o = {}) =>
  new Promise<Ran>((done) => {
    const max = o.max ?? 16 * 1024 * 1024;
    const timeout = o.timeout ?? 30_000;
    const child = spawn(bin, args, {
      env: cleanEnv(o.env),
      cwd: o.cwd ?? homedir(),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let why = '';
    // Вместе с программой завершаем и то, что она запустила: `git` и оболочка живут группой.
    const kill = (reason: string) => {
      why ||= reason;
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    };
    const take = (to: Buffer[]) => (b: Buffer) => {
      size += b.length;
      if (size > max) kill('too much output');
      else to.push(b);
    };
    child.stdout.on('data', take(out));
    child.stderr.on('data', take(err));
    const timer = timeout > 0 ? setTimeout(() => kill('timeout'), timeout) : undefined;
    const abort = () => kill('aborted');
    if (o.signal?.aborted) abort();
    o.signal?.addEventListener('abort', abort, { once: true });
    const end = (code: number, extra = '') => {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', abort);
      done({
        code,
        out: Buffer.concat(out).toString(o.binary ? 'latin1' : 'utf8'),
        err: Buffer.concat(err).toString('utf8') + extra + why,
      });
    };
    child.on('error', (e: NodeJS.ErrnoException) => end(127, e.code ?? 'error'));
    child.on('close', (code) => end(why ? 124 : (code ?? 1)));
  });
