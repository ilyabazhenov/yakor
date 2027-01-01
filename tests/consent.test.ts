import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as secure } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { make, tmp, type Made } from './support/certs.ts';
import { Mac, type Talking } from './support/mac.ts';

const shut: (() => void)[] = [];
afterAll(() => shut.splice(0).forEach((f) => f()));
const pick = (e: Talking, c: Made) => {
  const f = join(tmp(), 'ca.pem');
  writeFileSync(f, c.pem);
  return e.addFile(f);
};
/** MDM или администратор уже поставил этот корень. */
const trust = (mac: Mac, c: Made) => {
  mac.chain.set(c.fp, c.der);
  mac.system.add(c.fp);
};
const proof = (e: Talking, c: Made) => e.snapshot().certs.find((x) => x.fp === c.fp)?.proof;
const asked = (mac: Mac) => mac.calls.filter((c) => c[1] === 'add-trusted-cert').length;
/** Корень, который Yakor скачал сам. */
async function load(e: Talking, c: Made): Promise<void> {
  const on = (s: ReturnType<typeof createServer> | ReturnType<typeof secure>) =>
    new Promise<number>((ok) => {
      shut.push(() => s.close());
      s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port));
    });
  const port = await on(createServer((_, r) => r.end(c.der)));
  const leaf = make({ name: 'jira', ca: false, san: 'localhost', by: c, aia: [`http://127.0.0.1:${port}/r.crt`] });
  const site = await on(secure({ key: leaf.key, cert: leaf.pem }));
  const f = await e.find(`https://localhost:${site}`);
  // Второй раз скачивать нечего: сертификат Yakor уже знает.
  expect((f.is === 'ask' ? await e.findLoad(f.id) : f).is).toBe('root');
}

// По очереди: соседи заняли бы процесс дольше, чем поддельный Mac ждёт ответа сервера.
describe('согласие без отпечатка', () => {
  it('macOS уже доверяет: ставит в инструменты одной кнопкой, пароля не просит', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    expect(proof(e, c)).toBe('mac');
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: true, text: 'Root установлен' });
    expect(asked(mac)).toBe(0);
    expect(mac.read('.yakor/node.pem')).toContain(c.pem.split('\n')[1]);
    expect(e.snapshot().events[0]).toMatchObject({ title: 'Root установлен', text: 'Добавлен в 4 инструмента' });
    // Отмена забирает своё, а чужое доверие остаётся, и снова можно обойтись без отпечатка.
    await e.undo(e.snapshot().events[0]!.id);
    expect(mac.chain.has(c.fp)).toBe(true);
    expect(mac.read('.yakor/node.pem')).not.toContain(c.pem.split('\n')[1]);
    expect(proof(e, c)).toBe('mac');
  });
  it('доверие macOS проверяет заново: пропало — без предупреждения не ставит', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    mac.chain.clear();
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: false, code: 'mismatch' });
    expect(mac.chain.size).toBe(0);
    expect(mac.read('.yakor/node.pem')).toBe('');
  });
  it('доверие, которое оставил сам Yakor без согласия, не в счёт', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    await e.approve(c.fp, c.fp);
    // Движок упал между паролем и записью согласия.
    e.store_.state.certs[c.fp]!.decision = 'wait';
    await e.check();
    expect(mac.chain.has(c.fp)).toBe(true);
    expect(proof(e, c)).toBe('soft');
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: false });
  });
  it('связка не ответила — это не доверие', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    mac.before = (_, args) => {
      if (args[0] === 'verify-cert') throw new Error('timeout');
    };
    const e = mac.engine();
    expect(await pick(e, c)).toMatchObject({ ok: true });
    expect(proof(e, c)).toBe('soft');
  });
  it('файл: только после предупреждения, и это видно в истории', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    expect(proof(e, c)).toBe('soft');
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: false, code: 'mismatch' });
    expect(mac.chain.size).toBe(0);
    expect(await e.approveBare(c.fp, 'warned')).toMatchObject({ ok: true });
    expect(mac.chain.has(c.fp)).toBe(true);
    expect(e.snapshot().events[0]!.title).toBe('Root установлен без сверки');
  });
  it('скачанный без отпечатка не ставит никогда, пока тот же сертификат не дали файлом', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await load(e, c);
    expect(proof(e, c)).toBe('strict');
    for (const by of ['mac', 'warned'] as const)
      expect(await e.approveBare(c.fp, by)).toMatchObject({
        ok: false,
        text: 'Для этого сертификата нужен отпечаток',
      });
    expect(mac.chain.size).toBe(0);
    // Прислала ИТ-поддержка.
    await pick(e, c);
    expect(e.snapshot().certs[0]).toMatchObject({ proof: 'soft', via: { how: 'file' } });
    // Новый поиск надёжный источник не портит.
    await load(e, c);
    expect(proof(e, c)).toBe('soft');
  });
  it('лежит на Mac без доверия — нужен отпечаток', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    mac.lying.push(c.der);
    const e = mac.engine();
    const leaf = make({ name: 'Portal', ca: false, by: c });
    expect((await pick(e, leaf)).found).toMatchObject({ is: 'root' });
    expect(proof(e, c)).toBe('strict');
  });
  it('macOS перестала доверять: сам доверие не возвращает, убирает из инструментов и спрашивает снова', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await load(e, c);
    trust(mac, c);
    await e.check();
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: true });
    mac.chain.clear();
    expect(await e.fix()).toMatchObject({ ok: true });
    expect(asked(mac)).toBe(0);
    await e.check();
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: 'strict' });
    expect(mac.read('.yakor/node.pem')).not.toContain(c.pem.split('\n')[1]);
    expect(mac.notes.at(-1)).toMatchObject({ title: 'Mac больше не доверяет Root' });
    expect(e.snapshot().events.filter((x) => x.title === 'Mac больше не доверяет Root')).toHaveLength(1);
  });
  it('macOS перестала доверять: «Вернуть» тоже спрашивает снова', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    await e.approveBare(c.fp, 'mac');
    await e.remove(c.fp);
    const gone = e.snapshot().events[0]!.id;
    mac.chain.clear();
    await e.undo(gone);
    expect(asked(mac)).toBe(0);
    expect(mac.chain.size).toBe(0);
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: 'soft' });
  });
  it('доверие пропало, пока шла установка: своего не даёт', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    let n = 0;
    mac.before = (_, args) => {
      if (args[0] === 'verify-cert' && ++n === 2) mac.chain.clear();
    };
    expect(await e.approveBare(c.fp, 'mac')).toMatchObject({ ok: false, code: 'mismatch' });
    expect(asked(mac)).toBe(0);
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: 'soft' });
  });
  it('обычное согласие чинит связку, как раньше', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    await e.approve(c.fp, c.fp);
    mac.chain.clear();
    await e.check();
    expect(await e.fix()).toMatchObject({ ok: true });
    expect(mac.chain.has(c.fp)).toBe(true);
  });
  it('чужой отпечаток помнит: без верного уже не поставить, и тот же файл не помогает', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    for (const typed of ['AB', c.fp]) e.doubt(c.fp, typed);
    expect(proof(e, c)).toBe('soft');
    e.doubt(c.fp, 'AB'.repeat(32));
    expect(proof(e, c)).toBe('strict');
    await pick(e, c);
    expect(proof(mac.engine(), c)).toBe('strict');
    expect(await e.approveBare(c.fp, 'warned')).toMatchObject({ ok: false });
    expect(await e.approve(c.fp, c.fp)).toMatchObject({ ok: true });
  });
  it('сомнение в репозитории снимает файл, и убранному он тоже помогает', async () => {
    const mac = new Mac();
    const e = mac.engine();
    for (const extra of [{ doubt: 'other' as const }, { goneAt: new Date().toISOString() }]) {
      const c = make({ name: 'Root' });
      await pick(e, c);
      const via = { how: 'repo' as const, name: 'Meridian', repo: 'meridian/ca', host: 'github.com' };
      Object.assign(e.store_.state.certs[c.fp]!, { via, ...extra });
      expect(proof(e, c)).toBe('strict');
      await pick(e, c);
      expect(e.snapshot().certs.find((x) => x.fp === c.fp)).toMatchObject({ proof: 'soft', via: { how: 'file' } });
    }
  });
  it('отмена не забывает, что компания убрала корень', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    e.store_.state.certs[c.fp]!.goneAt = new Date().toISOString();
    await e.approve(c.fp, c.fp);
    await e.undo(e.snapshot().events[0]!.id);
    expect(proof(e, c)).toBe('strict');
  });
  it('корень вместе с сертификатом сайта считает полученным с сайта', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const leaf = make({ name: 'jira', ca: false, san: 'jira.test', by: c });
    const e = mac.engine();
    const f = join(tmp(), 'chain.pem');
    writeFileSync(f, leaf.pem + c.pem);
    await e.addFile(f);
    expect(proof(e, c)).toBe('strict');
    await pick(e, c);
    expect(proof(e, c)).toBe('soft');
  });
  it('macOS отозвала доверие, а человек жмёт «Удалить» и «Вернуть»: без согласия не ставит', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    await e.approveBare(c.fp, 'mac');
    mac.chain.clear();
    const gone = await e.remove(c.fp);
    if (!gone.ok) throw new Error('remove');
    // О том, что человек убирает сам, не уведомляем.
    expect(mac.notes.filter((x) => x.title.includes('больше не доверяет'))).toHaveLength(0);
    await e.undo(gone.event!);
    expect(asked(mac)).toBe(0);
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait' });
  });
  it('старое «Вернуть» не годится для записи, созданной заново, и не обходит сомнение', async () => {
    for (const doubt of [false, true]) {
      const mac = new Mac();
      const c = make({ name: 'Root' });
      const e = mac.engine();
      await pick(e, c);
      await e.approveBare(c.fp, 'warned');
      await e.remove(c.fp);
      const gone = e.snapshot().events[0]!.id;
      await pick(e, c);
      if (doubt) e.doubt(c.fp, 'AB'.repeat(32));
      const had = asked(mac);
      await e.undo(gone);
      expect(asked(mac)).toBe(had);
      expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: doubt ? 'strict' : 'soft' });
    }
  });
  it('обычное «Вернуть» ставит сразу, как раньше', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    await e.approve(c.fp, c.fp);
    await e.remove(c.fp);
    await e.undo(e.snapshot().events[0]!.id);
    expect(mac.chain.has(c.fp)).toBe(true);
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'yes' });
  });
  it('установка по доверию macOS не стирает сомнение и отказ репозитория', async () => {
    for (const mark of [{ doubt: 'other' as const }, { goneAt: new Date().toISOString() }]) {
      const mac = new Mac();
      const c = make({ name: 'Root' });
      const e = mac.engine();
      await pick(e, c);
      Object.assign(e.store_.state.certs[c.fp]!, mark);
      trust(mac, c);
      // Основание пишет движок: слово окна его не меняет.
      expect(await e.approveBare(c.fp, 'warned')).toMatchObject({ ok: true });
      expect(e.store_.state.certs[c.fp]!.by).toBe('mac');
      mac.chain.clear();
      await e.check();
      expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: 'strict' });
    }
  });
  it('список собран заново: чужое доверие остаётся чужим', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    await e.approveBare(c.fp, 'mac');
    const again = mac.engine({ data: tmp() });
    await again.start();
    expect(again.snapshot().certs[0]).toMatchObject({ decision: 'yes' });
    mac.chain.clear();
    await again.fix();
    expect(asked(mac)).toBe(0);
    expect(again.snapshot().certs[0]).toMatchObject({ decision: 'wait', proof: 'strict' });
  });
  it('«Исправить» сразу убирает отозванное из инструментов и говорит обо всех одним уведомлением', async () => {
    const mac = new Mac();
    const e = mac.engine();
    const all = ['Root A', 'Root B'].map((name) => make({ name }));
    for (const c of all) {
      trust(mac, c);
      await pick(e, c);
      await e.approveBare(c.fp, 'mac');
    }
    mac.chain.clear();
    await e.fix();
    for (const c of all) expect(mac.read('.yakor/node.pem')).not.toContain(c.pem.split('\n')[1]);
    expect(mac.notes.filter((x) => x.title.includes('больше не доверяет'))).toHaveLength(1);
    await e.check();
    expect(mac.notes.filter((x) => x.title.includes('больше не доверяет'))).toHaveLength(1);
  });
  it('чужой отпечаток помнит и после «Убрать всё», удаления и поиска: тот же файл не помогает', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    e.doubt(c.fp, 'AB'.repeat(32));
    await e.wipe();
    await pick(e, c);
    expect(proof(e, c)).toBe('strict');
    await e.wipe();
    await load(e, c);
    await pick(e, c);
    expect(proof(e, c)).toBe('strict');
    trust(mac, c);
    await e.check();
    await e.approveBare(c.fp, 'mac');
    await e.remove(c.fp);
    mac.chain.clear();
    await pick(e, c);
    await e.check();
    expect(proof(e, c)).toBe('strict');
  });
  it('старое «Вернуть» не отменяет новый отказ', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    const e = mac.engine();
    await pick(e, c);
    await e.approveBare(c.fp, 'warned');
    await e.remove(c.fp);
    const gone = e.snapshot().events[0]!.id;
    await new Promise((ok) => setTimeout(ok, 5));
    await pick(e, c);
    await e.decline(c.fp);
    const had = asked(mac);
    await e.undo(gone);
    expect(asked(mac)).toBe(had);
    expect(e.snapshot().certs[0]).toMatchObject({ decision: 'wait' });
  });
  it('отозванное убирает и говорит о нём, даже если установка другого сорвалась', async () => {
    const mac = new Mac();
    const [a, b] = [make({ name: 'Root A' }), make({ name: 'Root B' })];
    const e = mac.engine();
    trust(mac, a);
    await pick(e, a);
    await e.approveBare(a.fp, 'mac');
    await pick(e, b);
    mac.chain.clear();
    mac.deny = true;
    expect(await e.approve(b.fp, b.fp)).toMatchObject({ ok: false });
    expect(mac.read('.yakor/node.pem')).not.toContain(a.pem.split('\n')[1]);
    expect(mac.notes.filter((x) => x.title === 'Mac больше не доверяет Root A')).toHaveLength(1);
  });
  it('истёкший не ставит и по доверию macOS', async () => {
    const mac = new Mac();
    const c = make({ name: 'Root' });
    trust(mac, c);
    const e = mac.engine();
    await pick(e, c);
    const old = make({ name: 'Root', days: ['200101000000Z', '210101000000Z'] });
    const rec = e.store_.state.certs[c.fp]!;
    e.store_.state.certs[old.fp] = { ...rec, der: old.der.toString('base64') };
    expect(await e.approveBare(old.fp, 'warned')).toMatchObject({ ok: false, code: 'refused' });
  });
});
