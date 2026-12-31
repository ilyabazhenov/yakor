import { watch, type FSWatcher } from 'node:fs';
import { basename, dirname } from 'node:path';
import type { Engine } from './engine.ts';

/** Замечает, что файл с сертификатами изменил кто-то другой. Возвращает функцию «посмотреть заново, за чем следить». */
export function watching(engine: Engine, calm = 4000): () => void {
  let on: FSWatcher[] = [];
  let was = '';
  let later: ReturnType<typeof setTimeout> | undefined;
  const follow = (): void => {
    const files = engine.watched();
    if (files.join('\n') === was) return;
    was = files.join('\n');
    for (const w of on) w.close();
    // Следим за папками, а не за файлами: при замене файла прежний наблюдатель слепнет.
    on = files.flatMap((file) => {
      try {
        const w = watch(dirname(file), (_, name) => {
          if (name !== basename(file) || engine.working) return;
          // Homebrew пишет файлы пачкой: ждём, пока уляжется.
          clearTimeout(later);
          later = setTimeout(() => void engine.check({ sources: false, sites: false }).then(again), calm);
        });
        // Папку могли удалить при обновлении.
        w.on('error', () => (w.close(), again()));
        return [w];
      } catch {
        return [];
      }
    });
  };
  /** После обновления папка другая, хотя путь прежний: наблюдателей ставим заново. */
  const again = (): void => {
    was = '';
    follow();
  };
  return follow;
}
