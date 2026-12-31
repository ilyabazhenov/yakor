import { existsSync, lstatSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { canReplace, modeOf, real, tilde, writeAtomic } from '../files.ts';
import type { Places } from '../places.ts';
import type { Env, EnvNeed, Run, Trouble } from '../types.ts';

const LAUNCHCTL = '/bin/launchctl';
const MARK = '# Yakor';
/** Проверяем, что файл на месте: если Yakor удалят, терминал не сломается. */
const LINE = `if [ -f "$HOME/.yakor/env.sh" ]; then . "$HOME/.yakor/env.sh"; fi ${MARK}`;
export const NAMES = ['NODE_EXTRA_CA_CERTS', 'REQUESTS_CA_BUNDLE', 'UV_SYSTEM_CERTS', 'UV_NATIVE_TLS'] as const;
const PROXY = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy'] as const;

const isLink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

/** Единственный хозяин переменных. Инструменты лишь говорят, что им нужно, файл каждый раз собирается целиком. */
export class ShellEnv implements Env {
  private readonly run: Run;
  private readonly at: Places;
  private readonly shell: string;
  private readonly file: string;
  private seen: Map<string, string> | null = null;
  /** Оболочка не ответила: её настроек мы не видим. */
  private blind = false;

  constructor(run: Run, at: Places, shell = userInfo().shell ?? '/bin/zsh') {
    this.run = run;
    this.at = at;
    this.shell = shell;
    this.file = join(at.yakor, 'env.sh');
  }

  get kind(): 'zsh' | 'bash' | 'fish' | 'other' {
    const n = basename(this.shell);
    return n === 'zsh' || n === 'bash' || n === 'fish' ? n : 'other';
  }

  /** Забыть прочитанное: файлы оболочки могли измениться. */
  forget(): void {
    this.seen = null;
    this.blind = false;
  }

  /** Что видит программа, запущенная из терминала: `~/.zshrc` читается последним и может перебить нас. */
  async value(name: string): Promise<string> {
    this.seen ??= await this.read();
    return this.seen.get(name) ?? '';
  }
  async proxy(): Promise<Record<string, string>> {
    await this.value('');
    return Object.fromEntries(PROXY.flatMap((k) => (this.seen?.get(k) ? [[k, this.seen.get(k)!]] : [])));
  }

  private async read(): Promise<Map<string, string>> {
    if (this.kind === 'other') return new Map();
    const names = [...NAMES, ...PROXY];
    // Берём только нужные имена: в окружении человека лежат и чужие токены.
    const script = `printf '\\nYAKOR-BEGIN\\n'; ${names.map((n) => `printf '%s=%s\\n' ${n} "$${n}"`).join('; ')}; printf 'YAKOR-END\\n'`;
    const r = await this.run(this.shell, ['-i', '-l', '-c', script], {
      timeout: 15_000,
      cwd: this.at.home,
      env: { HOME: this.at.home, TERM: 'dumb' },
    });
    const body = /YAKOR-BEGIN\n([\s\S]*?)YAKOR-END/.exec(r.out)?.[1] ?? '';
    this.blind = !body;
    return new Map(
      body
        .split('\n')
        .flatMap((l) =>
          l.includes('=') ? [[l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)] as [string, string]] : [],
        ),
    );
  }

  /** Где человек задал своё значение: для подсказки. */
  whereSet(name: string): string | null {
    for (const f of ['.zshrc', '.zshenv', '.zprofile', '.zlogin', '.bash_profile', '.bashrc', '.profile']) {
      try {
        const lines = readFileSync(join(this.at.home, f), 'latin1').split('\n');
        if (lines.some((l) => !l.trimStart().startsWith('#') && l.includes(`${name}=`))) return `~/${f}`;
      } catch {
        /* такого файла нет */
      }
    }
    return null;
  }

  /** Своё значение человека не трогаем, а показываем. */
  async trouble(name: string, ours: string): Promise<Trouble | undefined> {
    if (this.kind === 'other')
      return {
        kind: 'own',
        title: 'Нужна ваша строка',
        text: `Yakor настраивает zsh, bash и fish, а у вас ${basename(this.shell)}. Добавьте эту переменную в настройки своей оболочки.`,
        command: `${name}=${ours}`,
      };
    const v = await this.value(name);
    if (this.blind)
      return {
        kind: 'unsure',
        title: 'Не проверен',
        text: 'Терминал не ответил, поэтому Yakor не видит ваших настроек. Так бывает, если новое окно терминала открывается дольше 15 секунд или сразу запускает другую программу.',
      };
    if (v === ours) return undefined;
    if (!v && this.kind === 'fish')
      return {
        kind: 'own',
        title: 'Нужна ваша команда',
        text: 'Настройки fish Yakor сам не меняет. Выполните эту команду в терминале один раз.',
        command: `set -Ux ${name} ${ours}`,
      };
    const shut = v ? null : this.shut();
    if (shut)
      return {
        kind: 'own',
        title: 'Нужна ваша строка',
        text: `Yakor не может изменить ${tilde(shut, this.at.home)}: файл защищён от записи. Добавьте в него эту строку сами.`,
        command: LINE,
      };
    if (!v) return undefined;
    const where = this.whereSet(name);
    return {
      kind: 'own',
      title: 'Своя настройка',
      text: `Вы уже задали ${name}${where ? ` в ${where}` : ''}. Yakor её не меняет. Чтобы он сам следил за этим инструментом, уберите эту строку.`,
    };
  }

  /** Файл оболочки, в который нельзя добавить строку: чужой, только для чтения или ссылка в никуда. */
  private shut(): string | null {
    return (
      this.profiles().find((p) => {
        const link = isLink(p);
        const file = link ? real(p) : p;
        if (!file) return true;
        if (!existsSync(file)) return !canReplace(this.at.home);
        return !canReplace(file) && !readFileSync(file, 'latin1').split('\n').includes(LINE);
      }) ?? null
    );
  }
  /** Уже запущенные программы помнят переменные, а файлов за ними больше нет. */
  goodbye(): string {
    return this.kind === 'fish'
      ? `В fish выполните set -Ue ${NAMES.join(' ')}`
      : 'Уже открытые терминалы откройте заново';
  }
  /** Включена ли переменная нашим файлом. */
  uses(name: string): boolean {
    return this.ours().some(([n]) => n === name);
  }

  private profiles(): string[] {
    const at = (f: string) => join(this.at.home, f);
    if (this.kind === 'zsh') return [at('.zshenv')];
    if (this.kind !== 'bash') return [];
    // bash читает только первый из них: новый `.bash_profile` спрятал бы готовый `.profile`.
    const login =
      ['.bash_profile', '.bash_login', '.profile'].map(at).find((f) => existsSync(f)) ?? at('.bash_profile');
    return existsSync(at('.bashrc')) ? [login, at('.bashrc')] : [login];
  }

  /** Приводит `env.sh`, строку в файле оболочки и окружение программ из Dock к этому списку. */
  async sync(needs: EnvNeed[]): Promise<void> {
    const before = this.ours();
    if (needs.length) {
      const say = (n: EnvNeed) => {
        const q = (v: string) => `"${v.startsWith(`${this.at.home}/`) ? `$HOME${v.slice(this.at.home.length)}` : v}"`;
        const test = `[ -z "\${${n.name}:-}" ]${n.file ? ` && [ -f ${q(n.file)} ]` : ''}`;
        return `if ${test}; then export ${n.name}=${q(n.value)}; fi`;
      };
      const body = `# Создан Yakor и собирается заново при каждом изменении. Свои значения задавайте в ~/.zshrc.\n${needs.map(say).join('\n')}\n`;
      if (!existsSync(this.file) || readFileSync(this.file, 'utf8') !== body) writeAtomic(this.file, body, 0o644);
      for (const p of this.profiles()) this.tryLine(p, true);
    } else {
      for (const f of ['.zshenv', '.bash_profile', '.bash_login', '.profile', '.bashrc'])
        this.tryLine(join(this.at.home, f), false);
      rmSync(this.file, { force: true });
    }
    for (const n of needs) {
      const now = (await this.run(LAUNCHCTL, ['getenv', n.name])).out.trim();
      if (!now) await this.run(LAUNCHCTL, ['setenv', n.name, n.value]);
    }
    for (const [name, value] of before)
      if (!needs.some((n) => n.name === name) && (await this.run(LAUNCHCTL, ['getenv', name])).out.trim() === value)
        await this.run(LAUNCHCTL, ['unsetenv', name]);
    this.forget();
  }

  /** Значения из нашего файла: по ним видно, что убрать из окружения Dock. */
  private ours(): [string, string][] {
    try {
      return [...readFileSync(this.file, 'utf8').matchAll(/export (\w+)="(.*?)"/g)].map((m) => [
        m[1]!,
        m[2]!.replace(/^\$HOME/, this.at.home),
      ]);
    } catch {
      return [];
    }
  }

  /** Закрытый файл не мешает остальному: о нём скажет `trouble`, а лишняя строка без наших файлов ничего не делает. */
  private tryLine(path: string, on: boolean): void {
    try {
      this.line(path, on);
    } catch {
      /* см. выше */
    }
  }
  /** Меняем только свою строку. Права, ссылку и чужие байты сохраняем, копий не делаем: там бывают токены. */
  private line(path: string, on: boolean): void {
    let file = path;
    if (isLink(path)) {
      const to = real(path);
      // Ссылка на неподключённый диск: заменить её файлом значило бы потерять настройки человека.
      if (!to) return;
      file = to;
    }
    const had = existsSync(file);
    if (!had && !on) return;
    const old = had ? readFileSync(file, 'latin1') : '';
    const rest = old.split('\n').filter((l) => !l.endsWith(MARK) || !l.includes('.yakor/env.sh'));
    const text = rest.join('\n');
    const next = on ? `${text}${text && !text.endsWith('\n') ? '\n' : ''}${LINE}\n` : text;
    if (next === old) return;
    if (on && old.split('\n').includes(LINE)) return;
    // Кроме нашей строки в файле ничего не было. Файл из чужой папки настроек, на который ведёт ссылка, оставляем пустым.
    if (!on && !next.trim() && file === path) return rmSync(file, { force: true });
    writeAtomic(file, Buffer.from(next, 'latin1'), modeOf(file));
  }

  show(p: string): string {
    return tilde(p, this.at.home);
  }
}
