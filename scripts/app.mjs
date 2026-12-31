// Сборка приложения для этого Mac: подписана, но не отправлена в Apple и никуда не выложена.  npm run app
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { LOCAL, problems } from './app-check.mjs';

/** Чья подпись, знает только этот Mac: git config yakor.identity <отпечаток сертификата Developer ID>. */
export function identity() {
  try {
    return execFileSync('git', ['config', 'yakor.identity'], { encoding: 'utf8' }).trim();
  } catch {
    throw new Error('Не выбран сертификат подписи: git config yakor.identity <отпечаток Developer ID>');
  }
}
export function pack({ out = 'release', extra = [], env = {} } = {}) {
  execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit', env: { ...process.env, ...env } });
  rmSync(out, { recursive: true, force: true });
  execFileSync(
    'node_modules/.bin/electron-builder',
    [
      '--mac',
      '--publish',
      'never',
      `-c.directories.output=${out}`,
      `-c.mac.identity=${identity()}`,
      '-c.mac.notarize=false',
      ...extra,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
}
if (process.argv[1].endsWith('scripts/app.mjs')) {
  // Только под свой процессор: так быстрее. Для всех Mac собирает выпуск.
  pack({ extra: ['--dir', `--${process.arch}`, '-c.mac.timestamp=none'] });
  const bad = await problems(LOCAL);
  if (bad.length) throw new Error(`Приложение не готово:\n  ${bad.join('\n  ')}`);
  console.log(`Готово: ${LOCAL}`);
}
