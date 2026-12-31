// Лицензии внутри приложения: наша и всех пакетов, чей код или шрифты попали в сборку.
// Лицензии Electron и Chromium кладёт рядом electron-builder.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Папка пакета по пути к его файлу. Вложенный пакет считается отдельно. */
const home = (f) =>
  /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f.replaceAll('\\', '/').replace(/^\0/, '').split('?')[0])?.[1];

/** Собирает файлы, вошедшие в сборку: `esbuild` отдаёт их в metafile, Vite через дополнение. */
export function collector() {
  const files = new Set();
  return {
    files,
    esbuild: ({ metafile }) => Object.keys(metafile.inputs).forEach((f) => files.add(f)),
    vite: {
      name: 'licenses',
      generateBundle: (_, bundle) => {
        for (const part of Object.values(bundle)) for (const f of Object.keys(part.modules ?? {})) files.add(f);
      },
    },
  };
}

/** Часть авторов указывает MIT только в package.json. Текст у MIT один и тот же, меняется автор. */
const MIT = (who) => `MIT License

Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export function writeLicenses(files, to) {
  const parts = new Map();
  for (const dir of new Set([...files].map(home).filter(Boolean))) {
    const { name, version, license, author } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const texts = readdirSync(dir)
      .filter((n) => /^(licen[cs]e|copying|notice)/i.test(n))
      .sort()
      .map((n) => readFileSync(join(dir, n), 'utf8').trim());
    const who = (author?.name ?? author ?? '').replace(/\s*[<(].*$/, '');
    if (!texts.length && license === 'MIT' && who) texts.push(MIT(who));
    if (!texts.length) throw new Error(`У пакета ${name} нет текста лицензии`);
    parts.set(`${name} ${version}, ${license}`, texts.join('\n\n'));
  }
  const line = '='.repeat(72);
  const own = `${readFileSync('NOTICE', 'utf8').trim()}\n\n${readFileSync('LICENSE', 'utf8').trim()}`;
  const list = [...parts].sort(([a], [b]) => a.localeCompare(b, 'en'));
  writeFileSync(to, [own, ...list.map(([t, body]) => `${t}\n\n${body}`)].join(`\n\n${line}\n\n`) + '\n');
  return list.map(([t]) => t);
}
