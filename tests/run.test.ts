import { afterEach, expect, it, vi } from 'vitest';
import { run, TOOL_PATH } from '../src/platform/run.ts';

afterEach(() => vi.unstubAllEnvs());

it('программам достаётся окружение по списку, а не то, с чем запущен Yakor', async () => {
  const strange = ['GITHUB_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'NODE_OPTIONS', 'JAVA_TOOL_OPTIONS', 'GIT_SSH_COMMAND', 'DYLD_INSERT_LIBRARIES']; // prettier-ignore
  for (const k of strange) vi.stubEnv(k, 'YAKOR-MARK');
  vi.stubEnv('PATH', '/чужая/папка');
  vi.stubEnv('SSH_AUTH_SOCK', '/tmp/agent');
  const { code, out } = await run('/usr/bin/env', [], { env: { HTTPS_PROXY: 'http://proxy.test' } });
  expect(code).toBe(0);
  const env = Object.fromEntries(out.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])); // prettier-ignore
  const known = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SSH_AUTH_SOCK', '__CF_USER_TEXT_ENCODING'];
  expect(Object.keys(env).filter((k) => !known.includes(k))).toEqual(['HTTPS_PROXY']);
  expect(out).not.toContain('YAKOR-MARK');
  expect(env).toMatchObject({ PATH: TOOL_PATH, SSH_AUTH_SOCK: '/tmp/agent', HTTPS_PROXY: 'http://proxy.test' });
});

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
/** Оболочка, которая запустила ещё одну программу и ждёт её. */
const nested = ['-c', 'sleep 60 & echo $!; wait'];
it('по истечении времени завершает и программу, и то, что она запустила', async () => {
  const r = await run('/bin/sh', nested, { timeout: 500 });
  expect(r).toMatchObject({ code: 124, err: 'timeout' });
  expect(Number(r.out)).toBeGreaterThan(1);
  await expect.poll(() => alive(Number(r.out))).toBe(false);
});
it('отмена обрывает программу, даже если пришла до запуска', async () => {
  const stop = new AbortController();
  const late = run('/bin/sh', nested, { timeout: 0, signal: stop.signal });
  setTimeout(() => stop.abort(), 200);
  expect(await late).toMatchObject({ code: 124, err: 'aborted' });
  expect(await run('/bin/sleep', ['60'], { signal: stop.signal })).toMatchObject({ code: 124, err: 'aborted' });
});
it('слишком длинный вывод обрывает, а не копит', async () => {
  const r = await run('/usr/bin/yes', [], { max: 100_000 });
  expect(r).toMatchObject({ code: 124, err: 'too much output' });
  expect(r.out.length).toBeLessThanOrEqual(100_000);
});
it('программы нет: код 127', async () => {
  expect(await run('/нет/такой', [])).toMatchObject({ code: 127, err: 'ENOENT' });
});
