import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fpsIn, readCerts } from '../src/core/cert.ts';
import type { Deps } from '../src/engine/engine.ts';
import { say } from '../src/i18n/say.ts';
import { Failure } from '../src/platform/types.ts';
import type { Pair } from '../src/shared/model.ts';
import type { Fetched } from '../src/sources/git.ts';
import { from, make, tmp, type Made } from './support/certs.ts';
import { JAVA, Mac, type Talking } from './support/mac.ts';

/** Отзыв доверия: «убрано» говорим, только когда правда убрано, и ничего своего не теряем. */
const sum = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const cert = (name: string) => make({ name });
const tool = (e: Talking, kind: string) => e.snapshot().tools.find((t) => t.kind === kind)!;
const pair = (e: Talking, kind: string, fp: string): Pair => tool(e, kind).pairs[fp]!;
async function add(e: Talking, ...all: Made[]): Promise<void> {
  for (const c of all) {
    const f = join(tmp(), 'ca.pem');
    writeFileSync(f, c.pem);
    await e.addFile(f);
    expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: true });
  }
}
const last = (e: Talking) => e.snapshot().events[0]!;

describe.runIf(JAVA)('Java, которую менять нельзя', { timeout: 60_000 }, () => {
  it('внутри чужой программы не меняет даже для первого сертификата', async () => {
    const mac = new Mac();
    const file = mac.sealed('IDEA');
    const was = sum(file);
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    expect(sum(file)).toBe(was);
    expect(pair(e, 'java', c.fp)).toBe('sealed');
    await e.fix();
    expect(sum(file)).toBe(was);
  });
  it('от администратора: команда готова сразу, а после «Убрать» остаток виден вместе с командой', async () => {
    const mac = new Mac({ java: true });
    const file = mac.cacerts;
    chmodSync(file, 0o444);
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    expect(pair(e, 'java', c.fp)).toBe('admin');
    expect(existsSync(join(mac.home, `.yakor/certs/${c.fp.toLowerCase()}.pem`))).toBe(true);
    // Человек выполнил команду: `sudo` в тесте нет, поэтому права на минуту открываем.
    const shell = async (cmd: string) => {
      chmodSync(file, 0o644);
      const r = await mac.run('/bin/zsh', ['-c', cmd.replaceAll('sudo ', '')], { env: { HOME: mac.home } });
      chmodSync(file, 0o444);
      expect(r.code, r.out + r.err).toBe(0);
    };
    await shell(tool(e, 'java').trouble!.command!);
    await e.check();
    expect(pair(e, 'java', c.fp)).toBe('ok');
    expect(await e.remove(c.fp)).toMatchObject({ ok: true, text: 'A убран, но не везде' });
    expect(last(e).text).toContain('Java 21');
    expect(tool(e, 'java').trouble).toMatchObject({ kind: 'left', title: 'Сертификат остался' });
    await shell(tool(e, 'java').trouble!.command!);
    await e.check();
    expect(tool(e, 'java').trouble?.kind).not.toBe('left');
    expect(e.snapshot().mine).toBe(false);
  });
  it('пропавшая на время Java после возвращения чистится сама', async () => {
    const mac = new Mac({ java: true });
    const clean = sum(mac.cacerts);
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a, b);
    const opt = join(mac.home, 'brew/opt/openjdk@21');
    renameSync(opt, `${opt}.away`);
    await e.remove(a.fp);
    await e.remove(b.fp);
    renameSync(`${opt}.away`, opt);
    expect(sum(mac.cacerts)).not.toBe(clean);
    await e.check();
    expect(sum(mac.cacerts)).toBe(clean);
  });
  it('один закрытый файл не мешает убрать остальное', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    chmodSync(mac.cacerts, 0o444);
    expect(await e.wipe()).toMatchObject({ ok: true, text: 'Yakor убрал своё, но не везде' });
    expect(mac.chain.size).toBe(0);
    expect(readFileSync(mac.brewFile, 'utf8')).not.toContain('Yakor');
    // Решение человека сильнее: это остаток, а не поломка, и вернуть сертификат Yakor не предлагает.
    expect(e.snapshot().broken).toBeUndefined();
    chmodSync(mac.cacerts, 0o644);
    await e.check();
    expect(e.snapshot().mine).toBe(false);
  });
});

describe.concurrent('отзыв доверия', () => {
  it('убранный сертификат не возвращается в файл Node.js', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a, b);
    const dirs = ['brew/opt/node', '.nvm'].map((d) => join(mac.home, d));
    for (const d of dirs) renameSync(d, `${d}.away`);
    await e.remove(a.fp);
    for (const d of dirs) renameSync(`${d}.away`, d);
    await e.check();
    await e.fix();
    expect(fpsIn(mac.read('.yakor/node.pem'))).toEqual([b.fp]);
  });
  it('отказ «denied» при удалении — это отказ, доверие и запись о нём остаются', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    mac.deny = true;
    mac.refusal = 'SecTrustSettingsRemoveTrustSettings: The authorization was denied.';
    expect(await e.remove(c.fp)).toMatchObject({ code: 'cancelled' });
    mac.refusal = 'SecTrustSettingsRemoveTrustSettings: Something new';
    expect(await e.remove(c.fp)).toMatchObject({ code: 'failed' });
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'yes' });
    mac.deny = false;
    expect(await e.remove(c.fp)).toMatchObject({ ok: true });
    expect(mac.chain.size).toBe(0);
  });
  it('согласие на часть: подтверждённое убирает до конца, остальное не трогает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a, b);
    mac.yes = 1;
    expect(await e.wipe()).toMatchObject({
      ok: false,
      code: 'cancelled',
      text: expect.stringContaining('1 из 2') as string,
    });
    const [kept] = [...mac.chain.keys()];
    expect(mac.chain.size).toBe(1);
    expect(fpsIn(mac.read('.yakor/node.pem'))).toEqual([kept]);
    expect(pair(e, 'brew', kept!)).toBe('ok');
    expect(e.snapshot().broken).toBeUndefined();
  });
  it('после удаления папки с данными находит своё и ничего не ломает', async () => {
    const mac = new Mac();
    const [a, b] = [cert('A'), cert('B')];
    const e = mac.engine();
    await add(e, a, b);
    // B на Mac уже не доверяют: согласия на него нет, поэтому это остаток.
    mac.chain.delete(b.fp);
    const env = mac.read('.yakor/env.sh');
    rmSync(join(mac.home, 'data'), { recursive: true });
    const next = mac.engine();
    await next.start();
    expect(mac.read('.yakor/env.sh')).toBe(env);
    expect(mac.read('.zshenv')).toContain('# Yakor');
    expect(next.snapshot().certs.map((c) => [c.name, c.decision])).toEqual([['A', 'yes']]);
    await next.check();
    expect(fpsIn(mac.read('.yakor/node.pem'))).toEqual([a.fp]);
    expect(await next.wipe()).toMatchObject({ ok: true });
    expect([mac.chain.size, mac.read('.zshenv'), next.snapshot().mine]).toEqual([0, '', false]);
  });
  it('сертификат MDM при восстановлении своим не считает', async () => {
    const mac = new Mac();
    const c = cert('MDM');
    mac.chain.set(c.fp, c.der);
    mac.system.add(c.fp);
    await add(mac.engine(), c);
    rmSync(join(mac.home, 'data'), { recursive: true });
    const next = mac.engine();
    await next.start();
    await next.wipe();
    expect(mac.chain.has(c.fp)).toBe(true);
  });
});

describe.concurrent('когда не всё в порядке', () => {
  it('закрытый ~/.zshenv: сертификаты стоят, движок запускается, у инструмента подсказка', async () => {
    const mac = new Mac();
    const nix = join(mac.home, 'nix');
    mkdirSync(nix);
    writeFileSync(join(nix, 'zshenv'), 'export A=1\n');
    symlinkSync(join(nix, 'zshenv'), join(mac.home, '.zshenv'));
    chmodSync(nix, 0o555);
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    expect(last(e)).toMatchObject({ title: 'A установлен', back: 'undo' });
    expect(tool(e, 'node').trouble).toMatchObject({
      title: 'Нужна ваша строка',
      text: expect.stringContaining('~/.zshenv') as string,
    });
    await mac.engine().start();
    // Человек добавил строку сам.
    chmodSync(nix, 0o755);
    writeFileSync(join(nix, 'zshenv'), `export A=1\n${tool(e, 'node').trouble!.command!}\n`);
    chmodSync(nix, 0o555);
    await e.check();
    expect(pair(e, 'node', c.fp)).toBe('ok');
    chmodSync(nix, 0o755);
  });
  it('ссылку на неподключённый диск файлом не заменяет', async () => {
    const mac = new Mac();
    symlinkSync('/Volumes/нет/zshenv', join(mac.home, '.zshenv'));
    const e = mac.engine();
    await add(e, cert('A'));
    expect(existsSync(join(mac.home, '.zshenv'))).toBe(false);
    expect(tool(e, 'node').trouble?.title).toBe('Нужна ваша строка');
  });
  it('оболочка молчит: «не проверен», а не «пропал», и без уведомлений', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    mac.notes.length = 0;
    mac.mute = true;
    await e.check();
    expect(['node', 'python', 'uv'].map((k) => pair(e, k, c.fp))).toEqual(['unsure', 'unsure', 'unsure']);
    expect(e.snapshot().broken).toBeUndefined();
    expect(mac.notes).toEqual([]);
    mac.mute = false;
    await e.check();
    expect(pair(e, 'node', c.fp)).toBe('ok');
  });
  it('отменённая установка не мешает потом вернуть другой сертификат', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a);
    await e.remove(a.fp);
    const id = last(e).id;
    const f = join(tmp(), 'b.pem');
    writeFileSync(f, b.pem);
    await e.addFile(f);
    const wait = e.approve(b.fp, b.fp);
    e.cancelInstall();
    await wait;
    expect(await e.undo(id)).toMatchObject({ ok: true });
  });
  it('выход дописывает начатое, а новое и долгую проверку не ждёт', async ({ expect }) => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('A');
    await add(e, c);
    const { d } = e as unknown as { d: Deps };
    d.git.fetch = () => new Promise(() => {});
    e.store_.state.sources.push({ id: 'x', url: 'https://github.com/a/b', name: 'A', host: 'github.com', repo: 'a/b', wantBranch: '', wantFolder: '', branch: 'main', folder: '' }); // prettier-ignore
    void e.check();
    await expect.poll(() => e.snapshot().busy?.what).toBe('check');
    const later = e.remove(c.fp).catch((x: Error) => x.message);
    await e.close();
    expect(mac.chain.size).toBe(1);
    void later;
  });
  it('выключенный uv новый сертификат не включает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a);
    e.store_.state.off.uv = [a.fp];
    delete e.store_.state.owned.uv;
    await e.check();
    await e.redo('node');
    await add(e, b);
    expect(e.store_.state.owned.uv).toBeUndefined();
    expect(pair(e, 'uv', b.fp)).not.toBe('lost');
  });
});

describe.concurrent('источник', () => {
  const URL_ = 'https://github.com/meridian/certs';
  function hosted(e: Talking, box: { list: Made[] }): void {
    const { d } = e as unknown as { d: Deps };
    d.git.fetch = (): Promise<Fetched> => {
      const r = readCerts('a.pem', Buffer.from(box.list.map((c) => c.pem).join('')));
      return Promise.resolve({ branch: 'main', folder: '', roots: r.roots, refused: r.refused, secrets: [], commit: { author: 'Анна', date: '' } }); // prettier-ignore
    };
  }
  it('истёкший, но лежащий в репозитории, убранным не называет и чинить не предлагает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, old] = [cert('A'), make({ name: 'Old', days: [from(-400), from(-1)] })];
    const box = { list: [a] };
    hosted(e, box);
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    // Сертификат ставили, пока он действовал.
    const s = e.store_.state;
    s.certs[old.fp] = {
      ...s.certs[a.fp]!,
      name: 'Old',
      der: old.der.toString('base64'),
      to: new Date(Date.now() - 86_400_000).toISOString(),
    };
    box.list = [a, old];
    await e.check();
    const seen = e.snapshot();
    expect(seen.certs.find((c) => c.fp === old.fp)!.goneAt).toBeUndefined();
    expect(seen.broken).toBeUndefined();
    expect(seen.events.filter((x) => x.title === 'Old истёк')).toHaveLength(1);
  });
  it('после «Убрать всё» подключённый заново спрашивает согласие', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    hosted(e, { list: [a] });
    await e.connect(URL_);
    await e.approve(a.fp, a.fp);
    await e.wipe();
    expect(await e.connect(URL_)).toMatchObject({ ok: true, text: 'Репозиторий подключён. Сверьте сертификаты' });
    expect(e.snapshot().certs).toMatchObject([{ fp: a.fp, decision: 'wait' }]);
  });
});

describe('второе ревью: «доверяет» и «лежит здесь» — разное', { timeout: 60_000 }, () => {
  const titles = (e: Talking) => e.snapshot().events.map((x) => x.title);

  it('отказ и частичное согласие при «Исправить» в историю успехом не попадают', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a, b);
    mac.chain.clear();
    await e.check();
    const was = titles(e).length;
    mac.deny = true;
    expect(await e.fix()).toMatchObject({
      code: 'cancelled',
      text: expect.stringContaining('Ничего не изменилось') as string,
    });
    expect(titles(e)).toHaveLength(was);
    expect(e.snapshot().failed).toBeUndefined();
    mac.deny = false;
    mac.yes = 1;
    expect(await e.fix()).toMatchObject({ code: 'cancelled', text: expect.stringContaining('На остальное') as string });
    expect(last(e).text).toBe('Добавлен 1 сертификат');
    expect(mac.chain.size).toBe(1);
  });
  it('отказ убрать истёкший оставляет запись о нём', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    // Срок вышел: подменяем сертификат уже истёкшим, как если бы прошло время.
    const old = make({ name: 'Old', days: [from(-400), from(-1)] });
    const s = e.store_.state;
    s.certs[old.fp] = {
      ...s.certs[a.fp]!,
      name: 'Old',
      der: old.der.toString('base64'),
      to: new Date(Date.now() - 86_400_000).toISOString(),
    };
    s.owned.keychain!.push(old.fp);
    mac.chain.set(old.fp, old.der);
    mac.deny = true;
    expect(await e.remove(old.fp)).toMatchObject({ code: 'cancelled' });
    expect(e.store_.state.certs[old.fp]!.decision).toBe('yes');
    expect(e.store_.state.owned.keychain).toContain(old.fp);
    mac.deny = false;
    expect(await e.remove(old.fp)).toMatchObject({ ok: true });
    expect(mac.chain.has(old.fp)).toBe(false);
  });
  it('поставленное потом администратором остаётся, и об этом сказано', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    mac.system.add(a.fp);
    // В личной связке он тоже есть, поэтому удаление проходит, а доверие держит MDM.
    expect(await e.remove(a.fp)).toMatchObject({ ok: true, text: 'A убран, но не везде' });
    expect(last(e).text).toContain('Остался там, где его поставил не Yakor: Связка ключей');
  });
  it('переписанный кем-то блок Homebrew всё равно узнаёт и убирает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    writeFileSync(mac.brewFile, readFileSync(mac.brewFile, 'latin1').replaceAll('\n', '\r\n'));
    expect(await e.remove(a.fp)).toMatchObject({ text: 'A убран отовсюду' });
    expect(readFileSync(mac.brewFile, 'latin1')).not.toContain('Yakor');
  });
  it('команда для закрытого Homebrew убирает только свой блок', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a, b);
    const dir = join(mac.brewFile, '..');
    chmodSync(mac.brewFile, 0o444);
    chmodSync(dir, 0o555);
    await e.remove(a.fp);
    const { trouble } = tool(e, 'brew');
    chmodSync(dir, 0o755);
    chmodSync(mac.brewFile, 0o644);
    expect(trouble).toMatchObject({ kind: 'left' });
    const r = await mac.run('/bin/zsh', ['-c', trouble!.command!.replaceAll('sudo ', '')]);
    expect(r.code, r.err).toBe(0);
    expect(fpsIn(readFileSync(mac.brewFile, 'latin1'))).toEqual([...mac.roots.map((x) => x.fp), b.fp]);
  });
  it('отмена действует, даже когда окна с паролем нет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    mac.chain.set(a.fp, a.der);
    mac.system.add(a.fp);
    const f = join(tmp(), 'a.pem');
    writeFileSync(f, a.pem);
    await e.addFile(f);
    const wait = e.approve(a.fp, a.fp);
    e.cancelInstall();
    expect(await wait).toMatchObject({ code: 'cancelled' });
    expect(mac.read('.yakor/node.pem')).toBe('');
    expect(e.snapshot().certs[0]!.decision).toBe('wait');
  });
  it('обрыв посреди «Убрать» помнит решение и доделывает уборку', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    const save = e.store_.begin.bind(e.store_);
    e.store_.begin = (p) => {
      save(p);
      if (p.tool === 'node') throw new Error('питание пропало');
    };
    const end = e.store_.save.bind(e.store_);
    const kept = join(mac.home, 'kept');
    e.store_.save = () => {
      end();
      if (!existsSync(kept) && e.store_.state.certs[a.fp]!.decision === 'no') {
        mkdirSync(kept);
        writeFileSync(join(kept, 'state.json'), readFileSync(join(mac.home, 'data/state.json')));
      }
    };
    await e.remove(a.fp).catch(() => {});
    expect(existsSync(join(kept, 'state.json'))).toBe(true);
    mac.notes.length = 0;
    const next = mac.engine({ data: kept });
    await next.start();
    await next.check();
    expect(next.snapshot().broken).toBeUndefined();
    expect(mac.notes).toEqual([]);
    expect(next.snapshot().mine).toBe(false);
    expect(readFileSync(mac.brewFile, 'utf8')).not.toContain('Yakor');
  });
  it('старая отмена не снимает того, что вернули позже', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    const first = last(e).id;
    await e.remove(a.fp);
    expect(await e.undo(last(e).id)).toMatchObject({ ok: true });
    expect(await e.undo(first)).toMatchObject({ code: 'gone' });
    expect(mac.chain.has(a.fp)).toBe(true);
    expect(await e.undo(last(e).id)).toMatchObject({ ok: true });
    expect(mac.chain.has(a.fp)).toBe(false);
  });
  it('отмена установки говорит об открытых терминалах', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('A'));
    expect((await e.undo(last(e).id)).text).toContain('терминалы откройте заново');
  });
  it('обрыв, после которого инструмента нет, запись о своём не теряет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    delete e.store_.state.owned.node;
    e.store_.save();
    e.store_.begin({ tool: 'node', add: [a.fp], remove: [] });
    for (const d of ['brew/opt/node', '.nvm']) renameSync(join(mac.home, d), join(mac.home, `${d}.away`));
    const next = mac.engine();
    await next.start();
    expect(next.store_.state.owned.node).toEqual([a.fp]);
  });
  it('чужой промежуточный с пометкой Yakor при восстановлении не берёт', async () => {
    const mac = new Mac();
    const root = cert('R');
    const mid = make({ name: 'Mid', by: root });
    mkdirSync(join(mac.home, '.yakor'));
    writeFileSync(join(mac.home, '.yakor/node.pem'), mid.pem);
    mac.chain.set(mid.fp, mid.der);
    const e = mac.engine();
    await e.start();
    expect(e.snapshot().certs).toEqual([]);
  });
});

describe.runIf(JAVA)('второе ревью: Java', { timeout: 60_000 }, () => {
  it('сбой keytool не теряет запись о своём и не выдаёт себя за чужой пароль', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    const good = readFileSync(mac.cacerts);
    writeFileSync(mac.cacerts, 'сломано');
    expect(await e.remove(a.fp)).toMatchObject({ ok: true, text: 'A убран, но не везде' });
    expect(tool(e, 'java').trouble).toMatchObject({ kind: 'left' });
    writeFileSync(mac.cacerts, good);
    await e.check();
    expect(e.snapshot().mine).toBe(false);
    expect(
      (await mac.run(join(JAVA!, 'bin/keytool'), ['-list', '-keystore', mac.cacerts, '-storepass', 'changeit'])).out,
    ).not.toContain('yakor-');
  });
  it('неудачное «Исправить» называет настоящую причину', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    await add(e, cert('A'));
    mac.java('21.0.10');
    await e.check();
    const n = e.snapshot().events.length;
    (e as unknown as { d: Deps }).d.tools.find((t) => 'known' in t)!.apply = () =>
      Promise.reject(new Failure(say('err.keytool')));
    expect(await e.fix()).toMatchObject({ code: 'failed' });
    expect(e.snapshot().failed?.text).toContain('Программа keytool не смогла');
    // Слова чужой ошибки в окно не попадают: в них бывают пути и имена.
    (e as unknown as { d: Deps }).d.tools.find((t) => 'known' in t)!.apply = () =>
      Promise.reject(new Error('ENOENT /nowhere/secret'));
    await e.fix();
    expect(e.snapshot().failed?.text).toBe('Файл не удалось изменить. Прежний файл на месте.');
    expect(e.snapshot().events).toHaveLength(n);
  });
  it('отозванный источником вернуть без нового согласия нельзя, даже если остаток лежит в Java', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    const a = cert('A');
    const box = { list: [a] };
    const { d } = e as unknown as { d: Deps };
    d.git.fetch = (): Promise<Fetched> => {
      const r = readCerts('a.pem', Buffer.from(box.list.map((c) => c.pem).join('')));
      return Promise.resolve({ branch: 'main', folder: '', roots: r.roots, refused: r.refused, secrets: [], commit: { author: 'Анна', date: '' } }); // prettier-ignore
    };
    await e.connect('https://github.com/meridian/certs');
    await e.approve(a.fp, a.fp);
    chmodSync(mac.cacerts, 0o444);
    await e.remove(a.fp);
    const id = last(e).id;
    box.list = [];
    await e.check();
    expect(await e.undo(id)).toMatchObject({ ok: true, text: 'A ждёт сверки' });
    expect(mac.chain.size).toBe(0);
  });
});

describe('третье ревью: доверие без согласия и честные отмены', { timeout: 60_000 }, () => {
  const file = async (e: Talking, c: Made) => {
    const f = join(tmp(), 'ca.pem');
    writeFileSync(f, c.pem);
    await e.addFile(f);
  };
  /** Движок упал между паролем и записью согласия. */
  async function torn(mac: Mac, c: Made): Promise<Talking> {
    const first = mac.engine();
    await file(first, c);
    first.store_.begin({ tool: 'keychain', add: [c.fp], remove: [] });
    mac.chain.set(c.fp, c.der);
    const e = mac.engine();
    await e.start();
    return e;
  }
  it('после обрыва показывает доверие без согласия, а «Не доверять» его убирает', async () => {
    const mac = new Mac();
    const a = cert('A');
    const e = await torn(mac, a);
    expect(e.snapshot().certs[0]!.decision).toBe('wait');
    expect(tool(e, 'keychain').trouble).toMatchObject({ kind: 'left', title: 'Доверяет без согласия', fp: a.fp });
    // Само окно с паролем не появляется.
    await e.check();
    expect(mac.chain.has(a.fp)).toBe(true);
    expect(await e.decline(a.fp)).toMatchObject({ ok: true });
    expect(mac.chain.has(a.fp)).toBe(false);
    expect(tool(e, 'keychain').trouble).toBeUndefined();
    // Согласия не было, поэтому «Вернуть» только ставит в очередь.
    expect(await e.undo(last(e).id)).toMatchObject({ ok: true });
    expect(mac.chain.has(a.fp)).toBe(false);
  });
  it('отмена опоздала к паролю: говорит об этом и даёт убрать', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await file(e, a);
    mac.before = (_, args) => {
      if (args[0] !== 'add-trusted-cert') return;
      // Доверие записано, но программу уже остановили.
      mac.chain.set(a.fp, a.der);
      mac.deny = true;
    };
    expect(await e.approve(a.fp, a.fp)).toMatchObject({ code: 'late' });
    mac.before = undefined;
    mac.deny = false;
    expect(tool(e, 'keychain').trouble).toMatchObject({ kind: 'left', fp: a.fp });
    expect(await e.remove(a.fp)).toMatchObject({ ok: true });
    expect(mac.chain.size).toBe(0);
  });
  it('отмена настройки uv выключает его целиком', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b, c] = [cert('A'), cert('B'), cert('C')];
    await add(e, a);
    writeFileSync(join(mac.home, '.yakor/env.sh'), '');
    mac.dock.clear();
    await e.check();
    expect(await e.fix()).toMatchObject({ ok: true });
    const id = last(e).id;
    await add(e, b);
    expect(await e.undo(id)).toMatchObject({ ok: true });
    expect(mac.read('.yakor/env.sh')).not.toContain('UV_');
    expect([pair(e, 'uv', a.fp), pair(e, 'uv', b.fp)]).toEqual(['off', 'off']);
    await add(e, c);
    expect(pair(e, 'uv', c.fp)).toBe('off');
    expect(await e.redo('uv')).toMatchObject({ ok: true });
    expect([a, b, c].map((x) => pair(e, 'uv', x.fp))).toEqual(['ok', 'ok', 'ok']);
  });
  it('«Настроить снова» не тревожит, а отказ оставляет всё выключенным', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    writeFileSync(mac.brewFile, mac.roots.map((r) => r.pem).join('\n'));
    mac.chain.clear();
    await e.check();
    await e.fix();
    await e.undo(last(e).id);
    expect(['keychain', 'brew'].map((k) => pair(e, k, a.fp))).toEqual(['off', 'off']);
    mac.notes.length = 0;
    expect(await e.redo('brew')).toMatchObject({ ok: true });
    mac.deny = true;
    expect(await e.redo('keychain')).toMatchObject({ code: 'cancelled' });
    expect(pair(e, 'keychain', a.fp)).toBe('off');
    expect(mac.notes).toEqual([]);
    expect(e.snapshot().broken).toBeUndefined();
  });
  it('пропавший инструмент не мешает отменить остальное', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    rmSync(join(mac.home, '.yakor/node.pem'));
    writeFileSync(mac.brewFile, mac.roots.map((r) => r.pem).join('\n'));
    await e.check();
    await e.fix();
    for (const d of ['brew/opt/node', '.nvm']) renameSync(join(mac.home, d), join(mac.home, `${d}.away`));
    const { id } = last(e);
    await e.check();
    expect(await e.undo(id)).toMatchObject({ ok: true });
    expect(readFileSync(mac.brewFile, 'utf8')).not.toContain('Yakor');
  });
  it('изменил, а проверить не смог: запись в истории и отмена есть', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('A'));
    rmSync(join(mac.home, '.yakor/node.pem'));
    await e.check();
    const sync = (e as unknown as { d: Deps }).d.env;
    const real = sync.sync.bind(sync);
    sync.sync = async (n) => {
      const l = await real(n);
      mac.mute = true;
      return l;
    };
    await e.fix();
    expect(last(e)).toMatchObject({ title: expect.stringContaining('не подтверждено') as string, back: 'undo' });
  });
  it('выключенный uv остаётся выключенным и после «Убрать всё» с возвратом', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    e.store_.state.off.uv = [a.fp];
    delete e.store_.state.owned.uv;
    await e.wipe();
    await e.undo(last(e).id);
    await e.approve(a.fp, a.fp);
    expect(e.store_.state.owned.uv).toBeUndefined();
    expect(pair(e, 'node', a.fp)).toBe('ok');
  });
  it('доверие снято, а файл из связки не удалился: это не «вы не дали согласия»', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('A'));
    const { keychain } = (e as unknown as { d: Deps }).d;
    const real = keychain.apply.bind(keychain);
    keychain.apply = async (...x) => {
      await real(...x);
      throw new Error('macOS не убрала сертификат из связки ключей');
    };
    expect(await e.wipe()).toMatchObject({ ok: true, text: 'Yakor убрал всё, что добавлял' });
  });
  it('другая просьба не стирает отмену, которая ждёт очереди', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await file(e, a);
    const check = e.check();
    const wait = e.approve(a.fp, a.fp);
    e.cancelInstall();
    void e.fix();
    expect(await wait).toMatchObject({ code: 'cancelled' });
    await check;
    expect(mac.chain.size).toBe(0);
  });
  it('не говорит «отовсюду», пока инструмента нет на Mac', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    for (const d of ['brew/opt/node', '.nvm']) renameSync(join(mac.home, d), join(mac.home, `${d}.away`));
    expect(await e.remove(a.fp)).toMatchObject({ text: 'A убран, но Node.js сейчас нет на Mac' });
  });
});

describe.runIf(JAVA)('третье ревью: Java', { timeout: 60_000 }, () => {
  it('новая закрытая Java: файл для команды готов сразу после проверки', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const a = cert('A');
    await add(e, a);
    mac.java('21.0.9');
    chmodSync(mac.cacerts, 0o444);
    await e.check();
    const { command } = tool(e, 'java').trouble!;
    expect(command).not.toMatch(/\bfor\b|\*/);
    expect(existsSync(join(mac.home, `.yakor/certs/${a.fp.toLowerCase()}.pem`))).toBe(true);
    chmodSync(mac.cacerts, 0o644);
    const r = await mac.run('/bin/zsh', ['-c', command!.replaceAll('sudo ', '')], { env: { HOME: mac.home } });
    expect(r.code, r.out + r.err).toBe(0);
    await e.check();
    expect(pair(e, 'java', a.fp)).toBe('ok');
  });
  it('Java, которой не было при восстановлении, потом узнаётся по пометке', async () => {
    const mac = new Mac({ java: true });
    const a = cert('A');
    await add(mac.engine(), a);
    const opt = join(mac.home, 'brew/opt/openjdk@21');
    renameSync(opt, `${opt}.away`);
    rmSync(join(mac.home, 'data'), { recursive: true });
    const e = mac.engine();
    await e.start();
    renameSync(`${opt}.away`, opt);
    await e.check();
    expect(await e.remove(a.fp)).toMatchObject({ text: 'A убран отовсюду' });
    expect(e.snapshot().mine).toBe(false);
  });
});
