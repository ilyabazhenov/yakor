import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fpsIn, pem, sure } from '../core/cert.ts';
import { canReplace, hashOf, modeOf, real, writeAtomic } from '../platform/files.ts';
import type { Places } from '../platform/places.ts';
import { Changed, type Cert, type Installation, type Look, type Target } from '../platform/types.ts';

const head = (fp: string) => `# Yakor ${fp}\n`;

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
    if (has.length < want.length && !canReplace(real(i.path) ?? i.path))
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

  apply(i: Installation, add: Cert[], remove: Cert[]): Promise<void> {
    const file = real(i.path) ?? i.path;
    const before = hashOf(file);
    let t = readFileSync(file, 'latin1');
    for (const c of remove) {
      const at = t.indexOf(head(c.fp));
      if (at === -1) continue;
      const block = head(c.fp) + pem(c.der);
      if (t.startsWith(block, at)) t = t.slice(0, at) + t.slice(at + block.length);
    }
    const known = new Set(fpsIn(t));
    for (const c of add)
      if (!known.has(c.fp)) t += `${t.endsWith('\n') ? '' : '\n'}${head(c.fp)}${pem(sure(c.der, c.fp))}`;
    if (hashOf(file) !== before) throw new Changed();
    writeAtomic(file, Buffer.from(t, 'latin1'), modeOf(file));
    return Promise.resolve();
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
