import { X509Certificate } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, it } from 'vitest';
import { fpsIn } from '../src/core/cert.ts';
import { SECURITY, SYSTEM } from '../src/platform/mac/keychain.ts';
import { denied, FEWEST, systemRoots } from '../src/platform/mac/roots.ts';
import { run as real } from '../src/platform/run.ts';
import type { Run } from '../src/platform/types.ts';
import { from, make, type Made } from './support/certs.ts';

const sha1 = (c: Made) => new X509Certificate(c.pem).fingerprint.replaceAll(':', '');
const [good, mine, admin, trusted] = ['Good', 'Mine', 'Admin', 'Trusted'].map((name) => make({ name })) as [Made, Made, Made, Made]; // prettier-ignore
const old = make({ name: 'Old', days: [from(-900), from(-1)] });

/** Настройки доверия в том виде, в каком их пишет `security trust-settings-export`. `3` — «никогда не доверять». */
const plist = (rows: [Made, number | null][]) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>trustList</key><dict>${rows
  .map(
    ([c, result]) =>
      `<key>${sha1(c)}</key><dict><key>issuerName</key><data>MAA=</data><key>trustSettings</key><array>${
        result === null
          ? ''
          : `<dict><key>kSecTrustSettingsPolicyName</key><string>sslServer</string><key>kSecTrustSettingsResult</key><integer>${result}</integer></dict>`
      }</array></dict>`,
  )
  .join('')}</dict><key>trustVersion</key><integer>1</integer></dict></plist>`;

/** `security` поддельный, а `plutil` настоящий: он только переписывает наш файл. */
function mac(system: Made[], user?: string, root?: string) {
  const files: string[] = [];
  const run: Run = (bin, args, o) => {
    if (bin === '/usr/bin/plutil') return real(bin, args, o);
    if (bin !== SECURITY) throw new Error(`Неожиданный запуск ${bin}`);
    if (args[0] === 'trust-settings-export') {
      const body = args[1] === '-d' ? root : user;
      files.push(args.at(-1)!);
      // Человек ничего не менял: у macOS это ошибка, а не пустой файл.
      if (body === undefined) return Promise.resolve({ code: 1, out: '', err: 'No Trust Settings were found.' });
      writeFileSync(args.at(-1)!, body);
      return Promise.resolve({ code: 0, out: '', err: '' });
    }
    expect(args).toEqual(['find-certificate', '-a', '-p', SYSTEM]);
    return Promise.resolve({ code: 0, out: system.map((c) => c.pem).join(''), err: '' });
  };
  return { run, files };
}
const many = (n = FEWEST) => Array.from({ length: n }, () => good);
const roots = async (m: { run: Run }) => [...new Set(fpsIn((await systemRoots(m.run)).join('')))].sort();

it('отдаёт корни macOS без запрещённых человеком и администратором и без истёкших', async () => {
  const m = mac(
    [...many(), mine, admin, trusted, old],
    plist([
      [trusted, 1],
      [mine, 3],
      [good, null],
    ]),
    plist([[admin, 3]]),
  );
  expect(await roots(m)).toEqual([good.fp, trusted.fp].sort());
  expect(m.files).toHaveLength(2);
  expect(m.files.filter((f) => existsSync(dirname(f)))).toEqual([]);
});
it('своих настроек нет: отдаёт всё', async () => {
  expect(await roots(mac([...many(), mine]))).toEqual([good.fp, mine.fp].sort());
});
it('корней подозрительно мало: лучше сбой, чем урезанный список', async () => {
  await expect(systemRoots(mac(many(FEWEST - 1)).run)).rejects.toThrow('err.roots');
  await expect(systemRoots(mac([]).run)).rejects.toThrow('err.roots');
  // Считаем годные: запрещённые и истёкшие не в счёт.
  await expect(systemRoots(mac([...many(FEWEST - 1), mine, old], plist([[mine, 3]])).run)).rejects.toThrow('err.roots');
});
it('запрет относит к своему сертификату, а не к соседнему', () => {
  const rows = (a: number, b: number) => [...denied(plist([[mine, a], [admin, b]]))]; // prettier-ignore
  expect(rows(3, 1)).toEqual([sha1(mine)]);
  expect(rows(1, 3)).toEqual([sha1(admin)]);
  expect(rows(3, 3)).toEqual([sha1(mine), sha1(admin)]);
  expect(rows(1, 2)).toEqual([]);
});
