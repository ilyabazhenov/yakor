import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../src/engine/engine.ts';
import { matters } from '../src/shared/status.ts';
import type { SourceProblem } from '../src/shared/model.ts';
import { siteUrl, verdict } from '../src/engine/sites.ts';
import { run } from '../src/platform/run.ts';
import type { Fetched } from '../src/sources/git.ts';
import { SourceError } from '../src/sources/git.ts';
import { readCerts } from '../src/core/cert.ts';
import { make, tmp, type Made } from './support/certs.ts';
import { JAVA, Mac, type Talking } from './support/mac.ts';

const URL_ = 'git@bitbucket.org:meridian/ca-certificates.git';
/** Источник, который отвечает тем, что положит тест. */
function hosted(e: Talking, first: Made[]) {
  const box = { certs: first, fail: null as null | SourceProblem, author: 'Анна', extra: '', secrets: [] as string[] };
  const git = (e as unknown as { d: { git: { fetch: unknown } } }).d.git;
  git.fetch = (): Promise<Fetched> =>
    box.fail
      ? Promise.reject(new SourceError(box.fail))
      : Promise.resolve({
          branch: 'main',
          folder: 'certs',
          roots: box.certs.flatMap((c) => readCerts('a.pem', Buffer.from(c.pem)).roots),
          refused: readCerts('b.pem', Buffer.from(box.extra)).refused,
          secrets: box.secrets,
          commit: { author: box.author, date: '2026-12-31T10:12:00+03:00' },
        });
  return box;
}
const cert = (name: string) => make({ name });
const names = (e: Talking) => e.snapshot().certs.map((c) => `${c.name}:${c.decision}${c.goneAt ? ':gone' : ''}`);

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
    // Убранный остаётся на странице того репозитория, откуда его убрали.
    const { sources, certs } = e.snapshot();
    expect(certs.map((c) => c.source)).toEqual([sources[0]!.id, sources[0]!.id]);
    expect(sources[0]!.certs).toBe(2);
    expect(mac.chain.has(a.fp)).toBe(true);
    await e.remove(a.fp);
    expect(names(e)).toEqual(['B:wait']);
    expect(await e.undo(e.snapshot().events[0]!.id)).toMatchObject({ ok: true });
    expect(mac.chain.size).toBe(0);
    expect(names(e).sort()).toEqual(['A:wait:gone', 'B:wait']);
  });
  it('«Оставить» снимает вопрос об убранном, переживает перезапуск и отменяется', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    const box = hosted(e, [a, b]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    const asks = (x: Talking) => matters((x as unknown as Engine).snapshot()).some((m) => m.is === 'gone');
    expect(e.keep(a.fp)).toMatchObject({ ok: false, code: 'gone' });
    box.certs = [b];
    await e.check();
    expect(asks(e)).toBe(true);
    const kept = e.keep(a.fp);
    expect(kept).toMatchObject({ ok: true });
    expect(asks(e)).toBe(false);
    expect(mac.chain.has(a.fp)).toBe(true);
    const again = mac.engine();
    hosted(again, [b]);
    await again.start();
    await again.check();
    expect(asks(again)).toBe(false);
    expect(await again.undo((kept as { event: string }).event)).toMatchObject({ ok: true });
    expect(asks(again)).toBe(true);
    expect(mac.chain.has(a.fp)).toBe(true);
    // Вернулся в репозиторий и снова пропал: прежнее решение было о другом случае.
    again.keep(a.fp);
    hosted(again, [a, b]);
    await again.check();
    hosted(again, [b]);
    await again.check();
    expect(asks(again)).toBe(true);
  });
  it('новая установка прежнее «Оставить» забывает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    const box = hosted(e, [a, b]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    box.certs = [b];
    await e.check();
    e.keep(a.fp);
    const kept = () => e.snapshot().certs.find((c) => c.fp === a.fp)?.kept;
    expect(kept()).toBe(true);
    await e.remove(a.fp);
    await e.undo(e.snapshot().events[0]!.id);
    expect(await e.approve(a.fp, a.fp)).toMatchObject({ ok: true });
    expect(mac.chain.has(a.fp)).toBe(true);
    expect(kept()).toBeUndefined();
  });
  it('пустой ответ не запоминает: «Повторить» спрашивает снова', async () => {
    const e = new Mac().engine();
    const box = hosted(e, []);
    expect(await e.preview(URL_)).toMatchObject({ ok: false, problem: 'empty' });
    box.certs = [cert('A')];
    expect(await e.preview(URL_)).toMatchObject({ ok: true });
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
    expect(e.snapshot().sources[0]!.problem).toEqual({ code: 'denied', since, told: true });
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
  it('сомнение в отпечатке репозиторий снять не может: ни убрав сертификат, ни после отключения', async () => {
    const e = new Mac().engine();
    const a = cert('A');
    const box = hosted(e, [a, cert('B')]);
    await e.connect(URL_);
    e.doubt(a.fp, 'AB'.repeat(32));
    const proof = () => e.snapshot().certs.find((c) => c.fp === a.fp)?.proof;
    expect(proof()).toBe('strict');
    const all = box.certs;
    box.certs = all.slice(1);
    await e.check();
    expect(proof()).toBeUndefined();
    box.certs = all;
    await e.check();
    expect(proof()).toBe('strict');
    await e.disconnect(e.snapshot().sources[0]!.id);
    await e.connect(URL_);
    expect(proof()).toBe('strict');
  });
  it('убранный из репозитория без отпечатка не ставит и после «Убрать всё», удаления и отключения', async () => {
    const proof = (e: Talking, c: Made) => e.snapshot().certs.find((x) => x.fp === c.fp)?.proof;
    const setup = async () => {
      const mac = new Mac();
      const e = mac.engine();
      const [a, b] = [cert('A'), cert('B')];
      const box = hosted(e, [a, b]);
      await e.connect(URL_);
      return { mac, e, a, box, without: [b] };
    };
    {
      const { e, a, box, without } = await setup();
      await e.wipe();
      box.certs = without;
      await e.undo(e.snapshot().events[0]!.id);
      expect(proof(e, a)).toBe('strict');
    }
    for (const way of ['wipe', 'remove'] as const) {
      const { e, a, box, without } = await setup();
      await e.approve(a.fp, a.fp);
      box.certs = without;
      await e.check();
      // Отменили и поставили по отпечатку уже убранный.
      await e.undo(e.snapshot().events.find((x) => x.title === 'A установлен')!.id);
      expect(proof(e, a)).toBe('strict');
      await e.approve(a.fp, a.fp);
      await (way === 'wipe' ? e.wipe() : e.remove(a.fp));
      await e.undo(e.snapshot().events[0]!.id);
      expect(e.snapshot().certs.find((x) => x.fp === a.fp)).toMatchObject({ decision: 'wait', proof: 'strict' });
    }
    {
      const { e, a, box, without } = await setup();
      const done = await e.approve(a.fp, a.fp);
      await e.disconnect(e.snapshot().sources[0]!.id);
      if (!done.ok) throw new Error('approve');
      await e.undo(done.event!);
      expect(proof(e, a)).toBe('strict');
      box.certs = without;
      await e.connect(URL_);
      await e.check();
      expect(proof(e, a)).not.toBe('soft');
    }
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
    expect(e.snapshot().certs[0]).toMatchObject({ source: undefined, group: 'repo Meridian' });
  });
});

describe('что изменилось в репозитории', () => {
  const titles = (e: Talking) => e.snapshot().events.map((x) => x.title);
  const problem = (e: Talking) => e.snapshot().sources[0]!.problem;
  async function on(...all: Made[]) {
    const mac = new Mac();
    const e = mac.engine();
    const box = hosted(e, all);
    await e.connect(URL_);
    mac.notes.length = 0;
    return { mac, e, box };
  }
  it('закрытый репозиторий: говорит один раз, со второй неудачи, и сообщает, когда он вернулся', async () => {
    const { mac, e, box } = await on(cert('A'));
    box.fail = 'denied';
    await e.check();
    expect([problem(e)!.told, mac.notes]).toEqual([false, []]);
    await e.check();
    await e.check();
    expect(problem(e)!.told).toBe(true);
    expect(mac.notes.map((n) => n.title)).toEqual(['Нет доступа к репозиторию «Meridian»']);
    expect(titles(e)[0]).toBe('Нет доступа к репозиторию «Meridian»');
    // Перезапуск не повод говорить снова.
    const next = mac.engine();
    hosted(next, []).fail = 'denied';
    await next.start();
    await next.check();
    expect(mac.notes).toHaveLength(1);
    box.fail = null;
    await e.check();
    expect(titles(e)[0]).toBe('Репозиторий «Meridian» снова читается');
    expect([problem(e), mac.notes.length]).toEqual([undefined, 1]);
  });
  it('нет сети: молчит сутки, а утром до VPN не тревожит с первой попытки', async () => {
    const { mac, e, box } = await on(cert('A'));
    box.fail = 'offline';
    for (let i = 0; i < 5; i++) await e.check();
    expect(mac.notes).toEqual([]);
    const p = e.store_.state.sources[0]!.problem!;
    p.since = new Date(Date.now() - 25 * 3_600_000).toISOString();
    // Сутки прошли во сне. Первые проверки утром ещё без VPN.
    await e.check();
    await e.check();
    expect(mac.notes).toEqual([]);
    await e.check();
    expect(mac.notes.map((n) => n.title)).toEqual(['Репозиторий «Meridian» не читается']);
  });
  it('после выходных без сети один отказ — ещё не тревога, а настоящий попадёт в историю', async () => {
    const { mac, e, box } = await on(cert('A'));
    box.fail = 'offline';
    await e.check();
    e.store_.state.sources[0]!.problem!.since = new Date(Date.now() - 60 * 3_600_000).toISOString();
    box.fail = 'denied';
    await e.check();
    expect(mac.notes).toEqual([]);
    box.fail = 'offline';
    await e.check();
    e.store_.state.sources[0]!.problem!.since = new Date(Date.now() - 60 * 3_600_000).toISOString();
    for (let i = 0; i < 3; i++) await e.check();
    expect(mac.notes).toHaveLength(1);
    box.fail = 'denied';
    await e.check();
    await e.check();
    expect(titles(e)[0]).toBe('Нет доступа к репозиторию «Meridian»');
    expect(mac.notes).toHaveLength(1);
  });
  it('сертификат переехал в другой источник: не говорит, что он больше не нужен', async () => {
    const [a, b] = [cert('A'), cert('B')];
    const { mac, e } = await on(a, b);
    await e.approve(a.fp, a.fp);
    const all: Record<string, Made[]> = { 'meridian/ca-certificates': [a, b], 'meridian/new': [b] };
    const git = (e as unknown as { d: { git: { fetch: unknown } } }).d.git;
    git.fetch = (x: { repo: string }) =>
      Promise.resolve({
        branch: 'main',
        folder: '',
        roots: all[x.repo]!.flatMap((c) => readCerts('a.pem', Buffer.from(c.pem)).roots),
        refused: [],
        secrets: [],
        commit: { author: '', date: '' },
      });
    await e.connect('https://bitbucket.org/meridian/new');
    // Имя у источников общее, поэтому различаем их по пути.
    expect(e.snapshot().sources.map((x) => x.name)).toEqual(['meridian/ca-certificates', 'meridian/new']);
    const where = (c: Made) => {
      const { certs, sources } = e.snapshot();
      return sources.find((x) => x.id === certs.find((y) => y.fp === c.fp)!.source)?.name;
    };
    expect([where(a), where(b)]).toEqual(['meridian/ca-certificates', 'meridian/ca-certificates']);
    // Показан один раз, но пустым второй репозиторий не назван.
    expect(e.snapshot().sources.map((x) => x.certs)).toEqual([2, 1]);
    mac.notes.length = 0;
    all['meridian/ca-certificates'] = [b];
    all['meridian/new'] = [a, b];
    await e.check();
    expect(mac.notes).toEqual([]);
    expect(titles(e).join()).not.toContain('убран');
    expect([where(a), where(b)]).toEqual(['meridian/new', 'meridian/ca-certificates']);
    git.fetch = () => Promise.reject(new SourceError('denied'));
    await e.check();
    await e.check();
    expect(mac.notes).toEqual([
      { title: 'Не читаются репозитории: 2', text: 'meridian/ca-certificates, meridian/new' },
    ]);
  });
  it('возможный закрытый ключ не теряется среди сотни сертификатов сайтов, а старые новыми не становятся', async () => {
    const { e, box } = await on(cert('A'));
    const state = e.store_.state.sources[0]!;
    const git = (e as unknown as { d: { git: { fetch: () => Promise<Fetched> } } }).d.git;
    const real = git.fetch;
    let refused = Array.from({ length: 120 }, (_, i) => ({ name: 'Site', why: 'not-ca' as const, fp: `${i}` }));
    git.fetch = async () => ({ ...(await real()), refused });
    await e.check();
    expect(state.skipped).toHaveLength(120);
    const n = titles(e).length;
    refused = refused.slice(1);
    await e.check();
    expect(titles(e)).toHaveLength(n);
    box.secrets = ['private.p12'];
    await e.check();
    expect(titles(e)[0]).toBe('private.p12 не подошёл');
    expect(e.snapshot().sources[0]).toMatchObject({
      skippedAll: 120,
      skipped: { 0: { name: 'private.p12' }, length: 5 },
    });
  });
  it('перевыпущенный с тем же именем — новый', async () => {
    const root = cert('A');
    const { e, box } = await on(root);
    box.extra = make({ name: 'Mid', by: root }).pem;
    await e.check();
    box.extra = make({ name: 'Mid', by: root }).pem;
    await e.check();
    expect(titles(e).filter((t) => t === 'Mid не подошёл')).toHaveLength(2);
  });
  it('«Убрать всё» и «Вернуть»: отказ в силе, уведомлений нет', async () => {
    const [a, b] = [cert('A'), cert('B')];
    const { mac, e } = await on(a, b);
    await e.approve(a.fp, a.fp);
    await e.decline(b.fp);
    await e.wipe();
    mac.notes.length = 0;
    await e.undo(e.snapshot().events[0]!.id);
    await e.check();
    expect(names(e).sort()).toEqual(['A:wait', 'B:no']);
    expect(mac.notes).toEqual([]);
  });
  it('«Проверить доступ» отмечает отказ сразу и без уведомления', async () => {
    const { mac, e, box } = await on(cert('A'));
    box.fail = 'denied';
    await e.retrySource(e.snapshot().sources[0]!.id);
    expect(problem(e)!.told).toBe(true);
    await e.check();
    await e.check();
    expect(mac.notes).toEqual([]);
    expect(titles(e).filter((t) => t.startsWith('Нет доступа'))).toHaveLength(1);
  });
  it('о сказанном помнит ещё до уведомления: выход посреди проверки его не повторит', async () => {
    const { mac, e, box } = await on(cert('A'));
    box.fail = 'denied';
    await e.check();
    let saved = '';
    (e as unknown as { d: { notify: () => void } }).d.notify = () => (saved = mac.read('data/state.json'));
    await e.check();
    expect(saved).toContain('"told": "hard"');
  });
  it('сбой сети между отказами счёт начинает заново', async () => {
    const { mac, e, box } = await on(cert('A'));
    for (const code of ['denied', 'offline', 'denied'] as const) {
      box.fail = code;
      await e.check();
    }
    expect(mac.notes).toEqual([]);
  });
  it('несколько новых и несколько убранных — по одному уведомлению, а в истории каждый', async () => {
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(cert) as [Made, Made, Made, Made];
    const { mac, e, box } = await on(a, b);
    await e.approve(a.fp, a.fp);
    await e.approve(b.fp, b.fp);
    mac.notes.length = 0;
    box.certs = [c, d];
    await e.check();
    expect(mac.notes).toEqual([
      { title: 'Новые сертификаты', text: '2 сертификата ждут сверки', go: `ask:${c.fp}` },
      { title: 'Сертификаты убраны из репозитория', text: 'Компании больше не нужны 2 сертификата' },
    ]);
    expect(titles(e).slice(0, 4).sort()).toEqual(['A убран из репозитория', 'B убран из репозитория', 'Появился C', 'Появился D']); // prettier-ignore
    mac.notes.length = 0;
    await e.check();
    expect(mac.notes).toEqual([]);
  });
  it('неподходящий файл виден в источнике и один раз в истории, без уведомления', async () => {
    const root = cert('A');
    const { mac, e, box } = await on(root);
    const mid = make({ name: 'Mid', by: root });
    box.extra = mid.pem;
    box.secrets = ['server.p12'];
    await e.check();
    await e.check();
    expect(e.snapshot().sources[0]!.skipped).toEqual([
      { name: 'server.p12', why: 'в файле может быть закрытый ключ' },
      { name: 'Mid', why: 'это промежуточный сертификат, его присылает сам сайт' },
    ]);
    expect(titles(e).filter((t) => t.includes('не подошли'))).toEqual(['В «Meridian» не подошли новые файлы: 2']);
    expect(mac.notes).toEqual([]);
  });
  it('то, что не подошло при подключении, в историю не пишет: это уже показало окно', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const root = cert('A');
    hosted(e, [root]).extra = make({ name: 'Mid', by: root }).pem;
    await e.connect(URL_);
    await e.check();
    expect(titles(e)).toEqual(['Подключён репозиторий «Meridian»']);
    expect(e.snapshot().sources[0]!.skipped).toHaveLength(1);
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
  it('убранный сайт больше не проверяет, и жалоба инструмента на него пропадает', async () => {
    const mac = new Mac();
    rmSync(join(mac.home, '.nvm'), { recursive: true });
    // Node.js, который сайту не верит, хотя сертификат установлен.
    writeFileSync(
      join(mac.home, 'brew/Cellar/node/26.0.0/bin/node'),
      '#!/bin/sh\necho UNABLE_TO_GET_ISSUER_CERT_LOCALLY\n',
      { mode: 0o755 },
    );
    chmodSync(join(mac.home, 'brew/Cellar/node/26.0.0/bin/node'), 0o755);
    const e = mac.engine({ open: true });
    const a = cert('A');
    hosted(e, [a]);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    const [one, two] = [await site(a), await site(a)];
    await e.addSite(one);
    await e.addSite(two);
    const sites = (x: Talking) => x.snapshot().sites.map((s) => s.url);
    const bad = () => e.snapshot().tools.filter((t) => t.trouble?.kind === 'site').length;
    expect(sites(e)).toEqual([one, two]);
    expect(bad()).toBe(1);
    // Жалоба относится к последнему проверенному сайту: первый её не снимает.
    expect(e.removeSite(one)).toMatchObject({ ok: true });
    expect(bad()).toBe(1);
    e.removeSite(two);
    expect(bad()).toBe(0);
    expect(sites(e)).toEqual([]);
    mac.calls.length = 0;
    await e.check();
    expect(mac.calls.flat().filter((x) => x === one || x === two)).toEqual([]);
    expect(sites(mac.engine())).toEqual([]);
  });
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
    expect(
      ['git.test', 'https://a.test:8443/x?y', 'http://a.test', 'https://-a.test', 'x'].map((s) => siteUrl(s)),
    ).toEqual(['https://git.test', 'https://a.test:8443', null, null, null]);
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
