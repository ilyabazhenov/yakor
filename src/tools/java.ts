import { chmodSync, copyFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fpsIn, pem, rootsIn, sure, type Root } from '../core/cert.ts';
import { canReplace, hashOf, list, modeOf, real, text } from '../platform/files.ts';
import type { Places } from '../platform/places.ts';
import {
  Changed,
  type Cert,
  type Change,
  type Installation,
  type Look,
  type Run,
  type Target,
} from '../platform/types.ts';

/** Пароль списка сертификатов Java: он одинаковый у всех и ничего не защищает. */
const PASS = 'changeit';
const alias = (fp: string) => `yakor-${fp.toLowerCase()}`;
interface Inside {
  fps: Set<string>;
  /** Записи с нашим псевдонимом. */
  ours: Root[];
}
const MAKERS: [RegExp, string][] = [
  [/homebrew/i, 'Homebrew'],
  [/oracle/i, 'Oracle'],
  [/adoptium|temurin/i, 'Temurin'],
  [/amazon/i, 'Amazon'],
  [/microsoft/i, 'Microsoft'],
  [/azul/i, 'Azul'],
  [/bellsoft/i, 'BellSoft'],
  [/jetbrains/i, 'JetBrains'],
  [/graalvm/i, 'GraalVM'],
  [/sap/i, 'SAP'],
];

export class JavaTool implements Target {
  private readonly at: Places;
  private readonly run: Run;
  /** Список читает медленный `keytool`, поэтому помним его по содержимому файла. */
  private readonly known = new Map<string, Inside>();

  constructor(at: Places, run: Run) {
    this.at = at;
    this.run = run;
  }

  detect(): Promise<Installation[]> {
    const out = new Map<string, Installation>();
    const add = (id: string, home: string, app?: string) => {
      const r = real(home);
      const release = r && text(join(r, 'release'));
      if (!r || !release || out.has(r)) return;
      const file = ['lib/security/cacerts', 'jre/lib/security/cacerts'].map((p) => join(home, p)).find((p) => real(p));
      if (!file) return;
      const get = (k: string) => new RegExp(`^${k}="?([^"\\n]+)`, 'm').exec(release)?.[1] ?? '';
      const major = /^(?:1\.)?(\d+)/.exec(get('JAVA_VERSION'))?.[1] ?? '';
      const maker = MAKERS.find(([re]) => re.test(get('IMPLEMENTOR')))?.[1] ?? get('IMPLEMENTOR').slice(0, 24);
      out.set(r, {
        id: `java:${id}`,
        kind: 'java',
        name: app ? `Java в ${app}` : `Java ${major}`.trim(),
        detail: app ? '' : maker,
        who: 'Maven, Gradle',
        path: file,
        where: id,
      });
    };
    // Homebrew первым: системная папка часто ведёт на него же. Имя без версии раньше имени с версией.
    for (const b of this.at.brew)
      for (const n of list(join(b, 'opt')))
        if (/^openjdk(@\d+)?$/.test(n)) add(join(b, 'opt', n), join(b, 'opt', n, 'libexec/openjdk.jdk/Contents/Home'));
    const mac = (dir: string) => list(dir).forEach((n) => add(join(dir, n), join(dir, n, 'Contents/Home')));
    mac(join(this.at.home, 'Library/Java/JavaVirtualMachines'));
    mac(this.at.javaSystem);
    for (const d of [
      '.sdkman/candidates/java',
      '.asdf/installs/java',
      '.jenv/versions',
      '.local/share/mise/installs/java',
    ])
      for (const n of list(join(this.at.home, d)))
        if (n !== 'current')
          for (const tail of ['', 'Contents/Home']) add(join(this.at.home, d, n), join(this.at.home, d, n, tail));
    for (const n of list(this.at.apps))
      if (n.endsWith('.app'))
        add(join(this.at.apps, n), join(this.at.apps, n, 'Contents/jbr/Contents/Home'), basename(n, '.app'));
    const all = [...out.values()];
    // Две Java 17 от разных поставщиков должны отличаться и в заголовке, и в истории.
    const twins = new Set(all.map((i) => i.name).filter((n, k, l) => l.indexOf(n) !== k));
    return Promise.resolve(
      all
        .map((i) =>
          twins.has(i.name) && i.detail
            ? { ...i, name: `${i.name} ${i.detail}`, detail: i.where!.split('/').at(-1)! }
            : i,
        )
        .sort((a, b) => b.name.localeCompare(a.name, 'ru', { numeric: true })),
    );
  }

  async inspect(i: Installation, want: Cert[]): Promise<Look> {
    const inside = await this.inside(i.path);
    if (!inside)
      return {
        has: [],
        trouble: {
          kind: 'own',
          title: 'Не читается',
          text: 'У списка сертификатов этой Java свой пароль, поэтому Yakor его не меняет.',
        },
      };
    const has = want.filter((c) => inside.fps.has(c.fp)).map((c) => c.fp);
    if (i.name.startsWith('Java в '))
      return {
        has,
        trouble: {
          kind: 'sealed',
          title: 'Не меняем',
          text: 'Эта Java лежит внутри подписанной программы. Если изменить её, macOS может перестать запускать программу. Для Maven и Gradle выберите в проекте отдельную Java.',
        },
      };
    if (!canReplace(real(i.path) ?? i.path))
      return {
        has,
        trouble: {
          kind: 'admin',
          title: 'Нужен администратор',
          text: 'Эту Java поставил администратор, поэтому Yakor не может изменить её сам. Выполните эту команду в терминале, она спросит пароль администратора.',
          command: this.command(
            i,
            want.map((c) => c.fp).filter((fp) => !has.includes(fp)),
          ),
        },
      };
    return { has };
  }

  async apply(i: Installation, { add, remove }: Change, step?: (n: number) => void): Promise<void> {
    // Последний рубеж: подпись чужой программы не ломаем, кто бы ни попросил.
    if (i.name.startsWith('Java в ')) throw new Error('Эту Java менять нельзя');
    const file = real(i.path) ?? i.path;
    const before = hashOf(file);
    const old = (await this.inside(file))?.fps;
    if (!old) throw new Error('Не удалось прочитать сертификаты этой Java');
    // Готовим копию рядом, проверяем и только потом заменяем: прежний файл цел до последнего мгновения.
    const tmp = `${file}.yakor.tmp`;
    const one = join(dirname(file), 'yakor-cert.tmp');
    try {
      copyFileSync(file, tmp);
      let n = 0;
      for (const c of add) {
        step?.(++n);
        if (old.has(c.fp)) continue;
        writeFileSync(one, pem(sure(c.der, c.fp)), { mode: 0o600 });
        await this.keytool(i.path, ['-importcert', '-noprompt', '-alias', alias(c.fp), '-file', one, '-keystore', tmp]);
      }
      // Убираем только свои записи: у чужих другой псевдоним.
      for (const c of remove) {
        step?.(++n);
        const r = await this.keytool(i.path, ['-list', '-alias', alias(c.fp), '-keystore', tmp], false);
        if (r.code === 0) await this.keytool(i.path, ['-delete', '-noprompt', '-alias', alias(c.fp), '-keystore', tmp]);
      }
      const now = (await this.inside(tmp, i.path))?.fps;
      const gone = new Set(remove.map((c) => c.fp));
      if (!now || add.some((c) => !now.has(c.fp)) || [...old].some((fp) => !now.has(fp) && !gone.has(fp)))
        throw new Error('Проверка нового файла Java не прошла');
      if (hashOf(file) !== before) throw new Changed();
      const mode = modeOf(file);
      chmodSync(tmp, mode);
      renameSync(tmp, file);
    } finally {
      rmSync(tmp, { force: true });
      rmSync(one, { force: true });
    }
  }

  /** Обрыв посреди работы оставил только временные файлы: сам список не менялся. */
  sweep(i: Installation): void {
    const file = real(i.path) ?? i.path;
    rmSync(`${file}.yakor.tmp`, { force: true });
    rmSync(join(dirname(file), 'yakor-cert.tmp'), { force: true });
  }

  async mine(i: Installation): Promise<Root[] | null> {
    return (await this.inside(i.path))?.ours ?? null;
  }

  /** `null` — у списка свой пароль. Любой другой сбой `keytool` может быть временным, поэтому это ошибка. */
  private async inside(file: string, from = file): Promise<Inside | null> {
    const key = hashOf(file);
    const had = this.known.get(key);
    if (had) return had;
    const r = await this.keytool(from, ['-list', '-rfc', '-keystore', file], false);
    if (r.code !== 0) {
      if (/password/i.test(r.out + r.err)) return null;
      throw new Error('Не удалось прочитать сертификаты этой Java');
    }
    const ours = [...r.out.matchAll(/^Alias name: yakor-([0-9a-f]{64})$([\s\S]*?-----END [A-Z ]+-----)/gm)].flatMap(
      (m) => rootsIn(m[2]!).filter((c) => c.fp === m[1]!.toUpperCase()),
    );
    const got = { fps: new Set(fpsIn(r.out)), ours };
    if (this.known.size > 40) this.known.clear();
    this.known.set(key, got);
    return got;
  }
  /** `keytool` той же Java: чужой мог бы сменить формат файла. */
  private async keytool(cacerts: string, args: string[], must = true) {
    const home = cacerts.replace(/\/(jre\/)?lib\/security\/cacerts$/, '');
    const r = await this.run(
      join(home, 'bin/keytool'),
      ['-J-Duser.language=en', '-J-Xshare:auto', ...args, '-storepass', PASS],
      { timeout: 60_000 },
    );
    if (must && r.code !== 0) throw new Error('Программа keytool не смогла изменить список сертификатов');
    return r;
  }

  /** Команды для человека. Сертификаты перечисляем поимённо, а цепочку `&&` понимают и zsh, и bash, и fish. */
  private sudo(i: Installation, fps: string[], args: (fp: string) => string): string {
    const home = i.path.replace(/\/(jre\/)?lib\/security\/cacerts$/, '');
    const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
    return fps
      .map(
        (fp) =>
          `sudo ${q(join(home, 'bin/keytool'))} ${args(fp)} -noprompt -keystore ${q(i.path)} -storepass ${PASS} -alias ${alias(fp)}`,
      )
      .join(' && ');
  }
  private command(i: Installation, fps: string[]): string | undefined {
    return this.sudo(i, fps, (fp) => `-importcert -file ~/.yakor/certs/${fp.toLowerCase()}.pem`) || undefined;
  }
  removal(i: Installation, fps: string[]): string {
    return this.sudo(i, fps, () => '-delete');
  }
  watch(i: Installation) {
    return [i.path];
  }
  words(i: Installation) {
    const brew = i.path.includes('/opt/openjdk');
    return {
      now: `Сертификаты добавлены в её файл cacerts.${brew ? ' При обновлении Java файл сбрасывается' : ''}`.replace(
        /\.$/,
        '',
      ),
      then: 'Yakor добавит сертификаты в её файл cacerts',
      file: 'cacerts',
    };
  }
}
