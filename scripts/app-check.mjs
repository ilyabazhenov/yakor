// Готовый Yakor: общая проверка из scripts/kit и то, что у Yakor строже.  node scripts/app-check.mjs [путь/Yakor.app]
import { extractAll } from '@electron/asar';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { problems as common } from './kit/app-check.mjs';
import { inDir, ownWords } from './kit/leaks.mjs';

/** Языки, на которые Yakor переведён: лишняя папка предложила бы в настройках macOS язык, которого нет. */
const LANGUAGES = /^(ru|en|en_GB|zh_CN|es|es_419|pt_BR|fr|de)\.lproj$/;

/** Куда ложится сборка для процессора этого Mac. */
export const LOCAL = `release/${process.arch === 'arm64' ? 'mac-arm64' : 'mac'}/Yakor.app`;
/** Архитектуры программы в именах Node: `arm64`, `x64`. */
export const archs = (app) =>
  execFileSync('lipo', ['-archs', join(app, 'Contents/MacOS/Yakor')], { encoding: 'utf8' })
    .trim()
    .split(' ')
    .map((a) => (a === 'x86_64' ? 'x64' : a))
    .sort();

/**
 * Только правила Yakor. Общая проверка терпит в собранном коде почту, личные пути и внутренние адреса без схемы:
 * в чужих библиотеках они обычное дело. В Yakor их нет, поэтому здесь те же правила, что для исходников.
 */
export function strict(app, words) {
  const res = join(app, 'Contents/Resources');
  const bad = readdirSync(res)
    .filter((f) => f.endsWith('.lproj') && !LANGUAGES.test(f))
    .map((f) => `лишний язык: ${f}`);
  if (!existsSync(join(res, 'LICENSES.yakor.txt'))) bad.push('нет лицензий: LICENSES.yakor.txt');
  const inside = mkdtempSync(join(tmpdir(), 'yakor-check-'));
  try {
    extractAll(join(res, 'app.asar'), inside);
    const found = [
      ...inDir(inside, words, { binaries: true }),
      ...inDir(res, words, { binaries: true, skip: (f) => !f.endsWith('.yml') }),
    ];
    bad.push(...found.map(([where, what]) => `${where}: ${what}`));
  } finally {
    rmSync(inside, { recursive: true, force: true });
  }
  return bad;
}
export const problems = async (app) => [...new Set([...(await common(app)), ...strict(app, ownWords())])];

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  fileURLToPath(import.meta.url) === realpathSync(process.argv[1])
) {
  const bad = await problems(process.argv[2] ?? LOCAL);
  console.log(
    bad.length
      ? `Приложение не готово:\n  ${bad.join('\n  ')}`
      : 'Приложение в порядке: состав, защита, подпись и права',
  );
  process.exitCode = bad.length ? 1 : 0;
}
