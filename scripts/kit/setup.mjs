// Включает в этой копии репозитория проверку на утечки и имя с почтой, которые можно показывать.  node scripts/kit/setup.mjs [--closed]
//   --closed   проект закрытый: в нём можно называть свои продукты и компании
// Хуки вместе с самой проверкой лежат в .git/hooks: так они работают в любой ветке, даже где набора нет,
// и не запускают код из чужой ветки. После обновления набора `product-kit copy` кладёт туда новую версию.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownWords } from './leaks.mjs';

const HOOKS = { 'pre-commit': '', 'pre-merge-commit': '', 'commit-msg': ' --message "$1"', 'pre-push': ' --push "$2"' };
const out = (bin, ...a) => execFileSync(bin, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const config = (...a) => { try { return out('git', 'config', ...a); } catch { return ''; } };
process.on('uncaughtException', (e) => { console.error(`Не настроено: ${String(e.message).split('\n')[0]}`); process.exit(1); });
process.chdir(out('git', 'rev-parse', '--show-toplevel'));
const git = resolve(out('git', 'rev-parse', '--git-common-dir')), hooks = join(git, 'hooks');

const other = config('core.hooksPath');
if (other) throw new Error(`хуки git уже лежат в ${other}: перенесите их и уберите core.hooksPath`);
for (const h of Object.keys(HOOKS)) if (existsSync(join(hooks, h)) && !readFileSync(join(hooks, h), 'utf8').includes('/leaks.mjs"')) throw new Error(`в .git/hooks уже есть свой ${h}: перенесите его`);
if (process.argv.includes('--closed')) {
  const list = join(git, 'info/private-words');
  if (!existsSync(list)) {
    mkdirSync(dirname(list), { recursive: true });
    writeFileSync(list, `# Проект закрытый: общий список названий здесь не действует. Откроете код — удалите этот файл.\n${userInfo().username}\n`);
  }
}
/** Имя из личного списка в открытом коде не пройдёт: ставим логин GitHub. Список уже на месте, поэтому это после `--closed`. */
const github = (what) => { try { return out('gh', 'api', 'user', '--jq', what); } catch { throw new Error('не узнал логин GitHub: войдите командой gh auth login или задайте git config user.name и user.email'); } };
if (!/@users\.noreply\.github\.com$/.test(config('user.email'))) {
  out('git', 'config', 'user.email', github('"\\(.id)+\\(.login)@users.noreply.github.com"'));
  console.log('Почта коммитов: адрес noreply из GitHub, только для этого проекта');
}
let words = [];
try { words = ownWords(); } catch { /* о пустом списке скажет сама проверка */ }
if (words.some((w) => w.test(config('user.name')))) {
  out('git', 'config', 'user.name', github('.login'));
  console.log('Имя автора: логин GitHub, только для этого проекта');
}
mkdirSync(hooks, { recursive: true });
copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'leaks.mjs'), join(hooks, 'leaks.mjs'));
for (const [h, args] of Object.entries(HOOKS)) {
  writeFileSync(join(hooks, h), `#!/bin/sh\n# Нет node: действия нет. Непроверенное не пропускаем.\nPATH="$PATH:/opt/homebrew/bin:/usr/local/bin"\nexec node "$(dirname "$0")/leaks.mjs"${args}\n`);
  // Хук без права на запуск git молча пропускает.
  chmodSync(join(hooks, h), 0o755);
}
console.log('Проверка на утечки включена: перед коммитом, слиянием и отправкой');
