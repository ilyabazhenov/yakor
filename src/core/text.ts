/** Управляющие, невидимые и меняющие направление знаки показываем кодом: именем сертификата можно обмануть глаз. */
export function visible(s: string, max = 120): string {
  const out = [...s]
    .map((c) => (/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u.test(c) ? `\\u{${c.codePointAt(0)!.toString(16)}}` : c))
    .join('')
    .trim();
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** Отпечаток в том виде, в каком его пишут на порталах: с двоеточиями, пробелами, словом SHA256. */
export function cleanFp(s: string): string {
  return s
    .replace(/^.*(=|SHA-?256:?)/is, '')
    .replace(/[^0-9a-f]/gi, '')
    .toUpperCase();
}
export const isFp = (s: string): boolean => /^[0-9A-F]{64}$/.test(s);

export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
export const certsN = (n: number): string => `${n} ${plural(n, 'сертификат', 'сертификата', 'сертификатов')}`;
