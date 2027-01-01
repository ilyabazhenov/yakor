// Проверка на утечки: ключи, сертификаты, токены, пароли, личные данные, названия компаний.
//   leaks.mjs                  то, что готово к коммиту, и почта автора
//   leaks.mjs --message <файл> текст коммита
//   leaks.mjs --push <адрес>   всё, чего на этом сервере ещё нет (строки git pre-push на входе)
//   leaks.mjs --history        вся история, и по своему списку названий, и по общему: так проверяют перед открытием кода
//   leaks.mjs --dir <папка>    готовая сборка
// Печатаем вид и место, само значение никогда.
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Метка в строке с заведомо выдуманным значением. Сертификаты и ключи она не пропускает. */
const OK = 'leak-ok';
/** Двоичные файлы, которые человек посмотрел глазами: путь и SHA-256. */
const ALLOWED = 'scripts/leaks-allowed.json';

const HARD = [
  ['сертификат', /-----BEGIN (?:TRUSTED |X509 )?CERTIFICAT[E]-----|-----BEGIN PKCS[7]-----/],
  // В сумме sha512 из package-lock.json такое начало бывает случайно.
  ['закрытый ключ без заголовка', /(?<![A-Za-z0-9+/]|sha\d{3}-)(?:M(?:C4|E[cY])CAQAwBQYDK2V[uvwx]|MH[cQ]CAQEEI|MI[GH][A-Za-z0-9+/]AgE[AB][A-Za-z0-9+/]{40}|MII[A-Za-z0-9+/]{3}IBA[ADz][A-Za-z0-9+/]{40}|b3BlbnNzaC1rZXktdjE[A])/],
  // Открытые ключи начинаются почти так же, но они не тайна.
  ['сертификат без заголовка', /(?<![A-Za-z0-9+/]|sha\d{3}-)(?!MI[A-Za-z0-9+/]{2,6}(?:ANBgkqhkiG9w0BAQEFAAO|MA0GCSqGSIb3DQEBAQUAA4)|MIGbMBAG|MIIB(?:Cg|ig)KCA|MIICCgKCA)MI[IEG][A-Za-z0-9+/]{60,}/],
  ['закрытый ключ', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KE[Y](?: BLOCK)?-----/],
];
/**
 * В собранном коде и программах заголовок ключа часто стоит сам по себе: библиотека его ищет или пишет. Там ключ — это
 * заголовок, за которым сразу идёт тело. Тело отдельной строкой находит правило «без заголовка».
 */
const BUILT = HARD.map(([k, re]) => (k === 'закрытый ключ' ? [k, new RegExp(`${re.source}(?:\\s|\\\\[nr]|["'\`+,]|(?:Proc-Type|DEK-Info)[^\\n\\\\]*){0,20}[A-Za-z0-9+/]{40}`)] : [k, re]));
const TOKENS = [
  ['ключ OpenAI или Anthropic', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['токен GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,})/],
  ['токен GitLab', /\bglpat-[\w-]{20,}/],
  ['токен Bitbucket или Atlassian', /\bATATT[\w=-]{40,}|\bATBB[A-Za-z0-9]{24,}|\bATCTT[\w=-]{40,}/],
  ['токен npm', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['ключ AWS', /\bA[KS]IA[0-9A-Z]{16}\b/],
  ['ключ Google', /\b(?:AIza[0-9A-Za-z_-]{35}|GOCSPX-[A-Za-z0-9_-]{28}|ya29\.[\w-]{30,})/],
  ['токен Slack', /\bxox[abprs]-[A-Za-z0-9-]{20,}|\bxapp-\d-[\w-]{20,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w{16,}/],
  ['ключ Stripe', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  // В нём одни буквы, поэтому общее правило для паролей примет его за выдуманный.
  ['пароль приложения Apple', /(?:password|пароль)["'`]?\s*(?::=|[=:\s])\s*["'`]?(?!xxxx-|abcd-efgh-)[a-z]{4}(?:-[a-z]{4}){3}(?![\w-])/i],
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
/** Сюда же попадает то, что сборщик подставил из окружения: в исходниках этого не было. */
const SOFT_BUILT = [SOFT[0], ['внутренний адрес', /:\/\/(?!metadata\.google\.)(?:[\w-]+\.)+(?:corp|intra|intranet|lan|internal)(?![\w.-])/i]];
const NAMED = /(?:password|passwd|pwd|пароль|secret|token|api_?key|private_?key|signing_?key|access_?key)[A-Za-z0-9_]{0,20}["'`]?(?:\s*:\s*\w{1,20}\??(?=\s*=)|\s+string(?=\s*=))?\s*(?::=|=|:)\s*(["'`]?)([^\s"'`,;]{8,})\1/giu;
const DUMMY = /example|fake|dummy|placeholder|redacted|change[-_]?me|your[-_]|xxxx|\*\*\*|\$[{(]|\{\{|\(\)|^\$[A-Za-z_]\w*$|^<.*>$|^process\.|^[a-z]+\d{0,2}(?:-[a-z]+\d{0,2})+$/i;
/** Здесь значения пишут без кавычек; в коде без кавычек стоит имя переменной. */
const BARE = /(^|\/)\.(env[^/]*|npmrc)$|\.(env|ya?ml|toml|ini|conf|cfg|properties|sh|md|txt)$/i;
const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g;
const NOBODY = /^(git|noreply|no-reply)@|@(users\.noreply\.github\.com|(.*\.)?example\.(com|org|net)|.*\.(test|example|invalid|local|png|svg|icns|css|js|ts|mjs))$/i;
const SERVICE = /@users\.noreply\.github\.com$|^noreply@(github|anthropic)\.com$/i;
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$|sample$)[^/]+)?|\.envrc|\.netrc|\.pgpass|\.git-credentials|credentials[^/]*\.json|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|cer|crt|der|p12|pfx|p7b|p7c|p8|key|jks|keystore|bks|csr|keychain(-db)?|mobileprovision|provisionprofile))$/i;
/** Почта авторов библиотек и длинные суммы здесь обычное дело. А адрес внутреннего сервера пакетов в lock-файле утечка. */
const LOCK = /(^|\/)package-lock\.json$/, NOISY = /\.svg$/;
/** Начало закрытого ключа Ed25519, X25519 и EC в двоичном виде. */
const SHORT_KEYS = ['020100300506032b65', '020100301306072a8648ce3d0201', '020100301006072a8648ce3d0201', '020100300d06092a864886f70d010101'].map((h) => Buffer.from(h, 'hex'));

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const git = (args, input) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { maxBuffer: 1 << 30, input, stdio: ['pipe', 'pipe', 'pipe'] });
const names = (b) => b.toString('utf8').split('\0').filter(Boolean);
const lines = (b) => b.toString('utf8').split('\n').filter(Boolean);
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Список лежит вне репозитория: он сам личный. «Мой продукт» найдёт и `мой-продукт`, и `МойПродукт`. */
export function parseWords(text, user = '') {
  const words = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('path:')).map((w) => w.split(/[\s_-]+/).filter(Boolean));
  const big = (w) => (/^\p{Lu}{2,}$/u.test(w) ? `(?:${esc(w)}|${esc(w[0] + w.slice(1).toLowerCase())})` : esc(w[0].toUpperCase() + w.slice(1)));
  const out = words.flatMap((w) => [
    new RegExp(`(?<![\\p{L}\\p{N}])${w.map(esc).join('[\\s_-]*')}`, 'iu'),
    // Внутри слитного имени: `isМойПродукт`.
    new RegExp(`(?<=[\\p{Ll}\\p{N}])${w.map(big).join('[\\s_-]*')}`, 'u'),
  ]);
  if (user) out.push(new RegExp(`[/\\\\](?:Users|home)[/\\\\]+${esc(user)}(?![\\w-])`, 'i'));
  return out;
}

const valued = (s, bare = false) => [...s.matchAll(NAMED)].some((m) => /\d/.test(m[2]) && /[A-Za-z]/.test(m[2]) && !DUMMY.test(m[2]) && (m[1] || bare));

/** Сборщик пишет кириллицу как `\\u0410`: возвращаем буквы, иначе названия не найти. */
const plain = (s) => (s.includes('\\') ? s.replace(/\\u\{([0-9a-f]{1,5})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (_, a, b, c) => String.fromCodePoint(parseInt(a ?? b ?? c, 16))).replace(/\\[nrt]/g, ' ') : s);

/**
 * Виды утечек в одной строке. `built` — собранный код: в чужих библиотеках почта авторов и имена, похожие
 * на внутренний адрес, обычное дело, поэтому почту не ищем, а адрес ищем только целиком, со схемой.
 */
export function inLine(line, words = [], file = '', built = false) {
  const out = new Set((built ? BUILT : HARD).filter(([, re]) => re.test(line)).map(([k]) => k));
  if (line.includes(OK)) return [...out];
  for (const [k, re] of TOKENS) if (re.test(line)) out.add(k);
  const open = plain(line);
  if (words.some((w) => w.test(line) || w.test(open))) out.add('личное слово или путь');
  if (NOISY.test(file)) return [...out];
  for (const [k, re] of built ? SOFT_BUILT : SOFT) if (re.test(line)) out.add(k);
  if (LOCK.test(file)) return [...out];
  if (!built) for (const m of line.matchAll(EMAIL)) if (!NOBODY.test(m[0]) && !/:\/\/[^\s/@?#]*$/.test(line.slice(0, m.index))) out.add('почта');
  if (valued(line, BARE.test(file))) out.add('пароль или ключ в значении');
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
  if (SHORT_KEYS.some((k) => b.includes(k))) return 'закрытый ключ';
  // Ключ EC в старом виде: версия, число по размеру кривой, сразу за ним её название.
  for (const size of [0x20, 0x30, 0x42]) {
    const head = Buffer.from([0x02, 0x01, 0x01, 0x04, size]);
    for (let i = b.indexOf(head); i !== -1; i = b.indexOf(head, i + 1)) if (b[i + 5 + size] === 0xa0 && b[i + 7 + size] === 0x06) return 'закрытый ключ';
  }
  for (let i = b.indexOf(Buffer.from([0x30, 0x82])); i !== -1 && i < b.length - 64; i = b.indexOf(Buffer.from([0x30, 0x82]), i + 1)) {
    const size = b.readUInt16BE(i + 2) + 4;
    if (size < 128 || i + size > b.length) continue;
    const part = b.subarray(i, i + size);
    // Внутри PKCS#12 и PKCS#8 после длины стоит номер версии, у сертификата ещё одна последовательность.
    if (part[4] === 0x02 && part[5] === 0x01 && (i === 0 || (part[6] === 0 && part[7] === 0x02 && part[8] === 0x82))) return 'закрытый ключ';
    if (part[4] !== 0x30) continue;
    try { new X509Certificate(part); return 'сертификат'; } catch { /* просто похожие байты */ }
  }
  return null;
}

/** Большой файл одной строкой не прочитать. Куски находят друг на друга, чтобы значение не разрезало пополам. */
function* pieces(b, size = 1 << 26) { for (let i = 0; i < b.length; i += size) yield b.subarray(Math.max(0, i - 8192), i + size); }

/** Все находки в одном файле: `[место, вид]`. `allowed` — списки просмотренных двоичных файлов. */
export function inFile(path, body, words, allowed = [], built = false) {
  const found = [], named = inLine(path, words, path, built);
  // Имя с находкой не печатаем: в нём может быть ключ.
  const name = named.length ? `файл со скрытым именем в ${path.split('/').slice(0, -1).filter((d) => !inLine(d, words).length).join('/') || 'корне'}` : path;
  if (SECRET_FILE.test(path)) found.push([name, 'файл с ключами или сертификатами']);
  for (const k of named) found.push([name, k]);
  const bin = cryptoIn(body);
  if (bin) found.push([name, bin]);
  const text = textOf(body);
  if (text !== null) text.split(/\r?\n/).forEach((l, i) => { for (const k of inLine(l, words, path, built)) found.push([`${name}:${i + 1}`, k]); });
  else {
    const inside = new Set();
    for (const part of pieces(body)) {
      const raw = part.toString('latin1'), open = plain(part.toString('utf8'));
      for (const [k, re] of [...BUILT, ...TOKENS]) if (re.test(raw)) inside.add(k);
      if (words.some((w) => w.test(open))) inside.add('личное слово или путь');
      if (valued(raw)) inside.add('пароль или ключ в значении');
    }
    for (const k of inside) found.push([name, `${k} внутри`]);
    if (!allowed.some((a) => a[path] === sha(body))) found.push([name, `неизвестный двоичный файл, посмотрите его и внесите в ${ALLOWED}`]);
  }
  return found;
}

/** Список просмотренных файлов в коммите, а с пустым именем — в том, что готово к коммиту. */
const allowedAt = (c) => { try { return JSON.parse(git(['show', `${c}:${ALLOWED}`]).toString()); } catch { return {}; } };

function staged(words) {
  const allowed = [allowedAt('')];
  const found = names(git(['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d', '-z'])).flatMap((f) => inFile(f, git(['show', `:${f}`]), words, allowed));
  for (const [v, who] of [['GIT_AUTHOR_IDENT', 'автор'], ['GIT_COMMITTER_IDENT', 'отправитель']]) {
    const [, name = '', mail = ''] = /^(.*) <([^>]*)>/.exec(git(['var', v]).toString()) ?? [];
    if (!SERVICE.test(mail)) found.push([`${who} коммита`, 'личная почта, нужен адрес noreply из GitHub']);
    if (words.some((w) => w.test(name))) found.push([`имя: ${who} коммита`, 'личное слово или путь']);
  }
  return found;
}
/** Содержимое многих файлов одним запуском git. */
function blobs(ids) {
  if (!ids.length) return [];
  const all = git(['cat-file', '--batch'], `${ids.join('\n')}\n`), out = [];
  let at = 0;
  for (const id of ids) {
    const end = all.indexOf(10, at), [, type, size] = all.subarray(at, end).toString().split(' ');
    if (type !== 'blob') throw new Error(`git не отдал файл ${id.slice(0, 7)}`);
    out.push(all.subarray(end + 1, end + 1 + Number(size)));
    at = end + 2 + Number(size);
  }
  return out;
}
/** Коммиты: текст, почта и каждая версия каждого файла. */
function commits(range, words, tips) {
  // Картинку могли просмотреть и внести в список позже, чем добавили.
  const found = [], later = tips.map(allowedAt);
  const shas = lines(git(['rev-list', '--stdin'], range.join('\n')));
  const seen = new Set();
  for (const c of shas) {
    const at = c.slice(0, 7), [author, committer, who, whose, ...text] = git(['show', '-s', '--format=%ae%n%ce%n%an%n%cn%n%B', c]).toString().split('\n');
    for (const mail of new Set([author, committer])) if (!SERVICE.test(mail)) found.push([`коммит ${at}`, 'личная почта автора']);
    if (words.some((w) => w.test(who) || w.test(whose))) found.push([`имя автора коммита ${at}`, 'личное слово или путь']);
    text.forEach((l, i) => { for (const k of inLine(l, words, 'message.txt')) found.push([`текст коммита ${at}, строка ${i + 1}`, k]); });
    const allowed = [allowedAt(c), ...later];
    // Только то, что коммит изменил: остальное принёс один из прежних, а он либо тоже в списке, либо уже на сервере.
    const rows = names(git(['diff-tree', '-r', '-m', '--root', '--no-commit-id', '--no-renames', '-z', c])), files = [];
    for (let i = 0; i < rows.length; i += 2) {
      const [, mode, , id] = rows[i].split(' '), name = rows[i + 1];
      if (/^0+$/.test(id) || mode === '160000' || seen.has(`${id} ${name}`)) continue;
      seen.add(`${id} ${name}`);
      files.push([name, id]);
    }
    blobs(files.map(([, id]) => id)).forEach((body, i) => { for (const [where, k] of inFile(files[i][0], body, words, allowed)) found.push([`${at} ${where}`, k]); });
  }
  return found;
}
/** Имена веток и меток и тексты меток: `rev-list` их не показывает. */
function refs(titles, ids, words) {
  const found = titles.flatMap((r) => inLine(r, words, 'ref.txt').map((k) => ['имя ветки или метки', k]));
  for (const id of ids) if (git(['cat-file', '-t', id]).toString().trim() === 'tag') git(['cat-file', 'tag', id]).toString().split('\n').forEach((l) => { for (const k of inLine(l.replace(/^tagger (.*) <(.*)>.*/, '$1 $2'), words, 'tag.txt')) found.push(['текст метки', k]); });
  return found;
}
/**
 * Что на сервере уже есть, спрашиваем у него самого: `refs/remotes` остаются от прежнего адреса, а на другом сервере
 * коммит мог пройти по другим правилам. Не ответил — проверяем всё. `behind` — на сервере есть то, чего нет здесь.
 */
function onServer(url) {
  if (!url) return { known: [] };
  try {
    const ids = lines(execFileSync('git', ['ls-remote', '--', url], { maxBuffer: 1 << 28, timeout: 30_000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })).map((l) => l.split('\t')[0]);
    // Сервер пуст: спрашивать не о чем, а на пустую строку git ответил бы «нет такого».
    if (!ids.length) return { known: [] };
    const rows = lines(git(['cat-file', '--batch-check'], `${ids.join('\n')}\n`)).map((l) => l.split(' '));
    return { known: rows.filter(([, type]) => type === 'commit' || type === 'tag').map(([id]) => `^${id}`), behind: rows.some(([, type]) => type === 'missing') };
  } catch { return { known: [] }; }
}
function push(words, url) {
  const rows = lines(readFileSync(0)).map((l) => l.split(' ')), out = rows.map(([, id]) => id).filter((id) => !/^0+$/.test(id));
  const found = refs(rows.flatMap(([local, , remote]) => [local, remote]), out, words);
  if (!out.length) return found;
  const { known, behind } = onServer(url), old = commits([...out, ...known], words, out);
  if (old.length && behind) console.error('На сервере есть коммиты, которых здесь нет, поэтому проверено и давно отправленное. Сначала выполните git fetch и повторите.');
  return [...found, ...old];
}
function history(words) {
  const rows = lines(git(['for-each-ref', '--format=%(objectname) %(refname)'])).map((l) => l.split(' '));
  return [...refs(rows.map(([, r]) => r), rows.map(([id]) => id), words), ...commits(['--all'], words, ['HEAD'])];
}
/** Готовая сборка. В самом Electron вшиты публичные сертификаты, поэтому `skip` убирает его папки. */
export function inDir(dir, words, { skip = () => false, binaries = false, built = false } = {}) {
  const found = [];
  const walk = (d) => { for (const n of readdirSync(d)) {
    const p = join(d, n), rel = relative(dir, p), s = lstatSync(p);
    if (s.isSymbolicLink() || skip(rel)) continue;
    if (s.isDirectory()) { walk(p); continue; }
    if (/\.map$/.test(n)) found.push([rel, 'карта кода']);
    const body = readFileSync(p);
    found.push(...inFile(rel, body, words, binaries ? [{ [rel]: sha(body) }] : [], built));
  } };
  walk(dir);
  return found;
}

/** Общий список названий для всех проектов этого компьютера. */
const SHARED = join(homedir(), '.config/product-kit/private-words');
/**
 * Список названий: свой у проекта (`.git/info/private-words`), а без него общий. Свой заменяет общий целиком:
 * закрытый проект может называть соседей, открытый нет. Нет ни одного: проверка не проходит, а не молчит.
 */
export function ownWords({ both = false } = {}) {
  if (process.env.GITHUB_ACTIONS === 'true') { console.log('Список названий на GitHub не хранится, эта часть пропущена.'); return parseWords(''); }
  const own = join(resolve(git(['rev-parse', '--git-common-dir']).toString().trim()), 'info', 'private-words');
  const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''), full = (t) => parseWords(t).length > 0;
  if (both && !full(read(SHARED))) throw new Error('нет общего списка личных слов ~/.config/product-kit/private-words');
  const text = both ? `${read(SHARED)}\n${read(own)}` : read(existsSync(own) ? own : SHARED);
  if (!full(text)) throw new Error('нет списка личных слов ни в .git/info/private-words, ни в ~/.config/product-kit/private-words');
  return parseWords(text, userInfo().username);
}
export function report(found) {
  if (!found.length) return 0;
  const all = [...new Set(found.map(([w, k]) => `  ${w}: ${k}`))];
  console.error(`Утечка, дальше не пускаю:\n${all.slice(0, 40).join('\n')}${all.length > 40 ? `\n  и ещё ${all.length - 40}` : ''}\nУберите значение. Настоящий ключ ещё и отзовите. Если значение выдумано, поставьте в строке метку ${OK}.`);
  return 1;
}

function main([mode, arg]) {
  const target = arg && resolve(arg);
  process.chdir(git(['rev-parse', '--show-toplevel']).toString().trim());
  const words = ownWords({ both: mode === '--history' });
  if (!mode) return report(staged(words));
  if (mode === '--message') {
    const text = readFileSync(target, 'utf8').split(/^# -+ >8 -+$/m)[0];
    return report(text.split('\n').flatMap((l, i) => (l.startsWith('#') && process.env.GIT_EDITOR !== ':' ? [] : inLine(l, words, 'message.txt').map((k) => [`текст коммита, строка ${i + 1}`, k]))));
  }
  if (mode === '--push') return report(push(words, arg));
  if (mode === '--history') return report(history(words));
  if (mode === '--dir') return report(inDir(target, words, { binaries: true }));
  throw new Error(`неизвестный режим ${basename(mode)}`);
}
// `import.meta.filename` здесь нельзя: в старом Node его нет, и проверка молча ничего бы не делала.
if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  // Ошибку целиком не печатаем: Node добавляет к ней начало прочитанного файла.
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(`Проверка на утечки не выполнена, дальше не пускаю: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; }
}
