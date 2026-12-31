// Выпуск с Mac автора: проверки → сборка и нотаризация → проверка приложения → подпись описания → черновик на GitHub.
//   npm run release            только собрать и проверить, наружу уходит лишь сборка на нотаризацию Apple
//   npm run release -- draft   ещё и положить черновик выпуска на GitHub. Публикует человек, после npm run trial
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { UPDATE_KEYS } from '../src/shared/update-keys.ts';
import { archs, problems } from './app-check.mjs';
import { pack } from './app.mjs';

const run = (bin, ...a) => execFileSync(bin, a, { stdio: 'inherit' });
const out = (bin, ...a) => execFileSync(bin, a, { encoding: 'utf8' }).trim();
const stop = (why) => {
  throw new Error(`Выпуск остановлен: ${why}`);
};
if (process.env.YAKOR_TRIAL_KEYS) stop('задана переменная пробных ключей YAKOR_TRIAL_KEYS');
if (UPDATE_KEYS.length < 2) stop('нет ключей обновлений, создайте их: npm run release:keys');
if (!process.env.APPLE_KEYCHAIN_PROFILE) stop('не задан профиль нотаризации APPLE_KEYCHAIN_PROFILE');
if (out('git', 'status', '--porcelain')) stop('есть незакоммиченные изменения');
const draft = process.argv[2] === 'draft';
if (draft && out('git', 'rev-parse', 'HEAD') !== out('git', 'rev-parse', '@{u}'))
  stop('последний коммит не отправлен на GitHub');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
// Приложение показывает из описания выпуска только пункты списка.
const news = `docs/releases/${version}.md`;
const text = existsSync(news) ? readFileSync(news, 'utf8') : '';
for (const lang of ['en', 'ru'])
  if (!new RegExp(`^## ${lang}\\n(?:(?!## ).*\\n)*?- `, 'm').test(text))
    stop(`нет списка «Что нового» под заголовком «## ${lang}» в ${news}`);
// Ровно то, что записано в package-lock.json: изменённый на диске пакет Git не покажет.
run('npm', 'ci');
run('npm', 'run', 'check');
run('npm', 'run', 'leaks');
pack({ extra: ['-c.mac.notarize=true'] });
const app = 'release/mac-universal/Yakor.app';
if (archs(app).join() !== 'arm64,x64') stop(`приложение собрано не для всех Mac: ${archs(app).join()}`);
const bad = await problems(app);
if (bad.length) stop(`приложение не готово:\n  ${bad.join('\n  ')}`);
run('spctl', '-a', '-vv', app);
run('xcrun', 'stapler', 'validate', app);
run(process.execPath, 'scripts/release-sign.mjs', 'sign', 'release/latest-mac.yml');
// Копия без версии в имени: на неё ведёт постоянная ссылка с сайта. Обновления её не видят.
copyFileSync(`release/Yakor-${version}-universal.dmg`, 'release/Yakor.dmg');
const files = [
  `release/Yakor-${version}-universal.zip`,
  `release/Yakor-${version}-universal.dmg`,
  'release/Yakor.dmg',
  'release/latest-mac.yml',
];
if (draft)
  run(
    'gh',
    'release',
    'create',
    `v${version}`,
    '--draft',
    '--target',
    out('git', 'rev-parse', 'HEAD'),
    '--title',
    version,
    '--notes-file',
    news,
    ...files,
  );
else console.log(`Собрано и проверено, на GitHub ничего не отправлено:\n  ${files.join('\n  ')}`);
