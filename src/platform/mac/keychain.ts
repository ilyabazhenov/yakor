import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sure } from '../../core/cert.ts';
import { Cancelled, type Cert, type Installation, type Look, type Run, type Target } from '../types.ts';

export const SECURITY = '/usr/bin/security';
export const KEYCHAIN = 'keychain';
/** В одну проверку много процессов не запускаем. */
const AT_ONCE = 6;

const sha1 = (der: Buffer) => createHash('sha1').update(der).digest('hex').toUpperCase();
const cancelled = (err: string) => /cancel|-128|user interaction|-60006|-60007/i.test(err);

/** Личная связка ключей. Доверяем корню только для сайтов: ни подписи программ, ни почта ему не поверят. */
export class Keychain implements Target {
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
        name: 'Связка ключей',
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
          }),
        );
    });
    return { has };
  }

  async apply(_: Installation, add: Cert[], remove: Cert[], step?: (n: number) => void): Promise<void> {
    // Отменить могут с первой же секунды, ещё до окна с паролем.
    this.stop = new AbortController();
    const human = { timeout: 0, signal: this.stop.signal };
    const chain = (await this.run(SECURITY, ['login-keychain'])).out.trim().replace(/^"|"$/g, '');
    if (!chain) throw new Error('Не нашлась личная связка ключей');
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
            // Сертификат мог лечь в связку до окна с паролем. Доверия нет, но и след не нужен.
            if (!had) await this.run(SECURITY, ['delete-certificate', '-Z', sha1(c.der), chain]);
            throw this.stop?.signal.aborted || cancelled(r.err)
              ? new Cancelled()
              : new Error('macOS не добавила сертификат в связку ключей');
          }
          const r = await this.run(SECURITY, ['remove-trusted-cert', file], human);
          if (r.code !== 0 && (this.stop?.signal.aborted || cancelled(r.err))) throw new Cancelled();
          await this.run(SECURITY, ['delete-certificate', '-Z', sha1(c.der), chain], human);
          if (await this.stored(c, chain)) throw new Error('macOS не убрала сертификат из связки ключей');
        }
      });
    } finally {
      this.stop = null;
    }
  }

  /** Человек передумал или приложение закрывают: снимаем окно с паролем. */
  cancel(): void {
    this.stop?.abort();
  }

  words() {
    // Docker Desktop читает связку только при запуске. Сами его не перезапускаем: там могут работать контейнеры.
    const docker = this.docker ? '. Docker Desktop увидит их после своего перезапуска' : '';
    const now = `Сертификаты лежат в вашей личной связке ключей. Права администратора не нужны${docker}`;
    return { now, then: 'Yakor добавит сертификаты в вашу личную связку ключей. Права администратора не нужны' };
  }

  private async stored(c: Cert, chain: string): Promise<boolean> {
    const r = await this.run(SECURITY, ['find-certificate', '-a', '-Z', chain]);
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
