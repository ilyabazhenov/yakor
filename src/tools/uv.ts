import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { say } from '../i18n/say.ts';
import { real } from '../platform/files.ts';
import type { Root } from '../core/cert.ts';
import type { ShellEnv } from '../platform/mac/shell-env.ts';
import type { Places } from '../platform/places.ts';
import type { Cert, Installation, Look, Run, Target } from '../platform/types.ts';

/** Переключатель: uv сам читает связку ключей, если его попросить. */
export class UvTool implements Target {
  readonly whole = true;
  private readonly at: Places;
  private readonly env: ShellEnv;
  private readonly run: Run;
  private readonly inKeychain: () => Set<string> | null;
  private readonly names = new Map<string, { version: string; variable: string }>();

  constructor(at: Places, env: ShellEnv, run: Run, inKeychain: () => Set<string> | null) {
    this.at = at;
    this.env = env;
    this.run = run;
    this.inKeychain = inKeychain;
  }

  async detect(): Promise<Installation[]> {
    const bin = [
      ...this.at.brew.map((b) => join(b, 'bin/uv')),
      join(this.at.home, '.local/bin/uv'),
      join(this.at.home, '.cargo/bin/uv'),
    ]
      .map((p) => [p, real(p)] as const)
      .find(([, r]) => r);
    if (!bin) return [];
    const r = bin[1]!;
    if (!this.names.has(r)) {
      const v = /uv (\d+\.\d+\.\d+)/.exec((await this.run(r, ['--version'], { timeout: 10_000 })).out)?.[1] ?? '';
      // Имя переменной менялось. Какое понимает эта версия, видно в самой программе.
      this.names.set(r, {
        version: v,
        variable: readFileSync(r).includes('UV_SYSTEM_CERTS') ? 'UV_SYSTEM_CERTS' : 'UV_NATIVE_TLS',
      });
    }
    return [
      {
        id: 'uv',
        kind: 'uv',
        name: 'uv',
        detail: this.names.get(r)!.version,
        who: 'uv sync, uv pip',
        path: this.names.get(r)!.variable,
      },
    ];
  }

  async inspect(i: Installation, want: Cert[]): Promise<Look> {
    const trouble = await this.env.trouble(i.path, 'true', want.length ? 'trouble.ownUv' : undefined);
    const on = /^(1|true|yes|on|y|t)$/i.test(await this.env.value(i.path));
    const known = this.inKeychain();
    if (on && !known)
      return {
        has: [],
        trouble: { kind: 'unsure', title: say('trouble.unsure'), text: say('trouble.uvText') },
      };
    return { has: on ? want.filter((c) => known!.has(c.fp)).map((c) => c.fp) : [], trouble: on ? undefined : trouble };
  }
  /** Сертификаты лежат в связке ключей, менять нечего: переменную включает `needs`. */
  apply(): Promise<void> {
    return Promise.resolve();
  }
  mine(i: Installation, known: Root[]): Promise<Root[]> {
    return Promise.resolve(this.env.uses(i.path) ? known : []);
  }
  needs(i: Installation) {
    return [{ name: i.path, value: 'true' }];
  }
  words() {
    return {
      now: say('tool.uvNow'),
      then: say('tool.uvThen'),
      file: say(this.env.kind === 'bash' ? 'tool.uvFileBash' : 'tool.uvFile'),
    };
  }
}
