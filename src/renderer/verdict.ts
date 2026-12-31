import { cleanFp, isOurs } from '../core/text.ts';
import { tell } from '../i18n/index.ts';
import type { CertView } from '../shared/model.ts';

/**
 * Что сказать о введённом отпечатке. Согласия это не даёт: последнее слово у движка.
 * До 64 знаков ответ не зависит от того, верно ли начало: иначе отпечаток можно было бы угадать по частям.
 */
export type Verdict =
  | { is: 'empty' | 'junk' | 'ours' | 'sha1' | 'same' }
  | { is: 'part' | 'long'; n: number }
  /** Отпечаток другого сертификата из списка. */
  | { is: 'other'; cert: CertView }
  /** Ни с чем не совпал или принадлежит другому сертификату с тем же именем. */
  | { is: 'alarm'; got: string; twin: boolean };

const same = (a: CertView, b: CertView) => {
  const name = (c: CertView) => tell(c.name).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  return name(a) === name(b);
};
export function verdict(typed: string, c: CertView, all: CertView[]): Verdict {
  if (!typed.trim()) return { is: 'empty' };
  if (isOurs(typed)) return { is: 'ours' };
  const got = cleanFp(typed);
  const n = got.length;
  if (!n) return { is: 'junk' };
  if (n === 40) return { is: 'sha1' };
  if (n !== 64) return { is: n < 64 ? 'part' : 'long', n };
  if (got === c.fp) return { is: 'same' };
  const cert = all.find((x) => x.fp === got);
  if (!cert) return { is: 'alarm', got, twin: false };
  // Подменивший может положить свой корень рядом с настоящим под тем же именем.
  return same(cert, c) ? { is: 'alarm', got, twin: true } : { is: 'other', cert };
}

/** Команда удаления содержит отпечаток. Показываем его целиком, только если сертификату уже доверяют. */
export const masked = (command: string, all: CertView[]): string =>
  command.replace(/[0-9a-f]{64}/gi, (fp) =>
    all.some((c) => c.fp === fp.toUpperCase() && c.decision === 'yes') ? fp : `${fp.slice(0, 4)}…`,
  );
