import { createHash, type X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { split, sure, type Root } from '../../core/cert.ts';
import { say } from '../../i18n/say.ts';
import {
  Cancelled,
  Failure,
  KEYCHAIN,
  type Cert,
  type Change,
  type Installation,
  type Keys,
  type Look,
  type Run,
} from '../types.ts';

export const SECURITY = '/usr/bin/security';
/** Корни, которые поставляет сама macOS. */
export const SYSTEM = '/System/Library/Keychains/SystemRootCertificates.keychain';
/** В одну проверку много процессов не запускаем. */
const AT_ONCE = 6;

const sha1 = (der: Buffer) => createHash('sha1').update(der).digest('hex').toUpperCase();
const cancelled = (err: string) => /cancel|denied|-128|user interaction|-6000[567]/i.test(err);

/** Личная связка ключей. Доверяем корню только для сайтов: ни подписи программ, ни почта ему не поверят. */
export class Keychain implements Keys {
  private readonly run: Run;
  private readonly system: string;
  private readonly docker: boolean;
  private stop: AbortController | null = null;

  constructor(run: Run, system: string, docker = false) {
    this.run = run;
    this.system = system;
    this.docker = docker;
  }

  detect(): Promise<Installation[]> {
    return Promise.resolve([
      {
        id: KEYCHAIN,
        kind: 'keychain',
        name: say('tool.keychain'),
        detail: this.system,
        who: 'Safari, Chrome, Git, curl, pip',
        path: '',
      },
    ]);
  }

  async inspect(_: Installation, want: Cert[]): Promise<Look> {
    const has: string[] = [];
    await this.files(want, async (all) => {
      for (let i = 0; i < all.length; i += AT_ONCE)
        await Promise.all(
          all.slice(i, i + AT_ONCE).map(async ([c, file]) => {
            const r = await this.run(SECURITY, ['verify-cert', '-L', '-l', '-c', file, '-p', 'ssl']);
            if (r.code === 0) has.push(c.fp);
            // Не ответила вовремя: это не «доверия нет».
            else if (r.code >= 124) throw new Failure(say('err.macos'));
          }),
        );
    });
    return { has };
  }

  async apply(_: Installation, { add, remove }: Change, step?: (n: number) => void): Promise<void> {
    // Отменить могут с первой же секунды, ещё до окна с паролем.
    this.stop = new AbortController();
    const human = { timeout: 0, signal: this.stop.signal };
    const chain = await this.login();
    try {
      let n = 0;
      await this.files([...add, ...remove], async (all) => {
        for (const [c, file] of all) {
          if (human.signal.aborted) throw new Cancelled();
          step?.(++n);
          if (add.includes(c)) {
            const had = await this.stored(c, chain);
            const r = await this.run(
              SECURITY,
              ['add-trusted-cert', '-r', 'trustRoot', '-p', 'ssl', '-k', chain, file],
              human,
            );
            if (r.code === 0) continue;
            // Сертификат мог лечь в связку до окна с паролем. Доверия нет, но и след не нужен. А если пароль успели
            // ввести, доверие уже есть: сертификат оставляем, чтобы его было видно и можно было убрать.
            const late = await this.inspect(_, [c]).then(
              (l) => l.has.length > 0,
              () => true,
            );
            if (!had && !late) await this.run(SECURITY, ['delete-certificate', '-Z', sha1(c.der), chain]);
            throw this.stop?.signal.aborted || cancelled(r.err) ? new Cancelled() : new Failure(say('err.keychainAdd'));
          }
          const r = await this.run(SECURITY, ['remove-trusted-cert', file], human);
          // Без доверия и убирать нечего. Любой другой отказ значит, что доверие осталось.
          if (r.code !== 0 && !/could not be found|-25300/i.test(r.err))
            throw this.stop?.signal.aborted || cancelled(r.err)
              ? new Cancelled()
              : new Failure(say('err.keychainTrust'));
          await this.run(SECURITY, ['delete-certificate', '-Z', sha1(c.der), chain], human);
          if (await this.stored(c, chain)) throw new Failure(say('err.keychainRemove'));
        }
      });
    } finally {
      this.stop = null;
    }
  }

  /**
   * Пометки в связке нет. Своим считаем то, что лежит в личной связке и чему верят: от MDM сертификаты в системной.
   * Истёкшему macOS не верит, даже когда он на месте, поэтому для него хватает того, что он лежит.
   */
  async mine(i: Installation, known: Root[]): Promise<Root[]> {
    if (!known.length) return [];
    const { has } = await this.inspect(i, known);
    const chain = await this.login();
    const out: Root[] = [];
    for (const c of known)
      if ((has.includes(c.fp) || Date.parse(c.to) < Date.now()) && (await this.stored(c, chain))) out.push(c);
    return out;
  }

  async all(): Promise<{ x: X509Certificate; system: boolean }[]> {
    const read = async (system: boolean) => {
      const r = await this.run(SECURITY, ['find-certificate', '-a', '-p', ...(system ? [SYSTEM] : [])]);
      if (r.code >= 124) throw new Failure(say('err.macos'));
      return split(Buffer.from(r.out)).flatMap((x) => (x ? [{ x, system }] : []));
    };
    return (await Promise.all([read(true), read(false)])).flat();
  }

  /** Человек передумал или приложение закрывают: снимаем окно с паролем. */
  cancel(): void {
    this.stop?.abort();
  }

  words() {
    // Docker Desktop читает связку только при запуске. Сами его не перезапускаем: там могут работать контейнеры.
    return { now: say(this.docker ? 'tool.keychainNowDocker' : 'tool.keychainNow'), then: say('tool.keychainThen') };
  }

  private async login(): Promise<string> {
    const chain = (await this.run(SECURITY, ['login-keychain'])).out.trim().replace(/^"|"$/g, '');
    if (!chain) throw new Failure(say('err.noKeychain'));
    return chain;
  }
  private async stored(c: Cert, chain: string): Promise<boolean> {
    const r = await this.run(SECURITY, ['find-certificate', '-a', '-Z', chain]);
    if (r.code >= 124) throw new Failure(say('err.macos'));
    return r.out.includes(sha1(c.der));
  }
  private async files(certs: Cert[], work: (all: [Cert, string][]) => Promise<void>): Promise<void> {
    if (!certs.length) return;
    const dir = mkdtempSync(join(tmpdir(), 'yakor-'));
    try {
      await work(
        certs.map((c) => {
          const file = join(dir, `${c.fp}.cer`);
          writeFileSync(file, sure(c.der, c.fp), { mode: 0o600 });
          return [c, file];
        }),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
