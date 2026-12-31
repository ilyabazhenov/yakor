/** Ровно столько DER, сколько нужно: найти расширения сертификата. Всё остальное разбирает `node:crypto`. */
interface Node {
  tag: number;
  start: number;
  end: number;
}

function read(b: Uint8Array, at: number, limit: number): Node | null {
  const tag = b[at];
  let size = b[at + 1];
  if (tag === undefined || size === undefined || at + 2 > limit) return null;
  let start = at + 2;
  if (size > 0x80) {
    const n = size - 0x80;
    if (n > 3 || start + n > limit) return null;
    size = 0;
    for (let i = 0; i < n; i++) size = size * 256 + b[start + i]!;
    start += n;
  } else if (size === 0x80) return null;
  return start + size <= limit ? { tag, start, end: start + size } : null;
}
function children(b: Uint8Array, n: Node): Node[] {
  const out: Node[] = [];
  for (let at = n.start; at < n.end;) {
    const c = read(b, at, n.end);
    if (!c) return out;
    out.push(c);
    at = c.end;
  }
  return out;
}

const hex = (b: Uint8Array, n: Node) => Buffer.from(b.subarray(n.start, n.end)).toString('hex');

/** Расширения сертификата: номер в шестнадцатеричном виде и содержимое. */
export function extensions(der: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const cert = read(der, 0, der.length);
  const tbs = cert && children(der, cert)[0];
  const box = tbs && children(der, tbs).find((n) => n.tag === 0xa3);
  const list = box && children(der, box)[0];
  for (const ext of list ? children(der, list) : []) {
    const parts = children(der, ext);
    const id = parts[0];
    const body = parts.at(-1);
    if (id?.tag === 0x06 && body?.tag === 0x04) out.set(hex(der, id), der.subarray(body.start, body.end));
  }
  return out;
}

export const KEY_USAGE = '551d0f';
export const NAME_CONSTRAINTS = '551d1e';

/** Право подписывать сертификаты: шестой бит (keyCertSign). `null`, если расширения нет. */
export function maySign(ext: Map<string, Uint8Array>): boolean | null {
  const body = ext.get(KEY_USAGE);
  if (!body) return null;
  // BIT STRING: тег, длина, число лишних бит, сами биты.
  return body[0] === 0x03 && ((body[3] ?? 0) & 0x04) !== 0;
}
