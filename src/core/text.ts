/** Управляющие, невидимые и меняющие направление знаки показываем кодом: именем сертификата можно обмануть глаз. */
export function visible(s: string, max = 120): string {
  const out = [...s]
    .map((c) => (/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u.test(c) ? `\\u{${c.codePointAt(0)!.toString(16)}}` : c))
    .join('')
    .trim();
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/**
 * Отпечаток в том виде, в каком его пишут на порталах: с двоеточиями, пробелами и подписью вроде «SHA-256 Fingerprint:».
 * Целый отпечаток — это последние 32 байта строки. Недописанный чистим от подписи до последнего обычного слова:
 * буквы a–f из неё иначе попали бы в отпечаток.
 */
export function cleanFp(s: string): string {
  const whole = /(?:^|[^0-9a-f]|sha-?256)((?:[0-9a-f]{2}[\s:-]*){32})$/i.exec(s)?.[1];
  return (whole ?? s.replace(/^.*[\p{L}\p{N}-]*(?![a-f])\p{L}[\p{L}\p{N}-]*/isu, ''))
    .replace(/[^0-9a-f]/gi, '')
    .toUpperCase();
}
export const isFp = (s: string): boolean => /^[0-9A-F]{64}$/.test(s);
