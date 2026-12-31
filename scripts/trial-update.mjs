// Пробное обновление 0.1 → 0.2 на этом Mac: настоящие подписанные сборки, свой сервер, одноразовые ключи.
// Окно не показываем, данные и копия приложения во временной папке.  npm run trial
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { identity } from './app.mjs';
import { pair, signFile } from './release-sign.mjs';

const PORT = 47631;
/** Своё имя, чтобы не задеть настоящий Yakor: его кэш обновлений, автозапуск и сертификаты. */
const ID = 'dev.yakor.trial';
const root = mkdtempSync(join(tmpdir(), 'yakor-trial-'));
const [ours, foreign] = [pair(), pair()];
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sh = (bin, ...a) => execFileSync(bin, a, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });

/** Обе версии из одного кода, поэтому упаковываем рядом. */
async function build() {
  execFileSync(process.execPath, ['scripts/build.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, YAKOR_TRIAL_KEYS: JSON.stringify([ours.open]) },
  });
  // Из командной строки раздел публикации не заменить, только дополнить, поэтому свой файл настроек.
  const config = join(root, 'builder.yml');
  writeFileSync(
    config,
    readFileSync('electron-builder.yml', 'utf8')
      .replace(/^appId: .*/m, `appId: ${ID}`)
      .replace(/^publish:[\s\S]*/m, `publish:\n  provider: generic\n  url: http://127.0.0.1:${PORT}\n`),
  );
  const one = (v) =>
    new Promise((ok, no) => {
      const p = spawn(
        'node_modules/.bin/electron-builder',
        [
          '--config',
          config,
          '--mac',
          'zip',
          '--universal',
          '--publish',
          'never',
          `-c.directories.output=${join(root, v)}`,
          `-c.mac.identity=${identity()}`,
          '-c.mac.notarize=false',
          '-c.mac.timestamp=none',
          `-c.extraMetadata.version=${v}`,
        ],
        { stdio: ['ignore', 'ignore', 'inherit'] },
      );
      p.on('exit', (c) => (c ? no(new Error(`Сборка ${v} не удалась`)) : ok()));
    });
  await Promise.all([one('0.1.0'), one('0.2.0')]);
}

let seen = [];
let feed = '';
const server = http.createServer((q, r) => {
  const name = decodeURIComponent(new URL(q.url, 'http://x').pathname.slice(1));
  seen.push(name);
  const f = join(feed, name);
  if (name.includes('/') || !existsSync(f)) return r.writeHead(404).end();
  r.end(readFileSync(f));
});
const version = (app) =>
  sh('/usr/libexec/PlistBuddy', '-c', 'Print CFBundleShortVersionString', join(app, 'Contents/Info.plist')).trim();

/** Запускает 0.1, даёт ей найти выпуск, закрывает и смотрит, что оказалось на диске. */
async function attempt(name, { prepare = () => {}, want, intel = false }) {
  const dir = join(root, 'run');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  const app = join(dir, 'Yakor.app');
  sh('ditto', join(root, '0.1.0/mac-universal/Yakor.app'), app);
  feed = join(dir, 'feed');
  cpSync(join(root, '0.2.0'), feed, { recursive: true, filter: (f) => !f.includes('mac-universal') });
  const yml = join(feed, 'latest-mac.yml');
  signFile(yml, ours.secret, [ours.open]);
  prepare({ yml, feed });
  seen = [];
  const bin = join(app, 'Contents/MacOS/Yakor');
  const args = ['--background', `--user-data-dir=${join(dir, 'data')}`];
  const run = () =>
    spawn(intel ? 'arch' : bin, intel ? ['-x86_64', bin, ...args] : args, {
      stdio: 'ignore',
      // Домашняя папка тоже своя: иначе пробная копия правила бы настоящие ~/.zshenv и ~/.yakor.
      env: { ...process.env, HOME: join(dir, 'home') },
    });
  mkdirSync(join(dir, 'home'));
  const p = run();
  const gone = new Promise((ok) => p.on('exit', ok));
  // С запасом: установщик распаковывает и проверяет полгигабайта, а Rosetta сначала переводит программу целиком.
  const end = Date.now() + (want.version === '0.2.0' ? 120_000 : 12_000);
  const ready = () => existsSync(join(homedir(), 'Library/Caches', `${ID}.ShipIt`, 'ShipItState.plist'));
  while (Date.now() < end && !(want.version === '0.2.0' && ready())) await pause(250);
  await pause(500);
  // Файл появляется, когда установщик принял подпись. При отказе его быть не должно, даже если версия ещё прежняя.
  const taken = ready();
  p.kill('SIGTERM');
  await gone;
  for (let i = 0; i < 120 && want.version === '0.2.0' && version(app) !== want.version; i++) await pause(250);
  const got = { version: version(app), asked: seen.some((x) => x.endsWith('.zip')) };
  const ok =
    got.version === want.version &&
    got.asked === want.asked &&
    taken === (want.version === '0.2.0') &&
    seen.includes('latest-mac.yml');
  console.log(`${ok ? '✓' : '✗'} ${name}: на диске ${got.version}, архив ${got.asked ? 'скачан' : 'не скачан'}`);
  if (ok && want.version === '0.2.0') {
    sh('codesign', '--verify', '--deep', '--strict', app);
    const state = join(dir, 'data/state.json');
    const before = readFileSync(state, 'utf8');
    const q = run();
    const quit = new Promise((r) => q.on('exit', r));
    await pause(intel ? 30_000 : 4000);
    q.kill('SIGTERM');
    await quit;
    const same = JSON.parse(readFileSync(state, 'utf8')).format === JSON.parse(before).format;
    console.log(`${same ? '✓' : '✗'} 0.2 открывает данные 0.1`);
    clean();
    return same;
  }
  clean();
  return ok;
}
/** Только следы пробного обновления: кэш загрузок и установщика этого приложения. */
function clean() {
  for (const d of [`${ID}.ShipIt`, ID]) rmSync(join(homedir(), 'Library/Caches', d), { recursive: true, force: true });
}

const edit = (f, a, b) => {
  const s = readFileSync(f, 'utf8');
  const n = s.replace(a, b);
  if (n === s) throw new Error('Приманка не подготовлена');
  writeFileSync(f, n);
};
try {
  await build();
  await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
  clean();
  const no = { version: '0.1.0', asked: false };
  const zip = 'Yakor-0.2.0-universal.zip';
  const results = [];
  const cases = [
    ['подписи описания нет', { want: no, prepare: ({ yml }) => edit(yml, /^yakorSignature.*\n/m, '') }],
    [
      'описание подписано чужим ключом',
      { want: no, prepare: ({ yml }) => signFile(yml, foreign.secret, [foreign.open]) },
    ],
    [
      'старая сборка под новым номером',
      { want: no, prepare: ({ yml }) => edit(yml, 'version: 0.2.0', 'version: 0.3.0') },
    ],
    ['битый архив', { want: { ...no, asked: true }, prepare: ({ feed }) => { const f = join(feed, zip); const b = readFileSync(f); b[b.length >> 1] ^= 1; writeFileSync(f, b); } }], // prettier-ignore
    [
      'чужая подпись Apple',
      {
        want: { ...no, asked: true },
        prepare: ({ yml, feed }) => {
          const t = join(root, 'run/alien');
          sh('ditto', '-x', '-k', join(feed, zip), t);
          sh('codesign', '--force', '--deep', '-s', '-', join(t, 'Yakor.app'));
          rmSync(join(feed, zip));
          sh('ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', join(t, 'Yakor.app'), join(feed, zip));
          const b = readFileSync(join(feed, zip));
          const sha = sh(
            '/bin/sh',
            '-c',
            'openssl dgst -sha512 -binary "$1" | base64 | tr -d "\\n"',
            'x',
            join(feed, zip),
          );
          writeFileSync(
            yml,
            readFileSync(yml, 'utf8')
              .replace(/sha512: .+/g, `sha512: ${sha}`)
              .replace(/size: \d+/g, `size: ${b.length}`),
          );
          signFile(yml, ours.secret, [ours.open]);
        },
      },
    ],
    ['настоящий выпуск', { want: { version: '0.2.0', asked: true } }],
  ];
  if (process.arch === 'arm64') {
    const rosetta = spawnSync('arch', ['-x86_64', '/usr/bin/true']).status === 0;
    if (rosetta) cases.push(['настоящий выпуск на Intel', { intel: true, want: { version: '0.2.0', asked: true } }]);
    else console.log('Intel не проверен: нет Rosetta, softwareupdate --install-rosetta');
  }
  const only = process.argv[2];
  for (const [name, o] of cases) if (!only || name.includes(only)) results.push(await attempt(name, o));
  process.exitCode = results.length && results.every(Boolean) ? 0 : 1;
} finally {
  server.close();
  rmSync(root, { recursive: true, force: true });
}
