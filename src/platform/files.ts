import { createHash, randomUUID } from 'node:crypto';
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import { dirname } from 'node:path';

export const list = (dir: string): string[] => {
  try {
    return readdirSync(dir)
      .filter((n) => !n.startsWith('.'))
      .sort();
  } catch {
    return [];
  }
};
export const real = (p: string): string | null => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};
export const text = (p: string): string | null => {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};
export const hashOf = (p: string): string => {
  try {
    return createHash('sha256').update(readFileSync(p)).digest('hex');
  } catch {
    return '';
  }
};
/** Замена файла требует права и на него, и на его папку. */
export const canReplace = (p: string): boolean => {
  try {
    accessSync(p, constants.W_OK);
    accessSync(dirname(p), constants.W_OK);
    return true;
  } catch {
    return false;
  }
};
export const modeOf = (p: string, other = 0o644): number => {
  try {
    return statSync(p).mode & 0o777;
  } catch {
    return other;
  }
};
export const tilde = (p: string, home: string): string =>
  p === home || p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p;
/** «10.2.0» после «9.1.0». */
export const byVersion = (a: string, b: string): number => b.localeCompare(a, 'en', { numeric: true });

/** Запись целиком или никак: временный файл рядом, сброс на диск, замена. */
export function writeAtomic(file: string, body: string | Uint8Array, mode = 0o600): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    const fd = openSync(tmp, 'wx', mode);
    try {
      writeSync(fd, typeof body === 'string' ? Buffer.from(body) : body);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    // `openSync` урезает права по umask.
    chmodSync(tmp, mode);
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
