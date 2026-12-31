import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

/** Свой адрес вместо `file://`: страница видит только файлы окна, а не весь диск. */
export const SCHEME = 'yakor';
export const PAGE = `${SCHEME}://app/index.html`;
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export function pageFile(root: string, url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== `${SCHEME}:` || u.host !== 'app') return null;
    const base = resolve(root);
    const file = resolve(base, `.${decodeURIComponent(u.pathname)}`);
    return file.startsWith(base + sep) && !file.includes('\0') ? file : null;
  } catch {
    return null;
  }
}
export async function pageResponse(root: string, req: { url: string; method: string }): Promise<Response> {
  const file = req.method === 'GET' ? pageFile(root, req.url) : null;
  const type = file && TYPES[extname(file)];
  const body = file && type ? await readFile(file).catch(() => null) : null;
  if (!body || !type) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: { 'Content-Type': type, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' },
  });
}
/** Просьбы принимаем только от своей страницы. */
export const ownPage = (url: string | undefined): boolean => !!url && (url === PAGE || url === `${PAGE}#tray`);
