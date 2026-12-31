import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../src/engine/engine.ts';
import { siteUrl, verdict } from '../src/engine/sites.ts';
import { run } from '../src/platform/run.ts';
import type { Fetched } from '../src/sources/git.ts';
import { SourceError } from '../src/sources/git.ts';
import { readCerts } from '../src/core/cert.ts';
import { make, tmp, type Made } from './support/certs.ts';
import { JAVA, Mac } from './support/mac.ts';

const URL_ = 'git@bitbucket.org:meridian/ca-certificates.git';
/** Источник, который отвечает тем, что положит тест. */
function hosted(e: Engine, first: Made[]) {
  const box = { certs: first, fail: null as null | 'denied', author: 'Анна' };
  const git = (e as unknown as { d: { git: { fetch: unknown } } }).d.git;
  git.fetch = (): Promise<Fetched> =>
    box.fail
      ? Promise.reject(new SourceError(box.fail))
      : Promise.resolve({
          branch: 'main',
          folder: 'certs',
          roots: box.certs.flatMap((c) => readCerts('a.pem', Buffer.from(c.pem)).roots),
          refused: [],
          secrets: [],
          commit: { author: box.author, date: '2026-12-31T10:12:00+03:00' },
        });
  return box;
}
const cert = (name: string) => make({ name });
const names = (e: Engine) => e.snapshot().certs.map((c) => `${c.name}:${c.decision}${c.goneAt ? ':gone' : ''}`);

describe('источник', () => {
  it('подключает один раз, ставит в очередь и сам ничего не устанавливает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    const box = hosted(e, [a]);
    expect(await e.preview(URL_)).toMatchObject({ ok: true, branch: 'main', folder: 'certs', certs: [{ name: 'A' }] });
    expect(e.snapshot().sources).toEqual([]);
    expect(await e.connect(URL_)).toMatchObject({ ok: true });
    expect(await e.connect('https://bitbucket.org/meridian/ca-certificates')).toMatchObject({ code: 'same' });
    expect(names(e)).toEqual(['A:wait']);
    box.certs = [a, b];
    await e.check();
    await e.check();
    expect(names(e).sort()).toEqual(['A:wait', 'B:wait']);
    expect(mac.notes.filter((n) => n.title === 'Новый сертификат')).toHaveLength(1);
    expect(mac.chain.size).toBe(0);
  });
  it('убранный из источника не удаляет сам, а вернуть можно только через согласие', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    const box = hosted(e, [a, b]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    box.certs = [b];
    await e.check();
    expect(names(e).sort()).toEqual(['A:yes:gone', 'B:wait']);
    expect(mac.chain.has(a.fp)).toBe(true);
    await e.remove(a.fp);
    expect(names(e)).toEqual(['B:wait']);
    expect(await e.undo(e.snapshot().events[0]!.id)).toMatchObject({ ok: true });
    expect(mac.chain.size).toBe(0);
    expect(names(e).sort()).toEqual(['A:wait:gone', 'B:wait']);
  });
  it('недоступный источник ничего не удаляет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    const box = hosted(e, [a]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    box.fail = 'denied';
    await e.check();
    const since = e.snapshot().sources[0]!.problem!.since;
    await e.check();
    expect(e.snapshot().sources[0]!.problem).toEqual({ code: 'denied', since });
    expect(names(e)).toEqual(['A:yes']);
    box.fail = null;
    expect(await e.retrySource(e.snapshot().sources[0]!.id)).toMatchObject({ ok: true });
    expect(e.snapshot().sources[0]!.problem).toBeUndefined();
  });
  it('«Убрать всё» и возврат: источники на месте, сертификаты снова ждут согласия', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    hosted(e, [a]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    await e.wipe();
    expect([e.snapshot().sources, e.snapshot().certs, mac.chain.size, mac.dock.size]).toEqual([[], [], 0, 0]);
    await e.undo(e.snapshot().events[0]!.id);
    expect(names(e)).toEqual(['A:wait']);
    expect(e.snapshot().sources).toHaveLength(1);
  });
  it('отключение источника оставляет установленное', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    hosted(e, [a, b]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    await e.disconnect(e.snapshot().sources[0]!.id);
    await e.check();
    expect(names(e)).toEqual(['A:yes']);
  });
});

describe('сайты', () => {
  const stop: (() => void)[] = [];
  let hits = 0;
  afterAll(() => stop.forEach((f) => f()));
  async function site(by: Made, days?: [string, string]): Promise<string> {
    const leaf = make({ name: 'localhost', ca: false, by, san: 'localhost', ...(days ? { days } : {}) });
    const s = https.createServer({ key: leaf.key, cert: leaf.pem }, (_, r) => {
      hits++;
      r.end('ok');
    });
    await new Promise<void>((ok) => s.listen(0, ok));
    stop.push(() => s.close());
    return `https://localhost:${(s.address() as AddressInfo).port}`;
  }
  it(
    'узнаёт корень сайта, и настоящие Node.js и Java его открывают только после установки',
    { timeout: 60_000 },
    async () => {
      const mac = new Mac({ java: true });
      // Вместо пустышек настоящие программы: иначе открывать сайт нечем.
      rmSync(join(mac.home, '.nvm'), { recursive: true });
      const real = join(mac.home, 'brew/Cellar/node/26.0.0/bin/node');
      writeFileSync(real, `#!/bin/sh\nexec '${process.execPath}' "$@"\n`, { mode: 0o755 });
      chmodSync(real, 0o755);
      if (JAVA) {
        const dir = join(mac.home, 'brew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/java');
        writeFileSync(
          dir,
          `#!/bin/sh\nexec '${JAVA}/bin/java' -Djava.net.preferIPv4Stack=true -Djavax.net.ssl.trustStore='${mac.cacerts}' "$@"\n`,
          {
            mode: 0o755,
          },
        );
      }
      const [a, b] = [cert('A'), cert('B')];
      const e = mac.engine({ open: true });
      hosted(e, [a, b]);
      await e.connect(URL_);
      const [ua, uz] = [await site(a), await site(cert('Чужой'))];
      await e.addSite(ua);
      await e.addSite(`${uz}/path?token=1`);
      expect(e.snapshot().sites.map((s) => [s.url, s.root])).toEqual([
        [ua, a.fp],
        [uz, 'unknown'],
      ]);
      expect(await e.addSite('http://x.test')).toMatchObject({ code: 'wrong' });
      await e.approve(a.fp, a.fp);
      const opened = mac.calls.filter((c) => c.includes(ua)).map((c) => c[0]!.split('/').at(-1));
      expect(opened.filter((x) => !x!.startsWith('python')).sort()).toEqual(JAVA ? ['java', 'node'] : ['node']);
      // Запрос дошёл до сайта, значит, инструмент ему поверил.
      expect(hits).toBe(opened.length - 1);
      expect(e.snapshot().tools.map((t) => t.trouble?.title)).toEqual(e.snapshot().tools.map(() => undefined));
    },
  );
  const WGET = '/opt/homebrew/bin/wget';
  it.runIf(existsSync(WGET))('wget с файлом Homebrew открывает сайт только после установки', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    hosted(e, [a]);
    await e.connect(URL_);
    const url = await site(a);
    // Сервер живёт в этом же процессе, поэтому ждать программу синхронно нельзя.
    const get = async () =>
      (await run(WGET, ['-qO-', `--ca-certificate=${mac.brewFile}`, '--ca-directory=/нет', url])).out;
    expect(await get()).toBe('');
    await e.approve(a.fp, a.fp);
    expect(await get()).toBe('ok');
    await e.remove(a.fp);
    expect(await get()).toBe('');
  });
  const PY = ['/opt/homebrew/bin/python3', '/usr/bin/python3'].find((x) => {
    try {
      execFileSync(x, ['-c', 'import requests'], { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  });
  it.runIf(PY)('requests с общим файлом открывает сайт', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    hosted(e, [a]);
    await e.connect(URL_);
    const url = await site(a);
    const get = async () => {
      const env = { REQUESTS_CA_BUNDLE: join(mac.home, '.yakor/bundle.pem') };
      return (await run(PY!, ['-c', `import requests; print(requests.get('${url}').text)`], { env })).out.trim();
    };
    expect(await get()).toBe('');
    await e.approve(a.fp, a.fp);
    expect(await get()).toBe('ok');
  });
  it('различает недоверие и ошибку самого сайта', () => {
    expect(
      [
        'YAKOR-OK',
        'CERT_HAS_EXPIRED certificate has expired',
        'UNABLE_TO_GET_ISSUER_CERT_LOCALLY x',
        'javax.net.ssl.SSLHandshakeException: PKIX path building failed',
        'connect ECONNREFUSED',
      ].map(verdict),
    ).toEqual(['ok', 'cert', 'trust', 'trust', 'net']);
    expect(['git.test', 'https://a.test:8443/x?y', 'http://a.test', 'https://-a.test', 'x'].map(siteUrl)).toEqual([
      'https://git.test',
      'https://a.test:8443',
      null,
      null,
      null,
    ]);
  });
});

/** Метки: уникальные слова там, где у людей лежат секреты. Ни одно не должно найтись в том, что Yakor пишет и запускает. */
it('метки ключа, пароля и токена никуда не попадают', { timeout: 60_000 }, async () => {
  const mark = (s: string) => `canary${s}${Math.random().toString(36).slice(2, 10)}`;
  const [key, pass, token, mail] = [mark('key'), mark('pass'), mark('token'), mark('mail')];
  const mac = new Mac({ zshenv: `export MY_TOKEN=${token}\n`, zshrc: `export OTHER_TOKEN=${token}\n` });
  const a = cert('A');
  const repo = tmp();
  const g = (...x: string[]) =>
    execFileSync('git', ['-c', 'user.name=Анна', '-c', `user.email=${mail}@example.com`, ...x], {
      cwd: repo,
      stdio: 'pipe',
    });
  g('init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'a.pem'), a.pem);
  writeFileSync(join(repo, 'both.pem'), `${a.pem}${a.key}${key}`);
  writeFileSync(join(repo, 'server.key'), key);
  g('add', '-A');
  g('commit', '-qm', `пароль ${pass}`);
  const out: string[] = [];
  for (const k of ['log', 'warn', 'error', 'info', 'debug'] as const)
    vi.spyOn(console, k).mockImplementation((...x) => void out.push(x.join(' ')));
  const e = mac.engine({ git: 'file' });
  const { d } = e as unknown as { d: { git: { fetch: (a: object, w?: object) => Promise<Fetched> } } };
  const fetch = d.git.fetch.bind(d.git);
  d.git.fetch = (x, w) => fetch({ ...x, url: `file://${repo}` }, w);
  const url = ['https', '://bot:', pass, '@bitbucket.org/meridian/ca-certificates'].join('');
  const seen: unknown[] = [await e.preview(url), await e.connect(url), await e.approve(a.fp, a.fp), await e.check()];
  seen.push(
    e.snapshot(),
    await e.connect(`https://bot:${pass}@bad host/x`),
    await e.remove(a.fp),
    await e.undo(e.snapshot().events[0]!.id),
    e.snapshot(),
  );
  vi.restoreAllMocks();
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((x) =>
      x.isDirectory() ? files(join(dir, x.name)) : [join(dir, x.name)],
    );
  const wrote = [...files(join(mac.home, 'data')), ...files(join(mac.home, '.yakor'))].map((f) =>
    readFileSync(f, 'latin1'),
  );
  expect(seen[1]).toMatchObject({ ok: true });
  const all = [JSON.stringify(seen), JSON.stringify(mac.calls), JSON.stringify(mac.notes), ...out, ...wrote].join('\n');
  for (const m of [key, pass, token, mail])
    for (const form of [m, Buffer.from(m).toString('base64').slice(0, 14), encodeURIComponent(m)])
      expect(all).not.toContain(form);
  // Закрытый ключ из репозитория тоже не остаётся.
  expect(all).not.toContain(a.key.split('\n')[1]!.slice(0, 30));
});
