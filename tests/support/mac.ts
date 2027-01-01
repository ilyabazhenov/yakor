import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash, X509Certificate } from 'node:crypto';
import { Engine, type Note } from '../../src/engine/engine.ts';
import { Store } from '../../src/engine/store.ts';
import { fpOf, pem } from '../../src/core/cert.ts';
import { findGit } from '../../src/platform/mac/git.ts';
import { Keychain, SECURITY, SYSTEM } from '../../src/platform/mac/keychain.ts';
import { ShellEnv } from '../../src/platform/mac/shell-env.ts';
import { places, type Places } from '../../src/platform/places.ts';
import { run as real } from '../../src/platform/run.ts';
import type { Run } from '../../src/platform/types.ts';
import { GitSource } from '../../src/sources/git.ts';
import { IssuerSource } from '../../src/sources/issuer.ts';
import { BrewTool } from '../../src/tools/homebrew.ts';
import { JavaTool } from '../../src/tools/java.ts';
import { NodeTool } from '../../src/tools/node.ts';
import { PythonTool } from '../../src/tools/python.ts';
import { UvTool } from '../../src/tools/uv.ts';
import { tellIn } from '../../src/i18n/index.ts';
import type { Say } from '../../src/i18n/say.ts';
import { isLang } from '../../src/shared/langs.ts';
import { make, tmp } from './certs.ts';

/** Настоящая Java, чей `keytool` берём в тест. Её саму не трогаем: работаем с копией списка. */
export const JAVA = [
  '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
  '/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home',
  process.env.JAVA_HOME ?? '',
].find((p) => p && existsSync(join(p, 'bin/keytool')));

/** Ответы движка словами: фразы внутри него — ключи, а проверять удобнее то, что прочтёт человек. */
type Plain<T> = T extends Say
  ? string
  : T extends Set<unknown> | ((...a: never) => unknown)
    ? T
    : T extends object
      ? { [K in keyof T]: Plain<T[K]> }
      : T;
type Spoken<T> = {
  [K in keyof T]: T[K] extends (...a: infer A) => infer R
    ? (...a: A) => R extends Promise<infer P> ? Promise<Plain<P>> : Plain<R>
    : T[K];
};
/** Движок, который отвечает по-русски. */
export type Talking = Spoken<Engine & { store_: Store }>;
function inRussian<T>(x: T): Plain<T> {
  const go = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(go);
    if (typeof v !== 'object' || v === null || Object.getPrototypeOf(v) !== Object.prototype) return v;
    if ('k' in v) return tellIn('ru', v as Say);
    return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, go(y)]));
  };
  return go(x) as Plain<T>;
}
const spoken = <T extends object>(e: T): Spoken<T> =>
  new Proxy(e, {
    get: (at, key) => {
      const f: unknown = Reflect.get(at, key);
      if (typeof f !== 'function') return f;
      return (...a: unknown[]) => {
        const r: unknown = f.apply(at, a);
        return r instanceof Promise ? r.then(inRussian) : inRussian(r);
      };
    },
  }) as Spoken<T>;

const answer = (code = 0, out = '', err = '') => Promise.resolve({ code, out, err });

/** Mac во временной папке. Связка ключей и `launchctl` поддельные: настоящие тест не трогает никогда. */
export class Mac {
  readonly home = tmp('yakor-home-');
  readonly at: Places;
  /** Связка ключей: отпечаток → чьё доверие. */
  readonly chain = new Map<string, Buffer>();
  /** Из них те, что лежат в системной связке: их поставил MDM. */
  readonly system = new Set<string>();
  /** Лежат в связке, но доверия у них нет: промежуточные и то, что добавили сами. */
  readonly lying: Buffer[] = [];
  /** Серверы теста стоят на этом же компьютере. */
  issuer = new IssuerSource({ self: true, timeout: 400 });
  readonly dock = new Map<string, string>();
  readonly notes: Plain<Note>[] = [];
  readonly calls: string[][] = [];
  deny = false;
  /** Сколько окон с паролем человек ещё подтвердит. */
  yes = Infinity;
  /** Каким текстом macOS отказывает. */
  refusal = 'SecTrustSettingsSetTrustSettings: The authorization was canceled by the user.';
  /** Оболочка человека. Настоящей fish на машине может не быть, поэтому за неё отвечает тест. */
  shell = '/bin/zsh';
  /** Что человек сам задал в fish: `set -Ux`. */
  fish: Record<string, string> = {};
  /** Оболочка человека не отвечает. */
  mute = false;
  /** Окно с паролем висит, пока его не снимут. */
  hang = false;
  roots = [make({ name: 'Public A' }), make({ name: 'Public B' })];
  /** Вмешаться перед запуском программы. */
  before: ((bin: string, args: string[]) => void) | undefined;

  constructor(readonly_: { java?: boolean; zshrc?: string; zshenv?: string } = {}) {
    const h = (p: string) => join(this.home, p);
    this.at = { ...places(this.home), brew: [h('brew')], javaSystem: h('jvm'), apps: h('apps'), pythonSystem: h('py') };
    const put = (p: string, body: string | Buffer = '') => {
      mkdirSync(join(h(p), '..'), { recursive: true });
      writeFileSync(h(p), body);
    };
    put('brew/Cellar/node/26.0.0/bin/node');
    mkdirSync(h('brew/opt'), { recursive: true });
    symlinkSync(h('brew/Cellar/node/26.0.0'), h('brew/opt/node'));
    put('.nvm/versions/node/v20.19.1/bin/node');
    put('brew/Cellar/python@3.14/3.14.6/bin/python3.14');
    symlinkSync(h('brew/Cellar/python@3.14/3.14.6'), h('brew/opt/python@3.14'));
    put('brew/bin/uv', 'UV_SYSTEM_CERTS');
    put('brew/etc/ca-certificates/cert.pem', this.roots.map((r) => r.pem).join('\n'));
    if (readonly_.zshrc !== undefined) put('.zshrc', readonly_.zshrc);
    if (readonly_.zshenv !== undefined) put('.zshenv', readonly_.zshenv);
    if (readonly_.java && JAVA) this.java('21.0.9');
  }

  /** Программа со своей Java внутри: менять её нельзя, хотя права позволяют. */
  sealed(app: string): string {
    const home = join(this.home, `apps/${app}.app/Contents/jbr/Contents/Home`);
    mkdirSync(join(home, 'lib/security'), { recursive: true });
    mkdirSync(join(home, 'bin'));
    writeFileSync(join(home, 'release'), 'IMPLEMENTOR="JetBrains s.r.o."\nJAVA_VERSION="21.0.9"\n');
    copyFileSync(realpathSync(join(JAVA!, 'lib/security/cacerts')), join(home, 'lib/security/cacerts'));
    chmodSync(join(home, 'lib/security/cacerts'), 0o644);
    symlinkSync(join(JAVA!, 'bin/keytool'), join(home, 'bin/keytool'));
    return join(home, 'lib/security/cacerts');
  }

  /** `brew upgrade`: новая папка в Cellar, прежний путь в `opt`, чистый список сертификатов. */
  java(version: string): string {
    const home = join(this.home, `brew/Cellar/openjdk@21/${version}/libexec/openjdk.jdk/Contents/Home`);
    mkdirSync(join(home, 'lib/security'), { recursive: true });
    mkdirSync(join(home, 'bin'));
    writeFileSync(join(home, 'release'), `IMPLEMENTOR="Homebrew"\nJAVA_VERSION="${version}"\n`);
    copyFileSync(realpathSync(join(JAVA!, 'lib/security/cacerts')), join(home, 'lib/security/cacerts'));
    chmodSync(join(home, 'lib/security/cacerts'), 0o644);
    symlinkSync(join(JAVA!, 'bin/keytool'), join(home, 'bin/keytool'));
    const opt = join(this.home, 'brew/opt/openjdk@21');
    execFileSync('ln', ['-sfn', join(this.home, `brew/Cellar/openjdk@21/${version}`), opt]);
    return join(home, 'lib/security/cacerts');
  }
  get cacerts(): string {
    return join(this.home, 'brew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/lib/security/cacerts');
  }
  get brewFile(): string {
    return join(this.home, 'brew/etc/ca-certificates/cert.pem');
  }
  read(p: string): string {
    return existsSync(join(this.home, p)) ? readFileSync(join(this.home, p), 'utf8') : '';
  }

  readonly run: Run = async (bin, args, o = {}) => {
    this.calls.push([bin, ...args]);
    this.before?.(bin, args);
    if (bin === SECURITY) return this.security(args, o.signal);
    if (bin === '/bin/launchctl') {
      const [cmd, name = '', value = ''] = args;
      if (cmd === 'getenv') return answer(0, this.dock.get(name) ?? '');
      if (cmd === 'setenv') this.dock.set(name, value);
      else this.dock.delete(name);
      return answer();
    }
    if (this.mute && bin === '/bin/zsh') return answer(124, '', 'timeout');
    if (bin.endsWith('/fish')) {
      const row = (n: string) => `${n}=${this.fish[n] ?? ''}`;
      const names = [...args.at(-1)!.matchAll(/%s=%s\\n' (\w+)/g)].map((m) => m[1]!);
      return answer(0, `\nYAKOR-BEGIN\n${names.map(row).join('\n')}\nYAKOR-END\n`);
    }
    if (bin.endsWith('/brew/bin/uv')) return answer(0, 'uv 0.11.6');
    // Программы, которых в тесте быть не должно: настоящие только оболочка, git и keytool.
    if (!/(^\/bin\/(zsh|bash)|\/git|\/keytool|xcode-select|\/node|\/java)$/.test(bin))
      throw new Error(`Неожиданный запуск ${bin}`);
    return real(bin, args, o);
  };

  private async security(args: string[], signal?: AbortSignal) {
    const file = () => new X509Certificate(readFileSync(args.at(-1)!));
    const human = async () => {
      if (this.hang)
        await new Promise<void>((ok) => (signal?.aborted ? ok() : signal?.addEventListener('abort', () => ok())));
      return this.deny || signal?.aborted || this.yes-- <= 0 ? this.refusal : '';
    };
    switch (args[0]) {
      case 'login-keychain':
        return answer(0, `    "${this.home}/login.keychain-db"\n`);
      case 'verify-cert': {
        const x = new X509Certificate(readFileSync(args[args.indexOf('-c') + 1]!));
        // Истёкшему настоящая macOS не верит, даже когда он лежит в связке.
        return answer(this.chain.has(fpOf(x.raw)) && Date.parse(x.validTo) > Date.now() ? 0 : 1);
      }
      case 'add-trusted-cert': {
        if (args.join(' ').indexOf('-p ssl') === -1) throw new Error('Доверие шире, чем для сайтов');
        const no = await human();
        if (no) return answer(1, '', no);
        this.chain.set(fpOf(file().raw), Buffer.from(file().raw));
        return answer();
      }
      case 'remove-trusted-cert': {
        const no = await human();
        if (no) return answer(1, '', no);
        // Тот же корень поставил MDM: личная запись ушла, доверие осталось.
        if (!this.system.has(fpOf(file().raw))) this.chain.delete(fpOf(file().raw));
        return answer();
      }
      case 'find-certificate':
        if (args.includes('-p'))
          return answer(
            0,
            (args.includes(SYSTEM) ? this.roots.map((r) => r.der) : [...this.chain.values(), ...this.lying])
              .map(pem)
              .join(''),
          );
        return answer(
          0,
          [...this.chain.entries()]
            .filter(([fp]) => !this.system.has(fp))
            .map(([, der]) => `SHA-1 hash: ${createHash('sha1').update(der).digest('hex').toUpperCase()}`)
            .join('\n'),
        );
      default:
        return answer();
    }
  }

  private n = 0;
  engine(o: { git?: string; data?: string; open?: boolean } = {}): Talking {
    return spoken(this.raw(o));
  }
  /** Сам движок: его ответы — ключи фраз. */
  raw(o: { git?: string; data?: string; open?: boolean; lang?: string } = {}): Engine & { store_: Store } {
    const data = o.data ?? join(this.home, 'data');
    const store = new Store(data);
    const env = new ShellEnv(this.run, this.at, this.shell);
    const keychain = new Keychain(this.run, 'macOS');
    const seen: { engine?: Engine } = {};
    const engine = new Engine({
      store,
      keychain,
      env,
      git: new GitSource({
        run: this.run,
        dir: join(data, `git${this.n++}`),
        find: () => findGit(this.run),
        ...(o.git && { protocols: o.git }),
      }),
      issuer: this.issuer,
      run: this.run,
      places: this.at,
      system: 'macOS',
      lang: isLang(o.lang) ? o.lang : 'ru',
      open: o.open ?? false,
      notify: (x) => this.notes.push(inRussian(x)),
      tools: [
        new NodeTool(this.at, env),
        new JavaTool(this.at, this.run),
        new PythonTool(this.at, env, () => Promise.resolve(this.roots.map((r) => r.pem))),
        new UvTool(this.at, env, this.run, () => seen.engine?.inKeychain() ?? null),
        new BrewTool(this.at),
      ],
    });
    seen.engine = engine;
    return Object.assign(engine, { store_: store });
  }
}
