import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fpOf } from '../src/core/cert.ts';
import { Keychain } from '../src/platform/mac/keychain.ts';
import { Cancelled, type Installation, type Ran } from '../src/platform/types.ts';
import { make } from './support/certs.ts';

const c = make({ name: 'Root' });
const sha1 = new X509Certificate(c.pem).fingerprint.replaceAll(':', '');
const here = {} as Installation;
const CANCEL = 'The authorization was canceled by the user.';

/** Связка из одного сертификата. `say` подменяет ответ одной команды, а `after` меняет связку, пока та «работает». */
function fake(
  at: { stored?: boolean; trusted?: boolean } = {},
  say: Partial<Record<string, Partial<Ran>>> = {},
  after: (cmd: string) => void = () => {},
) {
  const has = { stored: false, trusted: false, ...at };
  const calls: string[][] = [];
  const files: string[] = [];
  const keys = new Keychain((_, args) => {
    const cmd = args[0]!;
    calls.push(args);
    for (const a of args) if (a.endsWith('.cer')) files.push(a);
    if (args.some((a) => a.endsWith('.cer') && fpOf(readFileSync(a)) !== c.fp)) throw new Error('Не тот сертификат');
    const own = say[cmd];
    if (!own && cmd === 'add-trusted-cert') has.stored = has.trusted = true;
    if (!own && cmd === 'remove-trusted-cert') has.trusted = false;
    if (!own && cmd === 'delete-certificate') has.stored = false;
    after(cmd);
    const out =
      cmd === 'login-keychain' ? '    "/дом/login.keychain-db"\n' : cmd === 'find-certificate' && has.stored ? `SHA-1 hash: ${sha1}\n` : ''; // prettier-ignore
    return Promise.resolve({ code: cmd === 'verify-cert' && !has.trusted ? 1 : 0, out, err: '', ...own });
  }, 'macOS');
  return {
    has,
    files,
    keys,
    ran: (cmd: string) => calls.filter((a) => a[0] === cmd),
    add: () => keys.apply(here, { add: [c], remove: [], keep: [c] }),
    remove: () => keys.apply(here, { add: [], remove: [c], keep: [] }),
  };
}

it('отказ в окне с паролем убирает сертификат, который успел лечь в связку', async () => {
  const m = fake({}, { 'add-trusted-cert': { code: 1, err: CANCEL } }, (cmd) => {
    if (cmd === 'add-trusted-cert') m.has.stored = true;
  });
  await expect(m.add()).rejects.toThrow(Cancelled);
  expect(m.ran('delete-certificate')).toEqual([['delete-certificate', '-Z', sha1, '/дом/login.keychain-db']]);
  expect(m.has.stored).toBe(false);
});
it('отказ не трогает сертификат, который лежал в связке до Yakor', async () => {
  const m = fake({ stored: true }, { 'add-trusted-cert': { code: 1, err: CANCEL } });
  await expect(m.add()).rejects.toThrow(Cancelled);
  expect(m.ran('delete-certificate')).toEqual([]);
});
it('отменили, а пароль успели ввести: сертификат с доверием остаётся на виду', async () => {
  const m = fake({}, { 'add-trusted-cert': { code: 124, err: 'aborted' } }, (cmd) => {
    if (cmd !== 'add-trusted-cert') return;
    m.has.stored = m.has.trusted = true;
    m.keys.cancel();
  });
  await expect(m.add()).rejects.toThrow(Cancelled);
  expect(m.ran('delete-certificate')).toEqual([]);
});
it('не узнали, есть ли доверие: сертификат не удаляем', async () => {
  const m = fake({}, { 'add-trusted-cert': { code: 1, err: CANCEL }, 'verify-cert': { code: 124 } });
  await expect(m.add()).rejects.toThrow(Cancelled);
  expect(m.ran('delete-certificate')).toEqual([]);
});
it('удаление проверяет: сертификат остался в связке — это сбой, а не успех', async () => {
  const good = fake({ stored: true, trusted: true });
  await good.remove();
  expect(good.has).toEqual({ stored: false, trusted: false });
  const bad = fake({ stored: true, trusted: true }, { 'delete-certificate': { code: 1, err: 'locked' } });
  await expect(bad.remove()).rejects.toThrow('err.keychainRemove');
});
it('доверия уже не было: сертификат всё равно убирает', async () => {
  const err = 'SecTrustSettingsRemoveTrustSettings: The specified item could not be found in the keychain.';
  const m = fake({ stored: true }, { 'remove-trusted-cert': { code: 1, err } });
  await m.remove();
  expect(m.has.stored).toBe(false);
});
it('macOS не ответила вовремя: это сбой, а не «доверия нет»', async () => {
  const slow = { code: 124, err: 'timeout' };
  await expect(fake({ trusted: true }, { 'verify-cert': slow }).keys.inspect(here, [c])).rejects.toThrow('err.macos');
  await expect(fake({ stored: true }, { 'find-certificate': slow }).add()).rejects.toThrow('err.macos');
  // Ответила «нет» — доверия и правда нет.
  expect(await fake().keys.inspect(here, [c])).toEqual({ has: [] });
  expect(await fake({ trusted: true }).keys.inspect(here, [c])).toEqual({ has: [c.fp] });
});
it('временных файлов после сбоя не оставляет', async () => {
  const m = fake({}, { 'add-trusted-cert': { code: 1, err: 'x' } });
  await expect(m.add()).rejects.toThrow('err.keychainAdd');
  expect(m.files.length).toBeGreaterThan(0);
  expect(m.files.filter((f) => existsSync(f))).toEqual([]);
});
