import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findGit } from '../src/platform/mac/git.ts';
import { run } from '../src/platform/run.ts';
import { parseAddress, splitRest, type Address } from '../src/sources/address.ts';
import { GitSource, problemOf, sshCommand } from '../src/sources/git.ts';
import { make, tmp } from './support/certs.ts';

describe('адрес', () => {
  it.each([
    ['git@bitbucket.org:company/certs.git', 'git@bitbucket.org:company/certs.git', 'company/certs', '', '', ''],
    ['https://github.com/company/certs', 'https://github.com/company/certs.git', 'company/certs', '', '', ''],
    [
      'https://github.com/company/certs/tree/main/ca/roots',
      'https://github.com/company/certs.git',
      'company/certs',
      'main/ca/roots',
      '',
      '',
    ],
    [
      'https://bitbucket.org/company/certs/src/main/ca/',
      'https://bitbucket.org/company/certs.git',
      'company/certs',
      'main/ca',
      '',
      '',
    ],
    [
      'https://git.example.com/projects/SEC/repos/certs/browse/ca?at=refs%2Fheads%2Fdev',
      'https://git.example.com/scm/sec/certs.git',
      'SEC/certs',
      '',
      'dev',
      'ca',
    ],
    ['https://git.example.com/scm/sec/certs.git', 'https://git.example.com/scm/sec/certs.git', 'sec/certs', '', '', ''],
    [
      'ssh://git@git.example.com:7999/sec/certs.git',
      'ssh://git@git.example.com:7999/sec/certs.git',
      'sec/certs',
      '',
      '',
      '',
    ],
    [
      'https://gitlab.com/company/certs/-/tree/main/ca',
      'https://gitlab.com/company/certs.git',
      'company/certs',
      'main/ca',
      '',
      '',
    ],
  ])('%s', (input, url, repo, rest, branch, folder) =>
    expect(parseAddress(input)).toMatchObject({ url, repo, rest, branch, folder }),
  );
  it('пароль и токен выбрасывает', () =>
    expect(JSON.stringify(parseAddress(['https', '://bot:', 'canary1', '@github.com/a/b'].join('')))).not.toMatch(
      /canary|bot/,
    ));
  it.each([
    '',
    'x',
    'http://github.com/a/b',
    'file:///etc',
    'ext::sh -c id',
    '--upload-pack=id',
    '-oProxyCommand=id@h:a/b',
    'git@-oProxyCommand=id:a/b',
    'ssh://-oProxyCommand=id/a/b',
    'https://github.com/a/../../b',
    'https://github.com/a',
    'git@h:a/b c',
    'https://h/a/b/tree/main/..%2F..%2Fetc',
  ])('не адрес: %s', (s) => expect(parseAddress(s)).toBeNull());
  it('ветка с косой чертой', () =>
    expect(splitRest('feature/x/ca', ['feature', 'feature/x', 'main'])).toEqual({ branch: 'feature/x', folder: 'ca' }));
});

const g = (dir: string, ...a: string[]) =>
  execFileSync('git', ['-c', 'user.name=Анна', '-c', 'user.email=a@example.com', ...a], {
    cwd: dir,
    stdio: 'pipe',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
  });
function repo(files: Record<string, string | Buffer>, more?: (dir: string) => void): Address {
  const dir = tmp();
  g(dir, 'init', '-q', '-b', 'main');
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), body);
  }
  more?.(dir);
  g(dir, 'add', '-A');
  g(dir, 'commit', '-qm', 'certs', '--allow-empty');
  g(dir, 'config', 'uploadpack.allowFilter', 'true');
  return { url: `file://${dir}`, host: 'local', repo: 'a/b', rest: '', branch: '', folder: '' };
}
const source = () => {
  const dir = tmp();
  return { dir, src: new GitSource({ run, dir, find: () => findGit(run), protocols: 'file' }) };
};

describe('репозиторий', () => {
  it('берёт корни, отсеивает остальное и ничего не оставляет на диске', async () => {
    const [a, b] = [make({ name: 'A' }), make({ name: 'B' })];
    const site = make({ name: 'site', ca: false });
    const { src, dir } = source();
    const got = await src.fetch(
      repo({
        'ca/a.pem': a.pem,
        'ca/b.cer': b.der,
        'site.crt': site.pem,
        'old.p12': 'x',
        'both.pem': a.pem + a.key,
        'README.md': a.pem,
        'yakor.json': '{}',
      }),
    );
    expect(got.roots.map((r) => r.fp).sort()).toEqual([a.fp, b.fp].sort());
    expect(got.refused).toMatchObject([{ name: 'site', why: 'not-ca' }]);
    expect(got.secrets.sort()).toEqual(['both.pem', 'old.p12']);
    expect(got).toMatchObject({ branch: 'main', folder: '', commit: { author: 'Анна' } });
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
  });
  it('ветка и папка', async () => {
    const [a, b] = [make({ name: 'A' }), make({ name: 'B' })];
    const at = repo({ 'ca/a.pem': a.pem, 'b.pem': b.pem });
    const { src } = source();
    expect((await src.fetch({ ...at, rest: 'main/ca' })).roots.map((r) => r.fp)).toEqual([a.fp]);
    await expect(src.fetch({ ...at, rest: 'dev/ca' })).rejects.toMatchObject({ code: 'no-branch' });
    await expect(src.fetch({ ...at, branch: 'main', folder: 'zzz' })).rejects.toMatchObject({ code: 'no-folder' });
  });
  it('вредный репозиторий ничего не выполняет и не уводит за свои пределы', async () => {
    const a = make();
    const bait = join(tmp(), 'pwned');
    const { src } = source();
    const got = await src.fetch(
      repo(
        {
          'a.pem': a.pem,
          '.gitattributes': '*.pem filter=evil\n',
          '.gitmodules': `[submodule "x"]\n path=x\n url=ext::sh -c "touch ${bait}"\n`,
          '.lfsconfig': '[lfs]\n url=https://example.com\n',
          'big.pem': Buffer.alloc(2_000_000, 65),
        },
        (dir) => {
          symlinkSync('/etc/ssl/cert.pem', join(dir, 'link.pem'));
          g(dir, 'config', 'uploadpack.packObjectsHook', `touch ${bait}`);
        },
      ),
    );
    expect(got.roots.map((r) => r.fp)).toEqual([a.fp]);
    expect(got.refused).toEqual([{ name: 'big.pem', why: 'broken' }]);
    expect(existsSync(bait)).toBe(false);
  });
  it('чужие протоколы запрещены', async () => {
    const src = new GitSource({ run, dir: tmp(), find: () => findGit(run) });
    await expect(src.fetch(repo({ a: 'a' }))).rejects.toMatchObject({ name: 'Error' });
    await expect(src.fetch({ ...repo({ a: 'a' }), url: 'ext::sh -c id' })).rejects.toThrow();
  });
  it('пустой репозиторий', async () => {
    const dir = tmp();
    g(dir, 'init', '-q');
    await expect(
      source().src.fetch({ url: `file://${dir}`, host: '', repo: '', rest: '', branch: '', folder: '' }),
    ).rejects.toMatchObject({ code: 'empty' });
  });
});

it('наши параметры SSH стоят первыми', () => {
  expect(sshCommand('')).toMatch(/^ssh -o BatchMode=yes -o StrictHostKeyChecking=yes /);
  expect(sshCommand('"/My Apps/ssh" -o StrictHostKeyChecking=no')).toMatch(
    /^"\/My Apps\/ssh" -o BatchMode.*StrictHostKeyChecking=yes.*StrictHostKeyChecking=no$/,
  );
});
it.each([
  ['Host key verification failed.\nfatal: Could not read from remote repository.', 'host'],
  ['git@h: Permission denied (publickey).\nfatal: Could not read from remote repository.', 'denied'],
  ["fatal: could not read Username for 'https://github.com': terminal prompts disabled", 'denied'],
  ['remote: Repository not found.', 'denied'],
  ['ssh: Could not resolve hostname h: nodename nor servname provided', 'offline'],
  ['timeout', 'offline'],
  ['fatal: unable to access: SSL certificate problem: unable to get local issuer certificate', 'tls'],
  ['что-то новое', 'failed'],
])('причина: %s', (err, code) => expect(problemOf(err)).toBe(code));

it('токен из `insteadOf` не попадает в аргументы Git', async () => {
  const seen: string[][] = [];
  const src = new GitSource({
    dir: tmp(),
    find: () => Promise.resolve('/usr/bin/git'),
    run: (_, args) => {
      seen.push(args);
      const out = args.includes('--get-url') ? 'https://bot:YAKOR-MARK@git.test/a/b.git\n' : ''; // leak-ok: выдуманный
      return Promise.resolve({ code: 0, out, err: '' });
    },
  });
  await src.fetch(parseAddress('https://github.com/a/b')!).catch(() => {});
  expect(seen.flat().join(' ')).toContain('http.https://git.test/a/b.git.sslVerify=true');
  expect(seen.flat().join(' ')).not.toContain('YAKOR-MARK');
});
