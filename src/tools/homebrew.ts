import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fpsIn, pem, rootsIn, sure, type Root } from '../core/cert.ts';
import { canReplace, hashOf, modeOf, real, writeAtomic } from '../platform/files.ts';
import type { Places } from '../platform/places.ts';
import { Changed, type Cert, type Change, type Installation, type Look, type Target } from '../platform/types.ts';

const head = (fp: string) => `# Yakor ${fp}\n`;
const OURS = /^# Yakor ([0-9A-F]{64})\r?\n(-----BEGIN[\s\S]*?-----END [A-Z ]+-----)(?:\r?\n)?/gm;

/** Общий файл Homebrew. Он собирается заново при обновлении, поэтому наши записи иногда пропадают. */
export class BrewTool implements Target {
  private readonly at: Places;

  constructor(at: Places) {
    this.at = at;
  }

  detect(): Promise<Installation[]> {
    const found = this.at.brew.map((b) => join(b, 'etc/ca-certificates/cert.pem')).filter((p) => real(p));
    return Promise.resolve(
      found.slice(0, 1).map((path) => ({
        id: `brew:${path}`,
        kind: 'brew',
        name: 'Homebrew',
        detail: '',
        who: 'wget, Ruby, PHP',
        path,
        where: path,
      })),
    );
  }

  inspect(i: Installation, want: Cert[]): Promise<Look> {
    const inside = new Set(fpsIn(readFileSync(i.path, 'latin1')));
    const has = want.filter((c) => inside.has(c.fp)).map((c) => c.fp);
    if (!canReplace(real(i.path) ?? i.path))
      return Promise.resolve({
        has,
        trouble: {
          kind: 'admin',
          title: 'Нет доступа',
          text: 'Этот файл может менять только администратор, поэтому Yakor его не трогает.',
        },
      });
    return Promise.resolve({ has });
  }

  mine(i: Installation): Promise<Root[]> {
    const t = readFileSync(i.path, 'latin1');
    return Promise.resolve([...t.matchAll(OURS)].flatMap((m) => rootsIn(m[2]!).filter((c) => c.fp === m[1])));
  }
  apply(i: Installation, { add, remove }: Change): Promise<void> {
    const file = real(i.path) ?? i.path;
    const before = hashOf(file);
    let t = readFileSync(file, 'latin1');
    // Блок узнаём по пометке и самому сертификату, а не по точному виду: файл мог переписать кто-то ещё.
    const gone = new Set(remove.map((c) => c.fp));
    t = t.replace(OURS, (all, fp: string, body: string) => (gone.has(fp) && fpsIn(body)[0] === fp ? '' : all));
    const known = new Set(fpsIn(t));
    for (const c of add)
      if (!known.has(c.fp)) t += `${t.endsWith('\n') ? '' : '\n'}${head(c.fp)}${pem(sure(c.der, c.fp))}`;
    if (hashOf(file) !== before) throw new Changed();
    writeAtomic(file, Buffer.from(t, 'latin1'), modeOf(file));
    return Promise.resolve();
  }

  removal(i: Installation, fps: string[]): string {
    const file = `'${(real(i.path) ?? i.path).replaceAll("'", `'\\''`)}'`;
    return `sudo sed -i '' ${fps.map((fp) => `-e '/^# Yakor ${fp}/,/^-----END/d'`).join(' ')} ${file}`;
  }
  watch(i: Installation) {
    return [i.path];
  }
  words() {
    return {
      now: 'Сертификаты добавлены в конец файла. Homebrew иногда собирает его заново',
      then: 'Yakor добавит сертификаты в конец файла',
      file: 'cert.pem',
    };
  }
}
