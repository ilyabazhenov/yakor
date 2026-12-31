import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
const imports = (f: string) => [...readFileSync(f, 'utf8').matchAll(/from '([^']+)'/g)].map((m) => m[1]!);

/** Кто на кого может ссылаться. Нарушение границы дорого обойдётся, когда появится Windows. */
it.each([
  ['src/core', /^(\.\/|node:crypto$)/],
  ['src/shared', /^(\.\/|\.\.\/i18n\/say\.ts$)/],
  ['src/i18n', /^(\.\/|\.\.\/shared\/langs\.ts$)/],
  ['src/sources', /^(\.\/|\.\.\/core\/|\.\.\/shared\/|\.\.\/platform\/(run|types)\.ts|node:)/],
  ['src/tools', /^(\.\.\/core\/|\.\.\/i18n\/say\.ts$|\.\.\/platform\/|node:)/],
  ['src/renderer', /^(\.|react|@fontsource)/],
])('%s знает только своё', (dir, ok) => {
  for (const f of files(dir)) for (const i of imports(f)) expect(i, f).toMatch(ok);
});
it('словари знают только окно и main: движку хватает ключей', () => {
  for (const dir of ['src/core', 'src/shared', 'src/sources', 'src/tools', 'src/platform', 'src/engine'])
    for (const f of files(dir))
      for (const i of imports(f)) if (i.includes('i18n')) expect(i, f).toMatch(/\/i18n\/say\.ts$/);
  // Сам он ссылается на словарь только типом: в сборку движка слова не попадают.
  expect(readFileSync('src/i18n/say.ts', 'utf8')).not.toMatch(/^import (?!type)/m);
});
it('окно не видит Node, движка и системы', () => {
  for (const f of files('src/renderer'))
    for (const i of imports(f)) expect(i, f).not.toMatch(/node:|\/engine\/|\/platform\/|\/tools\/|\/main\/|electron/);
});
it('движок не знает, на какой он системе: про macOS знает только сборка в index.ts', () => {
  for (const f of files('src/engine').filter((x) => !x.endsWith('index.ts')))
    for (const i of imports(f)) expect(i, f).not.toMatch(/platform\/mac|electron/);
});
it('проверку TLS не отключаем', () => {
  const off = files('src').filter((f) =>
    /rejectUnauthorized: false|NODE_TLS_REJECT|sslVerify=false/.test(readFileSync(f, 'utf8')),
  );
  // Здесь читается только цепочка сайта, данные не передаются.
  expect(off).toEqual(['src/engine/sites.ts']);
});
