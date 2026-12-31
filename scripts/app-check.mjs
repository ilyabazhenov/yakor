// Готовое приложение: не ушло ли в него лишнее и не пустит ли оно чужой код.  node scripts/app-check.mjs путь/Yakor.app
import { extractAll, listPackage } from '@electron/asar';
import fuses from '@electron/fuses';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inDir, ownWords } from './leaks.mjs';

const { FuseV1Options, getCurrentFuseWire } = fuses;
const FUSES = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true,
  OnlyLoadAppFromAsar: true,
  GrantFileProtocolExtraPrivileges: false,
};
const RIGHTS = [
  'cs.disable-library-validation',
  'cs.allow-dyld-environment-variables',
  'cs.allow-unsigned-executable-memory',
  'cs.disable-executable-page-protection',
  'get-task-allow',
];
/** Всё, что может лежать внутри app.asar. */
const INSIDE = [
  /^dist$/,
  /^dist\/(main|engine|assets|renderer|renderer\/assets)$/,
  /^dist\/main\/(index\.js|preload\.cjs)$/,
  /^dist\/engine\/index\.js$/,
  /^dist\/assets\/tray(Mark)?Template(@2x)?\.png$/,
  /^dist\/renderer\/(index\.html|icon\.svg)$/,
  /^dist\/renderer\/assets\/[\w.-]+\.(js|css|woff2)$/,
  /^package\.json$/,
];
const RESOURCES =
  /^(app\.asar|app-update\.yml|icon\.icns|(ru|en|en_GB|zh_CN|es|es_419|pt_BR|fr|de)\.lproj|LICENSES?\.(electron\.txt|chromium\.html|yakor\.txt))$/;
const LICENSES = ['LICENSE.electron.txt', 'LICENSES.chromium.html', 'LICENSES.yakor.txt'];
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isSymbolicLink() ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const machO = (f) => ['cffaedfe', 'cafebabe', 'cafebabf'].includes(readFileSync(f).subarray(0, 4).toString('hex'));

export async function problems(app, { signed = true } = {}) {
  const bad = [];
  const res = join(app, 'Contents/Resources');
  const wire = await getCurrentFuseWire(app);
  for (const [name, on] of Object.entries(FUSES))
    if (wire[FuseV1Options[name]] !== (on ? 49 : 48))
      bad.push(`fuse ${name} должен быть ${on ? 'включён' : 'выключен'}`);

  const asar = join(res, 'app.asar');
  for (const f of listPackage(asar).map((x) => x.slice(1)))
    if (!INSIDE.some((r) => r.test(f))) bad.push(`лишний файл в app.asar: ${f}`);
  for (const f of readdirSync(res)) if (!RESOURCES.test(f)) bad.push(`лишний файл в Resources: ${f}`);
  for (const f of LICENSES) if (!existsSync(join(res, f))) bad.push(`нет лицензий: ${f}`);
  const dir = mkdtempSync(join(tmpdir(), 'yakor-asar-'));
  try {
    extractAll(asar, dir);
    // Шрифты и значки — двоичные файлы, их состав уже ограничен списком выше.
    for (const [where, what] of inDir(dir, ownWords(), { binaries: true })) bad.push(`${where}: ${what}`);
    if (existsSync(join(res, 'app-update.yml')))
      for (const [where, what] of inDir(res, ownWords(), { binaries: true, skip: (f) => !f.endsWith('.yml') }))
        bad.push(`${where}: ${what}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // Electron внутри тот же, что в пакете. Программы подписаны заново, поэтому у них сверяем только имена.
  const ours = join(app, 'Contents/Frameworks/Electron Framework.framework');
  const theirs = join(
    dirname(fileURLToPath(import.meta.url)),
    '../node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Framework.framework',
  );
  for (const f of walk(ours)) {
    const name = relative(ours, f);
    if (/_CodeSignature\//.test(name)) continue;
    const from = join(theirs, name);
    if (!existsSync(from)) bad.push(`в Electron такого файла нет: ${name}`);
    else if (!machO(f) && !/Info\.plist$/.test(name) && sha(f) !== sha(from))
      bad.push(`файл Electron изменён: ${name}`);
  }
  if (!signed) return bad;
  const programs = [
    app,
    ...readdirSync(join(app, 'Contents/Frameworks'))
      .filter((n) => n.endsWith('.app'))
      .map((n) => join(app, 'Contents/Frameworks', n)),
  ];
  for (const p of programs) {
    const about = spawnSync('codesign', ['-dv', p], { encoding: 'utf8' }).stderr ?? '';
    if (!/flags=0x[0-9a-f]+\([^)]*\bruntime\b/.test(about)) bad.push(`${basename(p)}: подпись без hardened runtime`);
    const rights = spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', p], { encoding: 'utf8' });
    if (rights.status !== 0) bad.push(`${basename(p)}: права не прочитались`);
    for (const r of RIGHTS)
      if (rights.stdout.includes(`com.apple.security.${r}<`)) bad.push(`${basename(p)}: лишнее право ${r}`);
  }
  if (spawnSync('codesign', ['--verify', '--deep', '--strict', app]).status !== 0)
    bad.push('подпись не проходит проверку');
  return bad;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = process.argv[2] ?? 'release/mac-arm64/Yakor.app';
  if (!statSync(app, { throwIfNoEntry: false })) throw new Error(`Нет приложения ${app}`);
  const bad = await problems(app);
  console.log(
    bad.length
      ? `Приложение не готово:\n  ${bad.join('\n  ')}`
      : 'Приложение в порядке: состав, подпись, права и fuses',
  );
  process.exit(bad.length ? 1 : 0);
}
