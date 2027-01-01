import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fpOf } from '../../src/core/cert.ts';

/** Одноразовые сертификаты. Живут во временной папке и в репозиторий не попадают. */
export const tmp = (name = 'yakor-test-') => mkdtempSync(join(tmpdir(), name));
export interface Made {
  fp: string;
  name: string;
  der: Buffer;
  pem: string;
  key: string;
}
interface Options {
  name?: string;
  ca?: boolean;
  usage?: string;
  days?: [string, string];
  key?: string[];
  limit?: string;
  by?: Made;
  san?: string;
  /** Для чего выдан: по умолчанию сертификат с адресом — серверный. */
  purpose?: string;
  /** Где, по словам сертификата, лежит сертификат издателя. */
  aia?: string[];
  /** Взять ключ другого сертификата: так бывает у перевыпущенных корней. */
  same?: Made;
  /** Без номеров ключей: такие корни узнать можно только по имени и подписи. */
  plain?: boolean;
}
const stamp = (d: number) => `${new Date(Date.now() + d * 86_400_000).toISOString().replace(/\D/g, '').slice(0, 14)}Z`;
export const from = stamp;

export function make(o: Options = {}): Made {
  const dir = tmp();
  const at = (f: string) => join(dir, f);
  const ssl = (...a: string[]) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' });
  try {
    const name = o.name ?? 'Test Root';
    const ca = o.ca ?? true;
    const ext = [
      `basicConstraints=critical,CA:${ca ? 'TRUE' : 'FALSE'}`,
      `keyUsage=critical,${o.usage ?? (ca ? 'keyCertSign,cRLSign' : 'digitalSignature')}`,
      ...(o.plain
        ? ['subjectKeyIdentifier=none', 'authorityKeyIdentifier=none']
        : ['subjectKeyIdentifier=hash', ...(o.by ? ['authorityKeyIdentifier=keyid'] : [])]),
      ...(o.limit ? [`nameConstraints=critical,permitted;DNS:${o.limit}`] : []),
      ...(o.aia ? [`authorityInfoAccess=@aia`] : []),
      ...(o.san ? [`subjectAltName=DNS:${o.san}`, `extendedKeyUsage=${o.purpose ?? 'serverAuth'}`] : []),
    ].join('\n');
    writeFileSync(
      at('c.cnf'),
      `[req]\ndistinguished_name=n\nprompt=no\nutf8=yes\nstring_mask=utf8only\n[n]\nCN=${name}\n[e]\n${ext}\n[aia]\n${(o.aia ?? []).map((u, i) => `caIssuers;URI.${i}=${u}`).join('\n')}\n`,
    );
    if (o.same) writeFileSync(at('k'), o.same.key);
    else ssl('genpkey', ...(o.key ?? ['-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256']), '-out', 'k');
    ssl('req', '-new', '-key', 'k', '-config', 'c.cnf', '-out', 'r');
    const [a, b] = o.days ?? [stamp(-1), stamp(400)];
    writeFileSync(at('i'), '');
    // Пути относительные: в файле настроек openssl обратная черта Windows пропадает.
    writeFileSync(
      at('ca.cnf'),
      `[ca]\ndefault_ca=d\n[d]\ndatabase=i\nnew_certs_dir=.\nrand_serial=yes\ndefault_md=sha256\npolicy=p\nunique_subject=no\nemail_in_dn=no\n[p]\ncommonName=supplied\n`,
    );
    if (o.by) {
      writeFileSync(at('bk'), o.by.key);
      writeFileSync(at('bc'), o.by.pem);
    }
    ssl(
      'ca',
      '-batch',
      '-notext',
      '-utf8',
      '-config',
      'ca.cnf',
      '-in',
      'r',
      '-out',
      'c',
      '-extfile',
      'c.cnf',
      '-extensions',
      'e',
      '-startdate',
      a,
      '-enddate',
      b,
      ...(o.by ? ['-cert', 'bc', '-keyfile', 'bk'] : ['-selfsign', '-keyfile', 'k']),
    );
    const pem = readFileSync(at('c'), 'utf8');
    const der = Buffer.from(new X509Certificate(pem).raw);
    return { fp: fpOf(der), name, der, pem, key: readFileSync(at('k'), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
