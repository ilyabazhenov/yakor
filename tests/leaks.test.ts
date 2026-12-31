import { execFile, execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const script = resolve('scripts/leaks.mjs');
const root = mkdtempSync(join(tmpdir(), 'yakor-leaks-'));
const mail = '1+probe@users.noreply.github.com';
const env = {
  ...process.env,
  GITHUB_ACTIONS: '',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'probe',
  GIT_AUTHOR_EMAIL: mail,
  GIT_COMMITTER_NAME: 'probe',
  GIT_COMMITTER_EMAIL: mail,
};
const run = (bin: string, args: string[], cwd: string, input = '', more = {}) =>
  new Promise<{ code: number; out: string }>((done) => {
    const child = execFile(bin, args, { cwd, env: { ...env, ...more } }, (e, out, err) =>
      done({ code: e ? Number(e.code ?? -1) : 0, out: out + err }),
    );
    // Программа могла закончиться раньше, чем прочитала ввод: ответ от этого не меняется.
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
const git = async (dir: string, ...a: string[]) => {
  const r = await run('git', a, dir);
  if (r.code !== 0) throw new Error(r.out);
  return r.out;
};
const leaks = (dir: string, args: string[] = [], input = '', more = {}) =>
  run(process.execPath, [script, ...args], dir, input, more);
let n = 0;
async function repo(words: string | null = 'Ромашка Банк\n'): Promise<string> {
  const dir = join(root, `r${n++}`);
  mkdirSync(dir);
  await git(dir, 'init', '-q', '-b', 'main');
  if (words !== null) {
    mkdirSync(join(dir, '.git/info'), { recursive: true });
    writeFileSync(join(dir, '.git/info/private-words'), words);
  }
  return dir;
}

// Приманки собираем на ходу: в самом файле проверка их бы и нашла.
const baits: [string, () => Buffer | string, string?][] = [];
beforeAll(() => {
  const at = (f: string) => join(root, f);
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=bait',
      '-keyout',
      at('k'),
      '-out',
      at('c'),
    ],
    { stdio: 'ignore' },
  );
  execFileSync('openssl', ['x509', '-in', at('c'), '-outform', 'DER', '-out', at('d')]);
  execFileSync('openssl', [
    'pkcs12',
    '-export',
    '-in',
    at('c'),
    '-inkey',
    at('k'),
    '-passout',
    'pass:x',
    '-out',
    at('p'),
  ]);
}, 30_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const file = (f: string) => readFileSync(join(root, f));
baits.push(
  ['сертификат PEM', () => file('c')],
  ['сертификат PEM с меткой', () => file('c').toString().replaceAll('\n', ' leak-ok\n')],
  ['сертификат PEM в одну строку', () => JSON.stringify({ ca: file('c').toString() })],
  ['сертификат без заголовка', () => file('d').toString('base64')],
  ['сертификат DER', () => file('d')],
  ['сертификат внутри двоичного файла', () => Buffer.concat([Buffer.alloc(300, 7), file('d'), Buffer.alloc(9)])],
  ['закрытый ключ', () => file('k')],
  [
    'закрытый ключ DER',
    () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'der' }),
  ],
  ['хранилище PKCS#12', () => file('p')],
  ['токен GitHub', () => `t = 'ghp_${'a1B2'.repeat(9)}'`],
  ['токен Bitbucket', () => `t = 'ATBB${'a1B2'.repeat(7)}'`],
  ['пароль в адресе', () => ['https', '://bot:', 'Qw12rty', '@git.test/x.git'].join('')],
  ['почта', () => ['ivan.petrov', 'romashka.ru'].join('@')],
  ['название компании', () => 'host = romashka; // Ромашка-Банк'],
  ['внутренний адрес', () => ['git', 'romashka', 'corp'].join('.')],
  ['внутренний IP', () => ['10', '20', '30', '40'].join('.')],
  ['чужая домашняя папка', () => ['', 'Users', 'petrov', 'x'].join('/')],
);

describe.concurrent('утечки', () => {
  it('чистый коммит проходит', async () => {
    const dir = await repo();
    writeFileSync(join(dir, 'a.md'), 'Обычный текст, https://example.com, git@github.com:org/repo.git\n');
    await git(dir, 'add', '.');
    expect(await leaks(dir)).toMatchObject({ code: 0 });
  });

  it.each(baits)('останавливает: %s', async (_name, make) => {
    const body = make();
    const secret =
      body
        .toString()
        .split('\n')
        .find((l) => l.length > 20 && !l.startsWith('---')) ?? body.toString();
    const stop = (r: { code: number | null; out: string }) => {
      expect(r.code, r.out).toBe(1);
      expect(r.out).toContain('Утечка');
      expect(r.out).not.toContain(secret.trim().slice(0, 40));
    };
    // Готовое к коммиту.
    const dir = await repo();
    writeFileSync(join(dir, 'note.txt'), body);
    await git(dir, 'add', '.');
    stop(await leaks(dir));
    // Старый коммит: файл уже удалён, но в истории он есть.
    await git(dir, 'commit', '-qm', 'one');
    await git(dir, 'rm', '-q', 'note.txt');
    await git(dir, 'commit', '-qm', 'two');
    stop(await leaks(dir, ['--history']));
    stop(
      await leaks(
        dir,
        ['--push'],
        `refs/heads/main ${(await git(dir, 'rev-parse', 'HEAD')).trim()} refs/heads/main ${'0'.repeat(40)}\n`,
      ),
    );
    // Готовая сборка.
    const out = join(root, `out${n++}`);
    mkdirSync(out);
    writeFileSync(join(out, 'note.txt'), body);
    stop(await leaks(dir, ['--dir', out]));
    // Текст коммита.
    if (typeof body === 'string') {
      writeFileSync(join(dir, '.git/msg'), `правка\n\n${body}`);
      stop(await leaks(dir, ['--message', join(dir, '.git/msg')]));
    }
  });

  it('личная почта автора', async () => {
    const dir = await repo();
    writeFileSync(join(dir, 'a'), 'a');
    await git(dir, 'add', '.');
    expect((await leaks(dir, [], '', { GIT_AUTHOR_EMAIL: ['me', 'mail.ru'].join('@') })).code).toBe(1);
  });

  it('неизвестный двоичный файл', async () => {
    const dir = await repo();
    writeFileSync(join(dir, 'a.png'), Buffer.from([1, 0, 2, 0, 3]));
    await git(dir, 'add', '.');
    expect((await leaks(dir)).out).toContain('неизвестный двоичный');
  });

  it.each([null, '', '# только пояснение\n'])('без списка названий не проходит (%j)', async (words) => {
    const dir = await repo(words);
    writeFileSync(join(dir, 'a'), 'a');
    await git(dir, 'add', '.');
    expect(await leaks(dir)).toMatchObject({ code: 1 });
    expect(await leaks(dir, [], '', { GITHUB_ACTIONS: 'true' })).toMatchObject({ code: 0 });
  });
});
