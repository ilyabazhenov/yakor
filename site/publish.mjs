// Публикация сайта с Mac автора: сборка уходит коммитом в ветку gh-pages, GitHub Pages показывает её.  npm run site:publish
// Без слова `push` только собирает и проверяет:  npm run site:publish -- push
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { inDir, ownWords } from '../scripts/kit/leaks.mjs';
import { buildSite } from './build.mjs';
import { DOWNLOAD, HOST, RELEASED, root } from './parts.mjs';

process.chdir(root);
const BRANCH = 'gh-pages';
const git = (args, env = {}) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const stop = (why) => {
  throw new Error(`Сайт не опубликован: ${why}`);
};

const out = join(root, 'dist-site');
console.log(`Страниц: ${buildSite(out)}`);
const found = inDir(out, ownWords(), { binaries: true });
if (found.length) stop(`лишнее в сборке:\n  ${found.map(([where, what]) => `${where}: ${what}`).join('\n  ')}`);
// Проверка перед отправкой не пускает незнакомые двоичные файлы. Снимки уже просмотрены в main, шрифты взяты из пакета.
const known = JSON.parse(readFileSync('scripts/leaks-allowed.json', 'utf8'));
const allowed = {};
for (const f of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || /\.(html|css|js|svg|xml|txt)$/.test(f.name)) continue;
  const name = relative(out, join(f.parentPath, f.name));
  allowed[name] = createHash('sha256')
    .update(readFileSync(join(out, name)))
    .digest('hex');
  if (!/^fonts\/[\w-]+\.woff2$/.test(name) && known[`site/${name}`] !== allowed[name])
    stop(`${name} нет среди просмотренных снимков`);
}
if (process.argv[2] !== 'push') {
  console.log('Собрано и проверено, на GitHub ничего не отправлено');
  process.exit();
}

if (git(['status', '--porcelain'])) stop('есть незакоммиченные изменения');
git(['fetch', '--quiet', 'origin']);
if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'origin/main'])) stop('эта версия ещё не в main на GitHub');
// С выпуском кнопка «Скачать» есть на главной: без файла она ведёт в никуда. А забытое «Скоро» прячет готовый выпуск.
const { ok, status } = await fetch(DOWNLOAD, { method: 'HEAD' });
if (!ok && (RELEASED || status !== 404)) stop(`нет файла ${DOWNLOAD}, ответ ${status}`);
if (ok && !RELEASED) stop('выпуск уже есть, поставьте RELEASED = true в site/parts.mjs');

const tmp = mkdtempSync(join(tmpdir(), 'yakor-site-'));
try {
  const env = { GIT_INDEX_FILE: join(tmp, 'index') };
  git(['--work-tree=dist-site', 'add', '--all', '--force', '.'], env);
  // Без .nojekyll GitHub прогнал бы страницы через свой генератор, а без CNAME публикация сбросила бы свой домен.
  for (const [file, body] of [
    ['.nojekyll', ''],
    ['CNAME', `${new URL(HOST).host}\n`],
    ['scripts/leaks-allowed.json', `${JSON.stringify(allowed, null, 2)}\n`],
  ]) {
    const at = join(tmp, 'file');
    writeFileSync(at, body);
    git(
      ['update-index', '--add', '--cacheinfo', `100644,${git(['hash-object', '-w', '--no-filters', at])},${file}`],
      env,
    );
  }
  const tree = git(['write-tree'], env);
  let last = '';
  try {
    last = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${BRANCH}`]);
  } catch {
    // Первая публикация: ветки ещё нет.
  }
  if (last && git(['rev-parse', `${last}^{tree}`]) === tree) console.log('На сайте уже эта версия');
  else {
    const commit = git([
      'commit-tree',
      tree,
      ...(last ? ['-p', last] : []),
      '-m',
      `Site from ${git(['rev-parse', '--short', 'HEAD'])}`,
    ]);
    execFileSync('git', ['push', 'origin', `${commit}:refs/heads/${BRANCH}`], {
      stdio: 'inherit',
    });
    console.log('Отправлено. GitHub обновит сайт за пару минут');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
