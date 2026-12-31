import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pem, split } from '../../core/cert.ts';
import { say } from '../../i18n/say.ts';
import { Failure, type Run } from '../types.ts';
import { SECURITY } from './keychain.ts';

const SYSTEM = '/System/Library/Keychains/SystemRootCertificates.keychain';
/** Меньше корней macOS не поставляет: иначе файл прочитан не целиком и заменять им список опасно. */
export const FEWEST = 80;

/** Отпечатки SHA-1, которым человек или администратор запретил доверять. */
export function denied(plist: string): Set<string> {
  const out = new Set<string>();
  for (const m of plist.matchAll(
    /<key>([0-9A-F]{40})<\/key>\s*<dict>([\s\S]*?)(?=<key>[0-9A-F]{40}<\/key>|<key>trustVersion<\/key>|$)/g,
  ))
    if (/<key>kSecTrustSettingsResult<\/key>\s*<integer>3<\/integer>/.test(m[2]!)) out.add(m[1]!);
  return out;
}

/** Корни macOS, кроме запрещённых. */
export async function systemRoots(run: Run): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'yakor-'));
  try {
    const no = new Set<string>();
    for (const [name, flag] of [
      ['user', []],
      ['admin', ['-d']],
    ] as const) {
      const file = join(dir, `${name}.plist`);
      if ((await run(SECURITY, ['trust-settings-export', ...flag, file])).code !== 0) continue;
      const xml = await run('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', file]);
      for (const h of denied(xml.out)) no.add(h);
    }
    const r = await run(SECURITY, ['find-certificate', '-a', '-p', SYSTEM]);
    const now = new Date();
    const all = split(Buffer.from(r.out)).flatMap((x) =>
      x && now < new Date(x.validTo) && !no.has(createHash('sha1').update(x.raw).digest('hex').toUpperCase())
        ? [pem(x.raw)]
        : [],
    );
    if (all.length < FEWEST) throw new Failure(say('err.roots'));
    return all;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
