import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { fpOf } from '../core/cert.ts';
import type { Installation, Run } from '../platform/types.ts';
import { findNodes } from '../tools/node.ts';
import { findPythons } from '../tools/python.ts';
import type { Places } from '../platform/places.ts';

/** Адрес сайта: только https и только начало, без пути, имени и пароля. */
export function siteUrl(s: string): string | null {
  try {
    const u = new URL(s.includes('://') ? s.trim() : `https://${s.trim()}`);
    return u.protocol === 'https:' &&
      (u.hostname.includes('.') || u.hostname === 'localhost') &&
      !u.hostname.startsWith('-')
      ? u.origin
      : null;
  } catch {
    return null;
  }
}

/**
 * Каким корнем подтверждён сайт. Здесь соединение не проверяется нарочно: мы лишь читаем цепочку, ничего не
 * отправляем и сразу закрываем. Настоящую проверку делают сами инструменты.
 */
export function siteRoot(url: string, known: { fp: string; der: Buffer }[], timeout = 8000): Promise<string> {
  const u = new URL(url);
  return new Promise((done) => {
    const s = tls.connect({
      host: u.hostname,
      port: Number(u.port || 443),
      servername: u.hostname,
      rejectUnauthorized: false,
    });
    const end = (r: string) => {
      clearTimeout(timer);
      s.destroy();
      done(r);
    };
    const timer = setTimeout(() => end('none'), timeout);
    s.on('error', () => end('none'));
    s.on('secureConnect', () => {
      let top: X509Certificate | undefined = s.getPeerX509Certificate();
      for (let i = 0; i < 10 && top?.issuerCertificate && top.issuerCertificate !== top; i++)
        top = top.issuerCertificate;
      if (!top) return end('none');
      const hit = known.find((k) => {
        const x = new X509Certificate(k.der);
        return fpOf(top.raw) === k.fp || (top.checkIssued(x) && top.verify(x.publicKey));
      });
      end(hit ? hit.fp : s.authorized ? 'public' : 'unknown');
    });
  });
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
    const major = Number(/\d+/.exec(i.name)?.[0] ?? 0);
    if (major < 11 || i.name.startsWith('Java в ')) return 'skip';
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
