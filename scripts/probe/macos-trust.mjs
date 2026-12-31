// Проба: кто на этом Mac доверяет корню из личной связки ключей. Корень одноразовый и действует только для localhost.
//   node scripts/probe/macos-trust.mjs make   <папка>          создать корень и сертификат сервера
//   node scripts/probe/macos-trust.mjs check  <папка>          кто открывает сайт сейчас
//   node scripts/probe/macos-trust.mjs trust  <папка> ssl …    доверять только для этих целей (окно с паролем)
//   node scripts/probe/macos-trust.mjs remove <папка>          убрать доверие и сертификат
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const [cmd, folder, ...policies] = process.argv.slice(2);
if (!cmd || !folder) throw new Error('Нужны команда и папка');
const dir = resolve(folder), at = (n) => join(dir, n);
const ssl = (...a) => execFileSync('/usr/bin/openssl', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });

function make() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(at('root.cnf'), '[req]\ndistinguished_name=n\nx509_extensions=e\nprompt=no\n[n]\nCN=Yakor Probe Root\n[e]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nnameConstraints=critical,permitted;DNS:localhost\n');
  writeFileSync(at('leaf.cnf'), 'basicConstraints=CA:FALSE\nsubjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\nkeyUsage=critical,digitalSignature\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n');
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3', '-config', 'root.cnf', '-keyout', 'root.key', '-out', 'root.pem');
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-keyout', 'leaf.key', '-out', 'leaf.csr');
  ssl('x509', '-req', '-in', 'leaf.csr', '-CA', 'root.pem', '-CAkey', 'root.key', '-CAcreateserial', '-days', '3', '-extfile', 'leaf.cnf', '-out', 'leaf.pem');
  // Ключ корня больше не нужен: доверенный корень без ключа никому не поможет.
  rmSync(at('root.key'));
  console.log('Создано, ключ корня стёрт');
}

const run = (bin, args, env = {}, ms = 25_000) => new Promise((done) => {
  const base = { ...process.env };
  for (const k of ['NODE_EXTRA_CA_CERTS', 'NODE_USE_SYSTEM_CA', 'NODE_OPTIONS', 'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'UV_SYSTEM_CERTS', 'UV_NATIVE_TLS']) delete base[k];
  execFile(bin, args, { env: { ...base, ...env }, timeout: ms, cwd: dir }, () => done());
});
const first = (...paths) => paths.find((p) => existsSync(p));
const nodes = () => {
  const found = [process.execPath, '/opt/homebrew/opt/node@20/bin/node', '/opt/homebrew/opt/node@22/bin/node', '/opt/homebrew/opt/node@24/bin/node'];
  for (const root of [join(homedir(), '.nvm/versions/node')]) if (existsSync(root)) for (const v of execFileSync('ls', [root], { encoding: 'utf8' }).split('\n').filter(Boolean)) found.push(join(root, v, 'bin/node'));
  const seen = new Map();
  for (const n of found) if (existsSync(n)) { const v = execFileSync(n, ['-v'], { encoding: 'utf8' }).trim(); if (!seen.has(v)) seen.set(v, n); }
  return seen;
};

async function check() {
  // Дошёл запрос до сервера, значит, клиент поверил сертификату.
  const hits = new Set();
  const server = https.createServer({ key: readFileSync(at('leaf.key')), cert: readFileSync(at('leaf.pem')) }, (q, a) => { hits.add(q.url.split('/')[1]); a.writeHead(200, { 'content-type': 'text/html' }).end('<html><body>ok</body></html>'); });
  server.on('tlsClientError', () => {});
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const url = (id) => `https://localhost:${server.address().port}/${id}/`;
  const get = 'require("https").get(process.argv[1],r=>r.resume()).on("error",()=>{})';
  const jobs = [['curl macOS', 'curl', '/usr/bin/curl', ['-s', url('curl')]], ['git macOS', 'git', '/usr/bin/git', ['ls-remote', url('git')], { GIT_TERMINAL_PROMPT: '0' }], ['системный сетевой слой (Safari)', 'nscurl', '/usr/bin/nscurl', [url('nscurl')]]];
  for (const [v, bin] of nodes()) jobs.push([`Node.js ${v}`, `n${v}`, bin, ['-e', get, url(`n${v}`)]], [`Node.js ${v}, NODE_USE_SYSTEM_CA=1`, `s${v}`, bin, ['-e', get, url(`s${v}`)], { NODE_USE_SYSTEM_CA: '1' }]);
  const uv = first('/opt/homebrew/bin/uv', join(homedir(), '.local/bin/uv'));
  const uvArgs = (id) => ['pip', 'compile', '--no-cache', '--index-url', url(id), at('req.txt')];
  writeFileSync(at('req.txt'), 'yakor-probe-package\n');
  if (uv) jobs.push(['uv', 'uv', uv, uvArgs('uv')], ['uv, UV_SYSTEM_CERTS=true', 'uvs', uv, uvArgs('uvs'), { UV_SYSTEM_CERTS: 'true' }]);
  const py = first('/opt/homebrew/bin/python3');
  if (py) jobs.push(['pip', 'pip', py, ['-m', 'pip', 'download', '--disable-pip-version-check', '--retries', '0', '--no-cache-dir', '-d', at('dl'), '--index-url', url('pip'), 'yakor-probe-package']]);
  const roots = execFileSync('/usr/bin/security', ['find-certificate', '-a', '-p', '/System/Library/Keychains/SystemRootCertificates.keychain'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  writeFileSync(at('bundle.pem'), `${roots}\n${readFileSync(at('root.pem'), 'utf8')}`);
  if (uv) for (const [name, id, env] of [['requests', 'rq', {}], ['requests, REQUESTS_CA_BUNDLE', 'rqb', { REQUESTS_CA_BUNDLE: at('bundle.pem') }]]) jobs.push([name, id, uv, ['run', '--no-project', '--with', 'requests', 'python', '-c', 'import sys,requests; requests.get(sys.argv[1])', url(id)], env, 45_000]);
  if (existsSync('/opt/homebrew/bin/wget')) jobs.push(['wget Homebrew', 'wget', '/opt/homebrew/bin/wget', ['-q', '-t', '1', '-O', '/dev/null', url('wget')]]);
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', fox = '/Applications/Firefox.app/Contents/MacOS/firefox';
  if (existsSync(chrome)) jobs.push(['Chrome', 'chrome', chrome, ['--headless=new', '--no-first-run', `--user-data-dir=${at('chrome')}`, '--dump-dom', url('chrome')]]);
  if (existsSync(fox)) { mkdirSync(at('fox'), { recursive: true }); jobs.push(['Firefox', 'fox', fox, ['--headless', '--no-remote', '--profile', at('fox'), '--screenshot', at('fox.png'), url('fox')]]); }
  await Promise.all(jobs.map(([, , bin, args, env, ms]) => run(bin, args, env, ms)));
  server.close(); server.closeAllConnections();
  for (const [name, id] of jobs) console.log(`${hits.has(id) ? 'доверяет ' : 'не верит '} ${name}`);
  for (const p of ['ssl', 'codeSign', 'smime', 'basic']) console.log(`цель ${p}: ${spawnSync('/usr/bin/security', ['verify-cert', '-L', '-l', '-c', at('root.pem'), '-p', p]).status === 0 ? 'доверие есть' : 'нет'}`);
}

const keychain = () => execFileSync('/usr/bin/security', ['login-keychain'], { encoding: 'utf8' }).trim().replace(/"/g, '');
function trust() {
  const t = Date.now();
  const r = spawnSync('/usr/bin/security', ['add-trusted-cert', '-r', 'trustRoot', ...policies.flatMap((p) => ['-p', p]), '-k', keychain(), at('root.pem')], { encoding: 'utf8', timeout: 280_000 });
  console.log(`доверие (${policies.join(', ') || 'всё'}): код ${r.status}, ${Math.round((Date.now() - t) / 1000)} с`, r.stderr.trim());
}
function remove() {
  const t = Date.now(), sha = new X509Certificate(readFileSync(at('root.pem'))).fingerprint.replaceAll(':', '');
  const a = spawnSync('/usr/bin/security', ['remove-trusted-cert', at('root.pem')], { encoding: 'utf8', timeout: 280_000 });
  const b = spawnSync('/usr/bin/security', ['delete-certificate', '-Z', sha, keychain()], { encoding: 'utf8', timeout: 60_000 });
  const left = execFileSync('/usr/bin/security', ['find-certificate', '-a', '-Z', keychain()], { encoding: 'utf8', maxBuffer: 1 << 26 }).includes(sha);
  console.log(`убрать доверие: код ${a.status}, сертификат: код ${b.status}, ${Math.round((Date.now() - t) / 1000)} с, ${left ? 'ОСТАЛСЯ' : 'следов нет'}`, a.stderr.trim(), b.stderr.trim());
}
await { make, check, trust, remove }[cmd]();
