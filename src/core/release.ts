import { createPublicKey, verify } from 'node:crypto';

/** Что подписано в описании выпуска. Порядок полей — часть формата. */
export interface Release {
  app: string;
  platform: string;
  arch: string;
  version: string;
  file: string;
  sha512: string;
  size: number;
  date: string;
}
export const APP_ID = 'dev.yakor.app';
export const FIELD = 'yakorSignature';
/** Сборка одна на все Mac: и Intel, и Apple silicon. */
export const ARCH = 'universal';

export const message = (r: Release): Buffer =>
  Buffer.from(
    JSON.stringify(['yakor-release-v1', r.app, r.platform, r.arch, r.version, r.file, r.sha512, r.size, r.date]),
  );

const parts = (v: string) => /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v)?.slice(1).map(Number);
/** Строго новее. Пробные версии с хвостом не принимаем. */
export function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!;
  return false;
}

/** Описание из `latest-mac.yml`, которому можно верить, или причина отказа. Ключи — Ed25519 в виде DER base64. */
export function check(
  info: Record<string, unknown>,
  now: { version: string; platform: string },
  keys: readonly string[],
): Release {
  const no = (why: string) => new Error(`Описание выпуска отклонено: ${why}`);
  const files = info.files as { url?: unknown; sha512?: unknown; size?: unknown }[] | undefined;
  if (!Array.isArray(files) || files.length !== 1) throw no('файл должен быть один');
  const f = files[0]!;
  const { version, releaseDate, [FIELD]: sign } = info;
  if (
    typeof version !== 'string' ||
    typeof releaseDate !== 'string' ||
    typeof f.url !== 'string' ||
    typeof f.sha512 !== 'string' ||
    typeof f.size !== 'number'
  )
    throw no('не хватает полей');
  if (!/^[\w.-]+\.zip$/.test(f.url)) throw no('странное имя файла');
  if (typeof sign !== 'string') throw no('нет подписи');
  const r: Release = {
    app: APP_ID,
    platform: now.platform,
    arch: ARCH,
    version,
    file: f.url,
    sha512: f.sha512,
    size: f.size,
    date: releaseDate,
  };
  const ok = keys.some((k) => {
    try {
      return verify(
        null,
        message(r),
        createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }),
        Buffer.from(sign, 'base64'),
      );
    } catch {
      return false;
    }
  });
  if (!ok) throw no('подпись не сошлась');
  if (!newer(version, now.version)) throw no('версия не новее');
  return r;
}
