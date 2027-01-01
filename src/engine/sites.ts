import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { fpOf } from '../core/cert.ts';
import { climb, MOST, own, type Link } from '../core/chain.ts';
import type { Installation, Run } from '../platform/types.ts';
import { findNodes } from '../tools/node.ts';
import { findPythons } from '../tools/python.ts';
import type { Places } from '../platform/places.ts';

/** Адрес сайта: только https и только начало, без пути, имени и пароля. `near` — можно и короткое имя: `jira`. */
export function siteUrl(s: string, near = false): string | null {
  try {
    const u = new URL(s.includes('://') ? s.trim() : `https://${s.trim()}`);
    return u.protocol === 'https:' &&
      (near || u.hostname.includes('.') || u.hostname === 'localhost') &&
      !u.hostname.startsWith('-')
      ? u.origin
      : null;
  } catch {
    return null;
  }
}

/** Что прислал сайт: первым его собственный сертификат, дальше остальные в любом порядке. */
interface Sent {
  all: X509Certificate[];
  /** Node доверяет сайту сам: его корень публичный. */
  open: boolean;
}
/**
 * Сертификаты сайта. Здесь соединение не проверяется нарочно: мы лишь читаем цепочку, ничего не отправляем и сразу
 * закрываем. Настоящую проверку делают сами инструменты. Сайт не ответил — список пуст.
 */
export function siteCerts(url: string, signal?: AbortSignal, timeout = 8000): Promise<Sent> {
  const u = new URL(url);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  return new Promise((done) => {
    const s = tls.connect({
      host,
      port: Number(u.port || 443),
      ...(isIP(host) ? {} : { servername: host }),
      rejectUnauthorized: false,
    });
    const end = (all: X509Certificate[]) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', off);
      const open = s.authorized;
      s.destroy();
      done({ all, open });
    };
    const off = () => end([]);
    const timer = setTimeout(off, timeout);
    signal?.addEventListener('abort', off, { once: true });
    s.on('error', off);
    s.on('secureConnect', () => {
      const all: X509Certificate[] = [];
      let x: X509Certificate | undefined = s.getPeerX509Certificate();
      for (; x && all.length < MOST && !all.includes(x); x = x.issuerCertificate) all.push(x);
      end(all);
    });
  });
}

/** Каким корнем подтверждён сайт. */
export async function siteRoot(url: string, known: { fp: string; der: Buffer }[], timeout = 8000): Promise<string> {
  const { all, open } = await siteCerts(url, undefined, timeout);
  if (!all[0]) return 'none';
  const link = (x: X509Certificate): Link => ({ x, from: 'site' });
  // Корень, который прислал сам сайт, не нужен: он бывает другим выпуском того же корня, что у нас.
  const middle = all.slice(1).filter((x) => !own(x));
  const top = climb(link(all[0]), [...known.map((k) => new X509Certificate(k.der)), ...middle].map(link)).at(-1)!.x;
  const hit = known.find((k) => fpOf(top.raw) === k.fp);
  return hit ? hit.fp : open ? 'public' : 'unknown';
}

/** `trust` — инструмент не верит, `cert` — ошибка в сертификате самого сайта, `net` — не дозвонился. */
export type Verdict = 'ok' | 'trust' | 'cert' | 'net' | 'skip';

export function verdict(out: string): Verdict {
  if (/YAKOR-OK/.test(out)) return 'ok';
  if (
    /expired|CERT_HAS_EXPIRED|ALTNAME|hostname|not match|NotAfter|No subject alternative|Authority Key Identifier|Basic Constraints/i.test(
      out,
    )
  )
    return 'cert';
  if (
    /UNABLE_TO|SELF_SIGNED|self.signed|unable to get|PKIX|unable to locally verify|issued by|CERTIFICATE_VERIFY_FAILED|certificate verify/i.test(
      out,
    )
  )
    return 'trust';
  return 'net';
}

const JS = `require('https').get(process.argv[1],r=>{r.destroy();console.log('YAKOR-OK');process.exit()}).on('error',e=>{console.log(e.code,e.message);process.exit()})`;
const PY = `import sys
try:
    import requests
except ImportError:
    print('YAKOR-SKIP'); sys.exit()
try:
    requests.get(sys.argv[1], timeout=8, allow_redirects=False); print('YAKOR-OK')
except Exception as e:
    print(e)`;
const JAVA = `import java.net.*;public class YakorCheck{public static void main(String[] a)throws Exception{try{HttpURLConnection c=(HttpURLConnection)new URL(a[0]).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(8000);c.getResponseCode();System.out.println("YAKOR-OK");}catch(Exception e){System.out.println(e);}}}`;

/** Открывает сайт самим инструментом. Нечем проверить — `skip`. */
export async function openWith(
  run: Run,
  at: Places,
  i: Installation,
  url: string,
  env: Record<string, string>,
): Promise<Verdict> {
  const timeout = 20_000;
  if (i.kind === 'node') {
    const n = findNodes(at)[0];
    return n
      ? verdict((await run(n.bin, ['-e', JS, url], { env: { ...env, NODE_EXTRA_CA_CERTS: i.path }, timeout })).out)
      : 'skip';
  }
  if (i.kind === 'python') {
    for (const p of findPythons(at)) {
      const r = await run(p.bin, ['-I', '-c', PY, url], { env: { ...env, REQUESTS_CA_BUNDLE: i.path }, timeout });
      if (!r.out.includes('YAKOR-SKIP')) return verdict(r.out);
    }
    return 'skip';
  }
  if (i.kind === 'java') {
    if ((i.major ?? 0) < 11 || i.inside) return 'skip';
    const dir = mkdtempSync(join(tmpdir(), 'yakor-'));
    try {
      writeFileSync(join(dir, 'YakorCheck.java'), JAVA);
      const r = await run(
        join(i.path.replace(/\/lib\/security\/cacerts$/, ''), 'bin/java'),
        [join(dir, 'YakorCheck.java'), url],
        { timeout: 30_000 },
      );
      return /compiler|module jdk\.compiler/i.test(r.err) && !r.out ? 'skip' : verdict(r.out);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return 'skip';
}
