// Подпись описания выпуска. Без зависимостей: здесь работает закрытый ключ.
//   node scripts/release-sign.mjs keys             создать рабочий и запасной ключ
//   node scripts/release-sign.mjs sign release/latest-mac.yml
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ARCH, check, message } from '../src/core/release.ts';
import { UPDATE_KEYS } from '../src/shared/update-keys.ts';

const SERVICE = 'Yakor update key';
export const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    open: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    secret: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
};
/** Описание electron-builder простое: строки «имя: значение». Чего-то иного не разбираем, а отказываемся. */
export function read(text) {
  const one = (name) => {
    const all = [...text.matchAll(new RegExp(`^${name}: (.+)$`, 'gm'))];
    if (all.length !== 1) throw new Error(`В описании выпуска нет поля ${name} или их несколько`);
    return all[0][1].trim().replace(/^'(.*)'$/, '$1');
  };
  const files = [...text.matchAll(/^ {2}- url: (.+)\n {4}sha512: (.+)\n {4}size: (\d+)$/gm)].map((m) => ({
    url: m[1].trim(),
    sha512: m[2].trim(),
    size: Number(m[3]),
  }));
  return { version: one('version'), releaseDate: one('releaseDate'), files };
}
/** Оставляет в описании только zip: dmg скачивают руками, обновлению он не нужен. */
export const zipOnly = (text) => text.replace(/^ {2}- url: .+\.dmg\n {4}sha512: .+\n {4}size: \d+\n/gm, '');

export function signFile(file, secret, keys, now = { platform: 'darwin' }) {
  const text = zipOnly(readFileSync(file, 'utf8')).replace(/^yakorSignature: .*\n?/gm, '');
  const info = read(text);
  const [f] = info.files;
  const r = {
    app: 'dev.yakor.app',
    ...now,
    arch: ARCH,
    version: info.version,
    file: f?.url,
    sha512: f?.sha512,
    size: f?.size,
    date: info.releaseDate,
  };
  const yakorSignature = sign(
    null,
    message(r),
    createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' }),
  ).toString('base64');
  // Проверяем тем же кодом, что и приложение.
  check({ ...info, yakorSignature }, { version: '0.0.0', ...now }, keys);
  writeFileSync(file, `${text.trimEnd()}\nyakorSignature: ${yakorSignature}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , what, file] = process.argv;
  if (what === 'sign') {
    const secret = execFileSync('security', ['find-generic-password', '-s', SERVICE, '-w'], {
      encoding: 'utf8',
    }).trim();
    const open = createPublicKey(createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' }))
      .export({ format: 'der', type: 'spki' })
      .toString('base64');
    if (!UPDATE_KEYS.includes(open)) throw new Error('Этого ключа нет в src/shared/update-keys.ts');
    signFile(file, secret, UPDATE_KEYS);
    console.log('Описание выпуска подписано');
  } else if (what === 'keys') {
    if (UPDATE_KEYS.length)
      throw new Error('Ключи уже есть. Прежние убирать нельзя: установленные версии знают только их');
    const [work, spare] = [pair(), pair()];
    // Без доверенных программ: иначе ключ молча прочитает любой пакет, который работает при сборке.
    // Через stdin, чтобы ключ не попал в список процессов.
    execFileSync('security', ['-i'], {
      input: `add-generic-password -s "${SERVICE}" -a yakor -T "" -w ${work.secret}\n`,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const src = fileURLToPath(new URL('../src/shared/update-keys.ts', import.meta.url));
    writeFileSync(src, readFileSync(src, 'utf8').replace('= [];', `= [\n  '${work.open}',\n  '${spare.open}',\n];`));
    console.log(
      `Рабочий ключ в связке ключей, открытые в src/shared/update-keys.ts.\nЗапасной ключ показан один раз. Сохраните его вне этого Mac:\n\n${spare.secret}\n`,
    );
  } else throw new Error('Что сделать: keys или sign <файл>');
}
