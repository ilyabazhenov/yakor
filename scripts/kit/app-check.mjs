// Готовое приложение для Mac: не ушло ли в него лишнее и не пустит ли оно чужой код.
//   app-check.mjs <Приложение.app>       своя сборка: состав, защита Electron, подпись, права
//   app-check.mjs --release <zip|dmg>    то, что скачает человек: то же самое и ещё допуск Apple
// Что приложению можно, написано в scripts/app-check.json:
//   inside     что может лежать в app.asar, регулярные выражения для полного пути
//   extra      что ещё может лежать в самом приложении, путь от Contents: "Resources/speech"
//   rights     права подписи сверх com.apple.security.cs.allow-jit: { "право": "зачем" }
//   relaxed    ослабленная защита Electron: { "RunAsNode": "зачем" }
//   forbid     слова, которых в приложении быть не должно: названия, метка тестовой сборки
//   allow      находки, проверенные человеком: { "путь от Contents или внутри app.asar": { "вид": "почему не утечка" } }.
//              Для закрытого ключа ещё нужен "sha256" файла, он написан в самой находке: новый ключ так не пройдёт
// Программы внутри самого Electron подписаны заново, поэтому сверяются только по именам.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cryptoIn, inDir, ownWords, parseWords } from './leaks.mjs';

const SELF = fileURLToPath(import.meta.url), PROJECT = resolve(dirname(SELF), '../..');
const CONFIG = 'scripts/app-check.json';
const FRAMEWORKS = ['Electron Framework', 'Mantle', 'ReactiveObjC', 'Squirrel'].map((n) => `Contents/Frameworks/${n}.framework`);
const [FRAMEWORK] = FRAMEWORKS;
const FUSES = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true,
  OnlyLoadAppFromAsar: true,
  GrantFileProtocolExtraPrivileges: false,
};
const JIT = 'com.apple.security.cs.allow-jit';
/** Обычное для Electron. Папки `*.lproj` говорят системе, какие языки есть: в них бывают только переводы Info.plist. */
const USUAL = [
  // `CodeResources` прямо в `Contents` — билет нотаризации, его проверяет `stapler`.
  /^(Info\.plist|PkgInfo|_CodeSignature|CodeResources)$/,
  /^Frameworks\/((Electron Framework|Mantle|ReactiveObjC|Squirrel)\.framework)$/,
  /^Resources\/(app\.asar|app-update\.yml|icon\.icns|[A-Za-z]{2,3}(_\w+)?\.lproj|LICENSE\.electron\.txt|LICENSES\.chromium\.html)$/,
];
const DIRS = ['MacOS', 'Frameworks', 'Resources'];
const HELPER = / Helper( \((GPU|Plugin|Renderer)\))?$/;
/** Это сверяет с оригиналом `alien`; лицензии Electron полны чужих адресов. Другой фреймворк проверяем, как всё остальное. */
const ELECTRON = /^Frameworks\/(Electron Framework|Mantle|ReactiveObjC|Squirrel)\.framework$|^Resources\/LICENSES?\.(electron\.txt|chromium\.html)$/;
/** Имя в приложении и в архиве Electron. */
const LICENSES = { 'LICENSE.electron.txt': 'LICENSE', 'LICENSES.chromium.html': 'LICENSES.chromium.html' };
const KEYS = /закрытый ключ|хранилище ключей|файл с ключами/;

const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const out = (bin, ...a) => execFileSync(bin, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
/** `codesign` и `spctl` пишут ответ в stderr и при успехе. */
const ask = (bin, ...a) => { const r = spawnSync(bin, a, { encoding: 'utf8' }); return { ok: r.status === 0, text: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }; };
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isSymbolicLink() ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const machO = (f) => { const b = Buffer.alloc(4), fd = openSync(f, 'r'); try { readSync(fd, b); } finally { closeSync(fd); } return ['cffaedfe', 'cafebabe', 'cafebabf'].includes(b.toString('hex')); };
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plist = (f, key) => { const r = ask('/usr/bin/plutil', '-extract', key, 'raw', f); return r.ok ? r.text : null; };
const program = (app) => plist(join(app, 'Contents/Info.plist'), 'CFBundleExecutable') ?? basename(app, '.app');
/** Архитектуры программы в именах Node: `arm64`, `x64`. */
const archsOf = (f) => out('lipo', '-archs', f).split(' ').map((a) => (a === 'x86_64' ? 'x64' : a)).sort();

/** Настройки проекта. Опечатка в имени не должна тихо снять запрет. */
export function readConfig(text) {
  const c = JSON.parse(text);
  const known = ['inside', 'extra', 'rights', 'relaxed', 'forbid', 'allow'];
  for (const k of Object.keys(c)) if (!known.includes(k)) throw new Error(`${CONFIG}: неизвестная настройка ${k}`);
  for (const k of ['inside', 'extra', 'forbid']) if (c[k] !== undefined && !(Array.isArray(c[k]) && c[k].every((x) => typeof x === 'string' && x))) throw new Error(`${CONFIG}: ${k} — список строк`);
  if (!c.inside?.length) throw new Error(`${CONFIG}: нет списка inside, что может лежать в app.asar`);
  for (const [f, kinds] of Object.entries(c.allow ?? {})) {
    if (!kinds || typeof kinds !== 'object' || !Object.keys(kinds).length || !Object.values(kinds).every((w) => typeof w === 'string' && w.trim())) throw new Error(`${CONFIG}: у ${f} нужно { "вид находки": "почему не утечка" }`);
    if (Object.keys(kinds).some((k) => KEYS.test(k)) && !/^[0-9a-f]{64}$/.test(kinds.sha256 ?? '')) throw new Error(`${CONFIG}: у ${f} разрешён ключ, нужен ещё sha256 файла`);
  }
  for (const w of c.forbid ?? []) if (!parseWords(w).length) throw new Error(`${CONFIG}: слово ${w} в forbid ничего не запрещает`);
  for (const k of ['rights', 'relaxed']) for (const [n, why] of Object.entries(c[k] ?? {})) if (typeof why !== 'string' || !why.trim()) throw new Error(`${CONFIG}: у ${n} не написано, зачем`);
  for (const n of Object.keys(c.relaxed ?? {})) if (!(n in FUSES)) throw new Error(`${CONFIG}: в Electron нет защиты ${n}`);
  const whole = (list = []) => list.map((r) => new RegExp(`^(?:${r})$`));
  return { inside: whole(c.inside), extra: whole(c.extra), rights: new Set([JIT, ...Object.keys(c.rights ?? {})]), relaxed: new Set(Object.keys(c.relaxed ?? {})), forbid: parseWords((c.forbid ?? []).join('\n')), allow: Object.entries(c.allow ?? {}).map(([f, kinds]) => [new RegExp(`^(?:${f})$`), kinds]) };
}

/** Ответ `spctl --assess -vv` словами. `null` — приложение откроется без вопросов. */
export function gatekeeper(text) {
  if (/source=Notarized Developer ID/.test(text) && /: accepted/.test(text)) return null;
  if (/Unnotarized Developer ID/.test(text)) return 'подписано, но не нотаризовано';
  return /: rejected/.test(text) ? 'Gatekeeper не пускает' : 'ответ Gatekeeper непонятен';
}

/** Состояние защиты в одной программе Electron. У каждой архитектуры своё, а библиотека читает только первую. */
async function fuses(binary, arch, relaxed) {
  const lib = await import('@electron/fuses');
  const { FuseV1Options, getCurrentFuseWire } = lib.default ?? lib;
  const wire = await getCurrentFuseWire(binary);
  return Object.entries(FUSES).filter(([n, on]) => !relaxed.has(n) && wire[FuseV1Options[n]] !== (on ? 49 : 48)).map(([n, on]) => `защита Electron: ${n} (${arch}) должна быть ${on ? 'включена' : 'выключена'}`);
}

/** Electron, с которым сверяем: архив из кэша, проверенный по суммам из пакета. */
async function original(arch, dir) {
  const { downloadArtifact } = await import('@electron/get');
  const electron = dirname(createRequire(join(PROJECT, 'package.json')).resolve('electron/package.json'));
  const zip = await downloadArtifact({ version: json(join(electron, 'package.json')).version, artifactName: 'electron', platform: 'darwin', arch, checksums: json(join(electron, 'checksums.json')) });
  const to = join(dir, `electron-${arch}`);
  out('ditto', '-x', '-k', zip, to);
  return to;
}

/** Чужие файлы в Electron. Программы подписаны заново, поэтому у них сверяем только имена. */
async function alien(app, archs, dir) {
  const theirs = await Promise.all(archs.map((a) => original(a, dir)));
  const bad = [];
  for (const f of FRAMEWORKS.filter((d) => existsSync(join(app, d))).flatMap((d) => walk(join(app, d)))) {
    const name = relative(app, f);
    if (/_CodeSignature\//.test(name)) continue;
    const from = theirs.map((d) => join(d, 'Electron.app', name)).filter((x) => existsSync(x));
    if (!from.length) bad.push(`в Electron такого файла нет: ${name}`);
    else if (!machO(f) && !/Info\.plist$/.test(name) && from.some((x) => sha(readFileSync(f)) !== sha(readFileSync(x)))) bad.push(`файл Electron изменён: ${name}`);
  }
  for (const [f, from] of Object.entries(LICENSES)) {
    const ours = join(app, 'Contents/Resources', f);
    if (!existsSync(ours)) bad.push(`нет лицензий: ${f}`);
    else if (!theirs.some((d) => sha(readFileSync(ours)) === sha(readFileSync(join(d, from))))) bad.push(`файл Electron изменён: ${f}`);
  }
  return bad;
}

/** Незнакомое в самом приложении: в `Contents`, среди программ, библиотек и ресурсов. */
export function layout(app, config) {
  const at = join(app, 'Contents'), own = `(?:${esc(basename(app, '.app'))}|${esc(program(app))})`, bad = [];
  const usual = [...USUAL, new RegExp(`^MacOS/${esc(program(app))}$`), new RegExp(`^Frameworks/${own}${HELPER.source.slice(0, -1)}\\.app$`)];
  const look = (dir) => {
    for (const n of readdirSync(join(at, dir))) {
      const f = dir ? `${dir}/${n}` : n;
      if (f === 'Resources/electron.icns') bad.push('у приложения значок Electron вместо своего');
      else if (!DIRS.includes(f) && ![...usual, ...config.extra].some((r) => r.test(f))) bad.push(`лишнее в приложении: ${f}`);
      const inner = /^Frameworks\/.*\.app$/.test(f) ? new RegExp(`^Contents/(Info\\.plist|PkgInfo|MacOS/${esc(basename(n, '.app'))}|_CodeSignature/CodeResources)$`) : /^Resources\/.*\.lproj$/.test(f) ? /^InfoPlist\.strings$/ : null;
      if (inner) for (const x of walk(join(at, f))) if (!inner.test(relative(join(at, f), x))) bad.push(`лишнее в приложении: ${relative(at, x)}`);
    }
  };
  for (const d of ['', ...DIRS]) if (existsSync(join(at, d))) look(d);
  return bad;
}

/** Программа без подписи: её место в файле забито нулями. В универсальной подпись у каждой половины своя. */
export function unsigned(body) {
  const b = Buffer.from(body), fat = b.readUInt32BE(0) === 0xcafebabe;
  for (const at of fat ? Array.from({ length: b.readUInt32BE(4) }, (_, i) => b.readUInt32BE(16 + i * 20)) : [0]) {
    if (b.readUInt32LE(at) !== 0xfeedfacf) continue;
    for (let i = 0, p = at + 32; i < b.readUInt32LE(at + 16); i += 1, p += b.readUInt32LE(p + 4)) {
      if (b.readUInt32LE(p) === 0x1d) b.fill(0, at + b.readUInt32LE(p + 8), at + b.readUInt32LE(p + 8) + b.readUInt32LE(p + 12));
    }
  }
  return b;
}

/** Сумма файла. Программу подписывают при каждой сборке заново, поэтому её считаем без подписи. */
const fingerprint = (f) => sha(machO(f) ? unsigned(readFileSync(f)) : readFileSync(f));

/** Ключи и названия во всём, что положили в приложение сами. Файлы Electron сверяет с оригиналом `alien`. */
export function secrets(dir, where, config, words) {
  const skip = (f) => where === 'Contents' && (ELECTRON.test(f) || f === 'Resources/app.asar' || f === 'CodeResources');
  return inDir(dir, [...words, ...config.forbid], { binaries: true, built: true, skip })
    // Сертификаты есть в подписи каждой программы. Её саму не смотрим, остальное в программе — да.
    .flatMap(([f, what]) => {
      if (what !== 'сертификат' || !existsSync(join(dir, f)) || !machO(join(dir, f))) return [[f, what]];
      const left = cryptoIn(unsigned(readFileSync(join(dir, f))));
      return left ? [[f, left]] : [];
    })
    .flatMap(([f, what]) => {
      const file = f.replace(/:\d+$/, ''), kind = what.replace(/ внутри$/, ''), sum = KEYS.test(kind) && existsSync(join(dir, file)) ? fingerprint(join(dir, file)) : '';
      const fine = config.allow.some(([r, kinds]) => r.test(file) && kind in kinds && (!KEYS.test(kind) || kinds.sha256 === sum));
      return fine ? [] : [`${where}/${f}: ${what}${sum && ` (sha256 ${sum})`}`];
    });
}

async function content(app, config, words, dir) {
  const { extractAll, getRawHeader, listPackage } = await import('@electron/asar');
  const res = join(app, 'Contents/Resources'), asar = join(res, 'app.asar');
  const bad = [...layout(app, config), ...secrets(join(app, 'Contents'), 'Contents', config, words)];
  if (!existsSync(asar)) return [...bad, 'нет app.asar: код лежит открытыми файлами, и проверить его целостность нельзя'];
  for (const f of listPackage(asar).map((x) => x.slice(1))) if (!config.inside.some((r) => r.test(f))) bad.push(`лишний файл в app.asar: ${f}`);
  // Сумма в Info.plist закрыта подписью: по ней Electron узнаёт, что код не подменили.
  const sum = plist(join(app, 'Contents/Info.plist'), 'ElectronAsarIntegrity.Resources/app\\.asar.hash');
  if (sum !== sha(getRawHeader(asar).headerString)) bad.push('сумма app.asar в Info.plist не сходится с самим app.asar');
  const inside = join(dir, 'asar');
  mkdirSync(inside);
  extractAll(asar, inside);
  return [...bad, ...secrets(inside, 'app.asar', config, words)];
}

/** Права из подписи. `null` — не прочитались. */
function rightsOf(p, arch) {
  const r = spawnSync('codesign', ['-d', '-a', arch, '--entitlements', '-', '--xml', p], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  if (!r.stdout.trim()) return [];
  const j = spawnSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], { input: r.stdout, encoding: 'utf8' });
  if (j.status !== 0) return null;
  return Object.entries(JSON.parse(j.stdout)).filter(([, v]) => v !== false).map(([k]) => k);
}

/** Права и защита у каждой программы и библиотеки, а не только у самого приложения. */
export function signature(app, allowed) {
  const bad = [];
  for (const p of walk(app).filter(machO)) {
    // У каждой архитектуры подпись своя, а без `-a` codesign показывает только одну.
    for (const arch of out('lipo', '-archs', p).split(' ')) {
      const name = `${relative(app, p)} (${arch})`, rights = rightsOf(p, arch);
      if (!/flags=0x[0-9a-f]+\([^)]*\bruntime\b/.test(ask('codesign', '-dv', '-a', arch, p).text)) bad.push(`${name}: подпись без hardened runtime`);
      if (!rights) bad.push(`${name}: права не прочитались`);
      for (const r of rights ?? []) if (!allowed.has(r)) bad.push(`${name}: лишнее право ${r}`);
    }
  }
  if (!ask('codesign', '--verify', '--deep', '--strict', app).ok) bad.push('подпись не проходит проверку');
  return bad;
}

export async function problems(app, config = readConfig(readFileSync(join(PROJECT, CONFIG), 'utf8'))) {
  const ours = join(app, FRAMEWORK);
  if (!existsSync(ours)) throw new Error(`${app}: это не приложение на Electron`);
  const main = join(ours, 'Electron Framework');
  const dir = mkdtempSync(join(tmpdir(), 'app-check-'));
  const bad = [];
  try {
    const all = archsOf(join(app, 'Contents/MacOS', program(app)));
    for (const arch of all) {
      // Путь внутри `.app` библиотека достраивает сама, поэтому ей нужно или приложение целиком, или файл снаружи.
      const half = join(dir, `fuses-${arch}`);
      if (all.length > 1) out('lipo', main, '-thin', arch === 'x64' ? 'x86_64' : arch, '-output', half);
      bad.push(...(await fuses(all.length > 1 ? half : app, arch, config.relaxed)));
    }
    for (const f of walk(app)) if (machO(f) && !all.every((a) => archsOf(f).includes(a))) bad.push(`${relative(app, f)}: собран для ${archsOf(f).join()}, а приложение для ${all.join()}`);
    bad.push(...(await content(app, config, ownWords(), dir)), ...(await alien(app, all, dir)), ...signature(app, config.rights));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return bad;
}

/** Файл выпуска открываем так же, как человек: из архива или образа, в отдельной папке. */
async function release(file) {
  const dir = mkdtempSync(join(tmpdir(), 'app-release-')), dmg = extname(file) === '.dmg';
  if (!dmg && extname(file) !== '.zip') throw new Error(`${file}: нужен zip или dmg`);
  let mounted = false;
  try {
    if (dmg) { out('hdiutil', 'attach', '-nobrowse', '-readonly', '-mountpoint', dir, file); mounted = true; }
    else out('ditto', '-x', '-k', file, dir);
    const all = readdirSync(dir), name = all.find((n) => n.endsWith('.app'));
    if (!name) return [`в ${basename(file)} нет приложения`];
    const app = join(dir, name), bad = await problems(app);
    // В образе рядом бывает только его оформление и ярлык папки «Программы».
    for (const n of all) if (n !== name && !(dmg && /^(Applications|\.DS_Store|\.background(\.\w+)?|\.VolumeIcon\.icns|\.fseventsd|\.Trashes)$/.test(n))) bad.push(`лишнее в ${basename(file)}: ${n}`);
    const why = gatekeeper(ask('spctl', '--assess', '-vv', '--type', 'execute', app).text);
    if (why) bad.push(why);
    // `stapler` изредка отказывает разово на том же файле, поэтому второй заход.
    const ticket = () => ask('xcrun', 'stapler', 'validate', app).ok;
    if (!ticket() && !ticket()) bad.push('билет нотаризации не вшит: без сети приложение не откроется');
    return bad;
  } finally {
    if (mounted && !ask('hdiutil', 'detach', dir).ok) ask('hdiutil', 'detach', '-force', dir);
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && SELF === realpathSync(process.argv[1])) {
  const [first, second] = process.argv.slice(2);
  const target = first === '--release' ? second : first;
  try {
    if (process.platform !== 'darwin') throw new Error('сборку для Mac проверяют на Mac');
    if (!target || !existsSync(target)) throw new Error(`нет файла ${target ?? '(путь не назван)'}`);
    const file = resolve(target);
    // Список личных слов лежит в репозитории проекта, откуда бы ни запустили проверку.
    process.chdir(PROJECT);
    const bad = first === '--release' ? await release(file) : await problems(file);
    if (bad.length) { console.error(`Приложение не готово:\n  ${bad.join('\n  ')}`); process.exitCode = 1; }
    else console.log(`Приложение в порядке: состав, защита, подпись и права${first === '--release' ? ', допуск Apple' : ''}`);
  } catch (e) { console.error(`Проверка сборки не выполнена: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; }
}
