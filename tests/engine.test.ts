import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fpsIn } from '../src/core/cert.ts';
import type { Pair } from '../src/shared/model.ts';
import { from, make, tmp, type Made } from './support/certs.ts';
import { JAVA, Mac, type Talking } from './support/mac.ts';

const sum = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
const row = (e: Talking, fp: string): Record<string, Pair> =>
  Object.fromEntries(e.snapshot().tools.map((t) => [t.kind, t.pairs[fp]!]));
const ALL = { keychain: 'ok', node: 'ok', python: 'ok', uv: 'ok', brew: 'ok' };
const cert = (name: string) => make({ name });
async function add(e: Talking, c: Made, ok = true): Promise<void> {
  const f = join(tmp(), 'ca.pem');
  writeFileSync(f, c.pem);
  expect(await e.addFile(f)).toMatchObject({ ok: true, fp: c.fp });
  if (ok) expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: true });
}
const last = (e: Talking) => e.snapshot().events[0]!;

describe.concurrent('согласие', () => {
  it('ставит всюду только после верного отпечатка', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [c, other] = [cert('Root'), cert('Other')];
    await e.start();
    expect(e.snapshot().first).toBe(true);
    await add(e, c, false);
    for (const typed of ['', c.fp.slice(0, 63), other.fp, `${c.fp}AA`])
      expect(await e.approve(c.fp, typed)).toMatchObject({ ok: false, code: 'mismatch' });
    expect(mac.chain.size).toBe(0);
    expect(mac.read('.zshenv')).toBe('');
    expect(await e.approve(c.fp, c.fp.match(/../g)!.join(':').toLowerCase())).toMatchObject({
      ok: true,
      text: 'Root установлен',
    });
    expect(row(e, c.fp)).toEqual(ALL);
    expect(mac.dock.get('NODE_EXTRA_CA_CERTS')).toBe(join(mac.home, '.yakor/node.pem'));
    expect(fpsIn(mac.read('.yakor/bundle.pem'))).toEqual([...mac.roots.map((r) => r.fp), c.fp]);
    expect(last(e)).toMatchObject({ text: 'В связку ключей и 4 инструмента', back: 'undo' });
  });
  it('отпечаток из команды самого Yakor согласием не считает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c, false);
    for (const typed of [`keytool -delete -alias yakor-${c.fp.toLowerCase()}`, `# Yakor ${c.fp}`])
      expect(await e.approve(c.fp, typed)).toMatchObject({ ok: false, code: 'mismatch' });
    expect([mac.chain.size, e.snapshot().certs[0]!.decision]).toEqual([0, 'wait']);
  });
  it('отказ в окне macOS ничего не меняет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c, false);
    mac.deny = true;
    const text = 'Вы не подтвердили установку в macOS. Ничего не изменилось';
    expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: false, code: 'cancelled', text });
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait' });
    expect([mac.chain.size, mac.read('.yakor/node.pem'), mac.read('.zshenv')]).toEqual([0, '', '']);
    expect(existsSync(join(mac.home, 'data/pending.json'))).toBe(false);
  });
  it('окно с паролем можно снять из Yakor', async ({ expect }) => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c, false);
    mac.hang = true;
    const wait = e.approve(c.fp, c.fp);
    await expect.poll(() => mac.calls.some((x) => x[1] === 'add-trusted-cert')).toBe(true);
    expect(e.snapshot().busy).toMatchObject({ what: 'install', human: true });
    e.cancelInstall();
    // Отказался человек в Yakor, а не в macOS: слова те же, что и при отмене до появления окна.
    expect(await wait).toMatchObject({ code: 'cancelled', text: 'Вы отменили установку. Ничего не изменилось' });
    expect([mac.chain.size, e.snapshot().certs[0]!.decision]).toEqual([0, 'wait']);
  });
  it('отмена до появления окна macOS не теряется', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c, false);
    const wait = e.approve(c.fp, c.fp);
    e.cancelInstall();
    expect(await wait).toMatchObject({ code: 'cancelled' });
    expect(mac.calls.some((x) => x[1] === 'add-trusted-cert')).toBe(false);
    expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: true });
  });
  it('из файла с двумя корнями ставит только подтверждённый', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    const f = join(tmp(), 'two.pem');
    writeFileSync(f, a.pem + b.pem);
    await e.addFile(f);
    await e.approve(a.fp, a.fp);
    expect([...mac.chain.keys()]).toEqual([a.fp]);
    expect(fpsIn(mac.read('.yakor/node.pem'))).toEqual([a.fp]);
    expect(
      e
        .snapshot()
        .certs.map((c) => c.decision)
        .sort(),
    ).toEqual(['wait', 'yes']);
  });
  it('о неподходящем файле говорит, что в нём', async () => {
    const e = new Mac().engine();
    const ca = make({ name: 'Root' });
    const site = make({ name: 'portal.romashka.test', san: 'portal.romashka.test', ca: false, by: ca });
    const old = make({ name: 'Old Root', days: [from(-9), from(-2)] });
    const chosen = async (body: string) => {
      const f = join(tmp(), 'x.pem');
      writeFileSync(f, body);
      const r = await e.addFile(f);
      expect(r).toMatchObject({ ok: false });
      return r;
    };
    const pick = async (body: string) => (await chosen(body)).wrong;
    // Под корнем: говорим, чьего сертификата не хватает. Адреса в нём нет, поэтому поможет только письмо.
    expect((await chosen(site.pem)).found).toEqual({
      is: 'letter',
      why: 'none',
      whose: 'portal.romashka.test',
      need: 'Root',
    });
    expect((await chosen(make({ name: 'Mid', by: ca }).pem)).found).toMatchObject({
      is: 'letter',
      whose: 'Mid',
      need: 'Root',
    });
    expect((await chosen(make({ name: 'Анна', ca: false }).pem)).found).toEqual({ is: 'self', whose: 'Анна' });
    expect(await pick(make({ days: [from(5), from(9)] }).pem)).toMatchObject({ kind: 'early' });
    // Рядом с сертификатом сайта лежит истёкший корневой: важнее он.
    expect(await pick(site.pem + old.pem)).toMatchObject({ kind: 'expired', name: 'Old Root' });
    expect(await pick(site.pem.replace(/\n.{20}/, '\n'))).toEqual({ kind: 'damaged' });
    // Целые, но с незнакомым или слабым ключом: повреждёнными их не называем.
    const key = async (...o: string[]) => (await pick(make({ key: ['-algorithm', ...o] }).pem))?.kind;
    expect(await key('RSA', '-pkeyopt', 'rsa_keygen_bits:1024')).toBe('weak');
    // Не secp256k1: на нём падает сам Node 26 (`toLegacyObject`). Electron его не читает, это проверяет e2e.
    expect(await key('ED25519')).toBe('unsure');
    expect(await pick('просто текст')).toBeUndefined();
    expect(e.snapshot().certs).toEqual([]);
  });
  it('файл с ключом не принимает', async () => {
    const e = new Mac().engine();
    const c = cert('A');
    const f = join(tmp(), 'k.pem');
    writeFileSync(f, c.pem + c.key);
    expect(await e.addFile(f)).toMatchObject({ code: 'secret' });
  });
});

describe.concurrent('переменные', () => {
  it('своё значение не трогает и показывает', async () => {
    const mac = new Mac({ zshrc: 'export NODE_EXTRA_CA_CERTS=/my/own.pem\n' });
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    expect(row(e, c.fp)).toEqual({ ...ALL, node: 'own' });
    expect(e.snapshot().tools.find((t) => t.kind === 'node')!.trouble).toMatchObject({
      title: 'Своя настройка',
      text: expect.stringContaining('~/.zshrc') as string,
    });
    expect(mac.read('.zshrc')).toBe('export NODE_EXTRA_CA_CERTS=/my/own.pem\n');
    expect(mac.read('.yakor/env.sh')).not.toContain('NODE_EXTRA');
  });
  it('своя переменная, в которой сертификат уже есть, считается доверием', async () => {
    const c = cert('Root');
    const own = join(tmp(), 'own.pem');
    writeFileSync(own, c.pem);
    const mac = new Mac({ zshenv: `export NODE_EXTRA_CA_CERTS=${own}\n` });
    const e = mac.engine();
    await add(e, c);
    expect(row(e, c.fp).node).toBe('ok');
  });
  it('в чужом файле меняет одну строку, сохраняя права, ссылку и байты', async () => {
    const mac = new Mac();
    const dots = join(mac.home, 'dotfiles');
    mkdirSync(dots);
    const body = Buffer.concat([
      Buffer.from('export MY_TOKEN=x # '),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('\nalias a=b'),
    ]);
    writeFileSync(join(dots, 'zshenv'), body, { mode: 0o600 });
    symlinkSync(join(dots, 'zshenv'), join(mac.home, '.zshenv'));
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    const now = readFileSync(join(dots, 'zshenv'));
    expect(now.subarray(0, body.length).equals(body)).toBe(true);
    expect(now.toString('latin1').match(/# Yakor$/gm)).toHaveLength(1);
    expect(lstatSync(join(mac.home, '.zshenv')).isSymbolicLink()).toBe(true);
    expect(statSync(join(dots, 'zshenv')).mode & 0o777).toBe(0o600);
    await e.check();
    expect(readFileSync(join(dots, 'zshenv')).equals(now)).toBe(true);
    await e.wipe();
    expect(readFileSync(join(dots, 'zshenv')).toString('latin1')).toBe(`${body.toString('latin1')}\n`);
    expect(mac.dock.size).toBe(0);
    expect(existsSync(join(mac.home, '.yakor'))).toBe(false);
  });
  it('без файлов Yakor терминал работает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    await add(e, cert('Root'));
    const { rmSync } = await import('node:fs');
    rmSync(join(mac.home, '.yakor'), { recursive: true });
    const r = await mac.run('/bin/zsh', ['-e', '-c', 'echo жив $NODE_EXTRA_CA_CERTS'], { env: { HOME: mac.home } });
    expect(r).toEqual({ code: 0, out: 'жив\n', err: '' });
  });
});

describe.concurrent('поломка и возврат', () => {
  it('пересборку файла Homebrew замечает один раз, чинит и отменяет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    const clean = readFileSync(mac.brewFile);
    await add(e, c);
    writeFileSync(mac.brewFile, clean);
    await e.check();
    await e.check();
    expect(row(e, c.fp).brew).toBe('lost');
    expect(e.snapshot().broken).toMatchObject({ tool: 'Homebrew' });
    expect(mac.notes.filter((n) => n.title.includes('Homebrew'))).toHaveLength(1);
    expect(await e.fix()).toMatchObject({ ok: true, text: 'Homebrew снова доверяет сертификатам' });
    expect(row(e, c.fp)).toEqual(ALL);
    // Человек отменил: это его решение, а не поломка.
    expect(await e.undo(last(e).id)).toMatchObject({ ok: true });
    await e.check();
    expect(row(e, c.fp)).toEqual({ ...ALL, brew: 'off' });
    expect(e.snapshot().broken).toBeUndefined();
    expect(readFileSync(mac.brewFile, 'utf8').trim()).toBe(clean.toString().trim());
    expect(await e.redo('*')).toMatchObject({ ok: true });
    expect(row(e, c.fp)).toEqual(ALL);
  });
  it('отменяет не по порядку и только своё', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const [a, b] = [cert('A'), cert('B')];
    await add(e, a);
    const first = last(e).id;
    await add(e, b);
    const mine = '# моё\n';
    writeFileSync(mac.brewFile, readFileSync(mac.brewFile, 'utf8') + mine);
    expect(await e.undo(first)).toMatchObject({ ok: true });
    expect([...mac.chain.keys()]).toEqual([b.fp]);
    expect(fpsIn(mac.read('.yakor/node.pem'))).toEqual([b.fp]);
    expect(readFileSync(mac.brewFile, 'utf8')).toContain(mine);
    expect(row(e, b.fp)).toEqual(ALL);
    expect(e.snapshot().certs.find((c) => c.fp === a.fp)!.decision).toBe('wait');
    expect(await e.undo(first)).toMatchObject({ ok: false });
  });
  it('чужой сертификат в связке не присваивает и не убирает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('MDM Root');
    mac.chain.set(c.fp, c.der);
    await add(e, c);
    expect(mac.calls.some((x) => x[1] === 'add-trusted-cert')).toBe(false);
    expect(await e.remove(c.fp)).toMatchObject({ ok: true });
    expect(mac.chain.has(c.fp)).toBe(true);
    expect(last(e).text).toContain('его поставил не Yakor');
    expect(mac.read('.yakor/node.pem')).toBe('');
  });
  it('убирает отовсюду и возвращает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    await e.remove(c.fp);
    expect(mac.chain.size).toBe(0);
    expect(e.snapshot().certs).toEqual([]);
    expect(await e.undo(last(e).id)).toMatchObject({ ok: true });
    expect(row(e, c.fp)).toEqual(ALL);
  });
  it('отказ в пароле при удалении оставляет всё как было', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    mac.deny = true;
    expect(await e.remove(c.fp)).toMatchObject({ code: 'cancelled' });
    await e.check();
    expect(row(e, c.fp)).toEqual(ALL);
  });
  it('обрыв после изменения: при старте узнаёт своё', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    // Как будто питание пропало сразу после записи в файл Homebrew.
    const s = e.store_.state;
    const id = Object.keys(s.owned).find((k) => k.startsWith('brew'))!;
    delete s.owned[id];
    e.store_.save();
    e.store_.begin({ tool: id, add: [c.fp], remove: [] });
    const next = mac.engine();
    await next.start();
    expect(next.store_.state.owned[id]).toEqual([c.fp]);
    expect(next.store_.pending()).toBeNull();
    expect(mac.calls.filter((x) => x[1] === 'add-trusted-cert')).toHaveLength(1);
  });
  it('нечитаемые данные откладывает и сам ничего не меняет', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const c = cert('Root');
    await add(e, c);
    writeFileSync(join(mac.home, 'data/state.json'), '{"format":1,');
    const next = mac.engine();
    await next.start();
    await next.check();
    expect(next.snapshot().damaged).toBe(true);
    expect(await next.fix()).toMatchObject({ code: 'damaged' });
    expect(row(e, c.fp)).toEqual(ALL);
    expect(mac.read('.yakor/env.sh')).toContain('NODE_EXTRA');
    expect(statSync(join(mac.home, 'data')).mode & 0o777).toBe(0o700);
    // Закрыли, не решив: и следующий запуск ничего не трогает.
    const third = mac.engine();
    await third.start();
    await third.check();
    expect(third.snapshot().damaged).toBe(true);
    expect(mac.read('.yakor/env.sh')).toContain('NODE_EXTRA');
    await third.reset();
    // Своё узнал по пометкам в файлах, поэтому сможет и убрать.
    expect(third.snapshot()).toMatchObject({ damaged: false, certs: [{ fp: c.fp, decision: 'yes' }] });
    expect(row(third, c.fp)).toEqual(ALL);
    expect(readdirSync(join(mac.home, 'data')).filter((f) => f.endsWith('.bad'))).toHaveLength(1);
    expect(await third.wipe()).toMatchObject({ ok: true });
    expect(mac.chain.size).toBe(0);
    expect(readFileSync(mac.brewFile, 'utf8')).not.toContain('Yakor');
  });
});

describe.runIf(JAVA)('Java', { timeout: 60_000 }, () => {
  it('ставит, видит обновление как поломку той же Java, чинит и возвращает байт в байт', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    const c = cert('Root');
    const clean = sum(mac.cacerts);
    await add(e, c);
    expect(row(e, c.fp).java).toBe('ok');
    const id = e.snapshot().tools.find((t) => t.kind === 'java')!.id;
    mac.java('21.0.10');
    await e.check();
    const java = e.snapshot().tools.find((t) => t.kind === 'java')!;
    expect([java.id, java.pairs[c.fp]]).toEqual([id, 'lost']);
    expect(last(e).title).toBe('Java 21: пропал 1 сертификат');
    expect(await e.fix()).toMatchObject({ ok: true });
    expect(row(e, c.fp).java).toBe('ok');
    await e.remove(c.fp);
    expect(sum(mac.cacerts)).toBe(clean);
  });
  it('если файл меняют в то же время, отступает, а прежний файл цел', async () => {
    const mac = new Mac({ java: true });
    const e = mac.engine();
    const c = cert('Root');
    let n = 0;
    mac.before = (bin, args) => {
      if (bin.endsWith('keytool') && args.includes('-importcert'))
        writeFileSync(join(mac.cacerts), Buffer.concat([readFileSync(mac.cacerts), Buffer.from([++n])]));
    };
    await add(e, c, false);
    await e.approve(c.fp, c.fp);
    expect(row(e, c.fp).java).not.toBe('ok');
    mac.before = undefined;
    copyFileSync(join(JAVA!, 'lib/security/cacerts'), mac.cacerts);
    expect(await e.fix()).toMatchObject({ ok: true });
    expect(row(e, c.fp).java).toBe('ok');
  });
});
