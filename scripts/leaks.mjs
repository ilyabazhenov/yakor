// Проверка на утечки: ключи, сертификаты, токены, пароли, личные данные, названия компаний.
//   leaks.mjs                  то, что готово к коммиту, и почта автора
//   leaks.mjs --message <файл> текст коммита
//   leaks.mjs --push           всё, что уходит на сервер (строки git pre-push на входе)
//   leaks.mjs --history        вся история
//   leaks.mjs --dir <папка>    готовая сборка
// Печатаем вид и место, само значение никогда.
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';

/** Метка в строке с заведомо выдуманным значением. Сертификаты и ключи она не пропускает. */
const OK = 'leak-ok';
/** Двоичные файлы, которые человек посмотрел глазами: путь и SHA-256. */
const ALLOWED = 'scripts/leaks-allowed.json';

const HARD = [
  ['сертификат', /-----BEGIN (?:TRUSTED |X509 )?CERTIFICAT[E]-----|-----BEGIN PKCS[7]-----/],
  ['сертификат без заголовка', /(?<![A-Za-z0-9+/])MI[IEG][A-Za-z0-9+/]{120,}/],
  ['закрытый ключ', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KE[Y](?: BLOCK)?-----/],
];
const TOKENS = [
  ['ключ OpenAI или Anthropic', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['токен GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,})/],
  ['токен GitLab', /\bglpat-[\w-]{20,}/],
  ['токен Bitbucket или Atlassian', /\bATATT[\w=-]{40,}|\bATBB[A-Za-z0-9]{24,}|\bATCTT[\w=-]{40,}/],
  ['токен npm', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['ключ AWS', /\bA[KS]IA[0-9A-Z]{16}\b/],
  ['ключ Google', /\b(?:AIza[0-9A-Za-z_-]{35}|GOCSPX-[A-Za-z0-9_-]{28}|ya29\.[\w-]{30,})/],
  ['токен Slack', /\bxox[abprs]-[A-Za-z0-9-]{20,}|\bxapp-\d-[\w-]{20,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w{16,}/],
  ['токен Telegram', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/],
  ['токен Яндекса', /\by[0-3]_[\w-]{40,}/],
  ['токен JWT', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/],
  ['пароль в адресе', /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"'`$<{]{1,80}:[^\s@/"'`${}<>]{4,120}@[\w.-]+/i],
];
const SOFT = [
  ['токен в заголовке', /\b(?:Bearer|Basic)\s+(?=[\w+/=.-]*\d)[\w+/=.-]{20,}/],
  ['внутренний адрес', /(?<![\w.-])(?:[\w-]+\.)+(?:corp|intra|intranet|lan|internal)(?![\w.-]*\()\b(?!\s*[=(:]\s*[{(=])/i],
  ['внутренний адрес', /(?<![\w.-]|[A-Za-z]\/)(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\w-]|\.\d)/],
  ['личный путь', /[/\\](?:Users|home)[/\\]+(?!(?:you|me|user|name|runner|Shared)\b)[A-Za-z0-9][\w.-]*/],
];
const NAMED = /(?:password|passwd|pwd|пароль|secret|token|api_?key|private_?key|access_?key)[A-Za-z0-9_]{0,20}["'`]?(?:\s*:\s*\w{1,20}\??(?=\s*=)|\s+string(?=\s*=))?\s*(?::=|=|:)\s*(["'`]?)([^\s"'`,;]{8,})\1/giu;
const DUMMY = /example|fake|dummy|placeholder|redacted|change[-_]?me|your[-_]|xxxx|\*\*\*|\$[{(]|\{\{|\(\)|^\$[A-Za-z_]\w*$|^<.*>$|^process\.|^[a-z]+\d{0,2}(?:-[a-z]+\d{0,2})+$/i;
/** Здесь значения пишут без кавычек; в коде без кавычек стоит имя переменной. */
const BARE = /(^|\/)\.(env[^/]*|npmrc)$|\.(env|ya?ml|toml|ini|conf|cfg|properties|sh|md|txt)$/i;
const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g;
const NOBODY = /^(git|noreply|no-reply)@|@(users\.noreply\.github\.com|(.*\.)?example\.(com|org|net)|.*\.(test|example|invalid|local|png|svg|icns|css|js|ts|mjs))$/i;
const SERVICE = /@users\.noreply\.github\.com$|^noreply@(github|anthropic)\.com$/i;
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$|sample$)[^/]+)?|\.envrc|\.netrc|\.pgpass|\.git-credentials|credentials[^/]*\.json|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|cer|crt|der|p12|pfx|p7b|p7c|p8|key|jks|keystore|bks|csr|keychain(-db)?|mobileprovision|provisionprofile))$/i;
/** Почта авторов библиотек и длинные суммы здесь обычное дело. */
const NOISY = /(^|\/)package-lock\.json$|\.svg$/;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const git = (args, input) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { maxBuffer: 1 << 30, input, stdio: ['pipe', 'pipe', 'pipe'] });
const names = (b) => b.toString('utf8').split('\0').filter(Boolean);
const lines = (b) => b.toString('utf8').split('\n').filter(Boolean);
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Список лежит вне репозитория: он сам личный. «Мой продукт» найдёт и `мой-продукт`, и `МойПродукт`. */
export function parseWords(text, user = '') {
  const words = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('path:'));
  const out = words.map((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.split(/[\s_-]+/).map(esc).join('[\\s_-]*')}`, 'iu'));
  if (user) out.push(new RegExp(`[/\\\\](?:Users|home)[/\\\\]+${esc(user)}(?![\\w-])`, 'i'));
  return out;
}

/** Виды утечек в одной строке. */
export function inLine(line, words = [], file = '') {
  const out = new Set(HARD.filter(([, re]) => re.test(line)).map(([k]) => k));
  if (line.includes(OK)) return [...out];
  for (const [k, re] of TOKENS) if (re.test(line)) out.add(k);
  if (words.some((w) => w.test(line))) out.add('личное слово или путь');
  if (NOISY.test(file)) return [...out];
  for (const [k, re] of SOFT) if (re.test(line)) out.add(k);
  for (const m of line.matchAll(EMAIL)) if (!NOBODY.test(m[0]) && !/:\/\/[^\s/@?#]*$/.test(line.slice(0, m.index))) out.add('почта');
  for (const m of line.matchAll(NAMED)) if (/\d/.test(m[2]) && /[A-Za-z]/.test(m[2]) && !DUMMY.test(m[2]) && (m[1] || BARE.test(file))) out.add('пароль или ключ в значении');
  return [...out];
}

/** Текст файла или `null`, если он двоичный. UTF-16 для git двоичный, а для нас нет. */
export function textOf(b) {
  if (!b.includes(0)) return b.toString('utf8');
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le');
  if (b[0] === 0xfe && b[1] === 0xff) return Buffer.from(b.subarray(0, b.length & ~1)).swap16().toString('utf16le');
  return null;
}

/** Сертификаты и ключи по содержимому: расширение ничего не значит. */
export function cryptoIn(b) {
  if (b.length > 4 && b.readUInt32BE(0) === 0xfeedfeed) return 'хранилище ключей Java';
  for (let i = b.indexOf(Buffer.from([0x30, 0x82])); i !== -1 && i < b.length - 64; i = b.indexOf(Buffer.from([0x30, 0x82]), i + 1)) {
    const size = b.readUInt16BE(i + 2) + 4;
    if (size < 128 || i + size > b.length) continue;
    const part = b.subarray(i, i + size);
    // Внутри PKCS#12 и PKCS#8 после длины стоит номер версии, у сертификата ещё одна последовательность.
    if (part[4] === 0x02 && part[5] === 0x01 && i === 0) return 'закрытый ключ';
    if (part[4] !== 0x30) continue;
    try { new X509Certificate(part); return 'сертификат'; } catch { /* просто похожие байты */ }
  }
  return null;
}

/** Все находки в одном файле: `[место, вид]`. */
export function inFile(name, body, words, allowed = {}) {
  const found = [];
  if (SECRET_FILE.test(name)) found.push([name, 'файл с ключами или сертификатами']);
  // Само имя не печатаем: в нём может быть ключ.
  for (const k of inLine(name, words, name)) found.push([`имя файла в ${name.split('/').slice(0, -1).join('/') || 'корне'}`, k]);
  const bin = cryptoIn(body);
  if (bin) found.push([name, bin]);
  const text = textOf(body);
  if (text !== null) text.split(/\r?\n/).forEach((l, i) => { for (const k of inLine(l, words, name)) found.push([`${name}:${i + 1}`, k]); });
  else {
    const raw = body.toString('latin1');
    for (const [k, re] of [...HARD, ...TOKENS]) if (re.test(raw)) found.push([name, `${k} внутри`]);
    if (words.some((w) => w.test(body.toString('utf8')))) found.push([name, 'личное слово или путь внутри']);
    if (allowed[name] !== sha(body)) found.push([name, `неизвестный двоичный файл, посмотрите его и внесите в ${ALLOWED}`]);
  }
  return found;
}

const allowedNow = (read) => { try { return JSON.parse(read()); } catch { return {}; } };

function staged(words) {
  const allowed = allowedNow(() => git(['show', `:${ALLOWED}`]).toString());
  const found = names(git(['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d', '-z'])).flatMap((f) => inFile(f, git(['show', `:${f}`]), words, allowed));
  for (const [v, who] of [['GIT_AUTHOR_IDENT', 'автор'], ['GIT_COMMITTER_IDENT', 'отправитель']]) if (!SERVICE.test(/<([^>]*)>/.exec(git(['var', v]).toString())?.[1] ?? '')) found.push([`${who} коммита`, 'личная почта, нужен адрес noreply из GitHub']);
  return found;
}
/** Коммиты: текст, почта и каждая версия каждого файла. */
function commits(range, words) {
  const found = [];
  const shas = lines(git(['rev-list', '--stdin'], range.join('\n')));
  const seen = new Set();
  for (const c of shas) {
    const at = c.slice(0, 7), [author, committer, ...text] = git(['show', '-s', '--format=%ae%n%ce%n%B', c]).toString().split('\n');
    for (const mail of new Set([author, committer])) if (!SERVICE.test(mail)) found.push([`коммит ${at}`, 'личная почта автора']);
    text.forEach((l, i) => { for (const k of inLine(l, words, 'message.txt')) found.push([`текст коммита ${at}, строка ${i + 1}`, k]); });
    const allowed = allowedNow(() => git(['show', `${c}:${ALLOWED}`]).toString());
    for (const row of names(git(['ls-tree', '-r', '-z', c]))) {
      const [meta, name] = row.split('\t'), [, type, id] = meta.split(' ');
      if (type !== 'blob' || seen.has(`${id} ${name}`)) continue;
      seen.add(`${id} ${name}`);
      for (const [where, k] of inFile(name, git(['cat-file', 'blob', id]), words, allowed)) found.push([`${at} ${where}`, k]);
    }
  }
  return found;
}
function push(words) {
  const refs = lines(readFileSync(0)).map((l) => l.split(' '));
  const found = refs.flatMap(([local, , remote]) => [local, remote].flatMap((r) => inLine(r, words, 'ref.txt').map((k) => ['имя ветки', k])));
  const out = refs.map(([, id]) => id).filter((id) => !/^0+$/.test(id));
  // Метка с описанием несёт свой текст, `rev-list` его не показывает.
  for (const id of out) if (git(['cat-file', '-t', id]).toString().trim() === 'tag') git(['cat-file', 'tag', id]).toString().split('\n').forEach((l) => { for (const k of inLine(l.replace(/^tagger .*<(.*)>.*/, '$1').replace(/^\S+@users\.noreply\.github\.com$/, ''), words, 'tag.txt')) found.push(['текст метки', k]); });
  return out.length ? [...found, ...commits([...out, '--not', '--remotes'], words)] : found;
}
/** Готовая сборка. В самом Electron вшиты публичные сертификаты, поэтому `skip` убирает его папки. */
export function inDir(dir, words, { skip = () => false, binaries = false } = {}) {
  const found = [];
  const walk = (d) => { for (const n of readdirSync(d)) {
    const p = join(d, n), rel = relative(dir, p), s = lstatSync(p);
    if (s.isSymbolicLink() || skip(rel)) continue;
    if (s.isDirectory()) { walk(p); continue; }
    if (/\.map$/.test(n)) found.push([rel, 'карта кода']);
    const body = readFileSync(p);
    found.push(...inFile(rel, body, words, binaries ? { [rel]: sha(body) } : {}));
  } };
  walk(dir);
  return found;
}

/** Свой список названий. Нет списка: проверка не проходит, а не молчит. */
export function ownWords() {
  if (process.env.GITHUB_ACTIONS === 'true') { console.log('Список названий компаний на GitHub не хранится, эта часть пропущена.'); return parseWords(''); }
  const list = join(resolve(git(['rev-parse', '--git-common-dir']).toString().trim()), 'info', 'private-words');
  const text = existsSync(list) ? readFileSync(list, 'utf8') : '';
  if (!text.split('\n').some((l) => l.trim() && !l.startsWith('#'))) throw new Error('нет списка личных слов в .git/info/private-words');
  return parseWords(text, userInfo().username);
}
export function report(found) {
  if (!found.length) return 0;
  const all = [...new Set(found.map(([w, k]) => `  ${w}: ${k}`))];
  console.error(`Утечка, дальше не пускаю:\n${all.slice(0, 40).join('\n')}${all.length > 40 ? `\n  и ещё ${all.length - 40}` : ''}\nУберите значение. Настоящий ключ ещё и отзовите. Если значение выдумано, поставьте в строке метку ${OK}.`);
  return 1;
}

function main([mode, arg]) {
  process.chdir(git(['rev-parse', '--show-toplevel']).toString().trim());
  const words = ownWords();
  if (!mode) return report(staged(words));
  if (mode === '--message') {
    const text = readFileSync(arg, 'utf8').split(/^# -+ >8 -+$/m)[0];
    return report(text.split('\n').flatMap((l, i) => (l.startsWith('#') && process.env.GIT_EDITOR !== ':' ? [] : inLine(l, words, 'message.txt').map((k) => [`текст коммита, строка ${i + 1}`, k]))));
  }
  if (mode === '--push') return report(push(words));
  if (mode === '--history') return report(commits(['--all'], words));
  if (mode === '--dir') return report(inDir(resolve(arg), words, { binaries: true }));
  throw new Error(`неизвестный режим ${basename(mode)}`);
}
if (process.argv[1] && existsSync(process.argv[1]) && import.meta.filename === realpathSync(process.argv[1])) {
  // Ошибку целиком не печатаем: Node добавляет к ней начало прочитанного файла.
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(`Проверка на утечки не выполнена, дальше не пускаю: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; }
}
