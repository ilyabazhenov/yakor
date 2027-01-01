import { lookup as dns, type LookupAddress, type LookupOptions } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { networkInterfaces } from 'node:os';

/** Больше один сертификат не бывает, даже в цепочке. */
export const MOST = 256 * 1024;
const TIMEOUT = 10_000;

/** `net` — не дозвонились, `tls` — серверу нечем подтвердить себя, `bad` — ответил, но не сертификатом. */
export type Miss = 'net' | 'tls' | 'bad';
export type Got = { ok: true; body: Buffer } | { ok: false; why: Miss };

type Ask = (host: string, done: (e: Error | null, all: LookupAddress[]) => void) => void;
interface Options {
  proxy?: () => Promise<Record<string, string>>;
  /** Только для тестов: чем узнавать адреса, сколько ждать и можно ли ходить на этот компьютер. */
  ask?: Ask;
  timeout?: number;
  self?: boolean;
}

/** Сам этот компьютер и служебные адреса. Внутренние адреса компании открыты: там и лежат сертификаты. */
function shut(): BlockList {
  const b = new BlockList();
  b.addSubnet('0.0.0.0', 8);
  b.addSubnet('127.0.0.0', 8);
  b.addSubnet('169.254.0.0', 16);
  // Сюда входят `::`, `::1` и старая запись IPv4. Запись `::ffff:` BlockList сводит к IPv4 сам.
  b.addSubnet('::', 96, 'ipv6');
  b.addSubnet('fe80::', 10, 'ipv6');
  // Те же адреса IPv4 за переходом из IPv6.
  b.addSubnet('64:ff9b::', 104, 'ipv6');
  b.addSubnet('64:ff9b::7f00:0', 104, 'ipv6');
  b.addSubnet('64:ff9b::a9fe:0', 112, 'ipv6');
  for (const a of Object.values(networkInterfaces()).flatMap((l) => l ?? []))
    b.addAddress(a.address, a.family === 'IPv6' ? 'ipv6' : 'ipv4');
  return b;
}
const closed = (b: BlockList, ip: string) => b.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const bare = (host: string) => host.replace(/^\[|\]$/g, '').replace(/\.$/, '');

/** Скачивает сертификат издателя. Адрес написал автор другого сертификата, поэтому ему не верим. */
export class IssuerSource {
  private readonly proxy: () => Promise<Record<string, string>>;
  private readonly ask: Ask;
  private readonly timeout: number;
  private readonly self: boolean;

  constructor(o: Options = {}) {
    this.proxy = o.proxy ?? (() => Promise.resolve({}));
    this.ask = o.ask ?? ((host, done) => dns(host, { all: true }, done));
    this.timeout = o.timeout ?? TIMEOUT;
    this.self = o.self ?? false;
  }

  /** Можно ли предложить этот адрес. Имя проверяем ещё раз при запросе: куда оно ведёт, видно только тогда. */
  allowed(url: string): boolean {
    if (this.self) return true;
    const host = bare(new URL(url).hostname);
    return isIP(host) ? !closed(shut(), host) : !/^(.+\.)?localhost$/i.test(host);
  }

  async get(url: string, signal: AbortSignal): Promise<Got> {
    if (!this.allowed(url)) return { ok: false, why: 'net' };
    const u = new URL(url);
    const kit = u.protocol === 'https:' ? https : http;
    let agent: http.Agent;
    try {
      agent = new kit.Agent({ proxyEnv: withScheme(await this.proxy()) });
    } catch {
      return { ok: false, why: 'net' };
    }
    if (signal.aborted) return { ok: false, why: 'net' };
    // Общий предел: `timeout` запроса считает только тишину, и по байту в секунду можно слать вечно. Отсчёт с самого
    // запроса: настройки прокси читает оболочка человека, и она бывает медленной.
    const stop = AbortSignal.any([signal, AbortSignal.timeout(this.timeout)]);
    try {
      return await new Promise<Got>((done) => {
        const fail = (why: Miss) => done({ ok: false, why });
        const q = kit.get(u, { agent, signal: stop, lookup: this.guard(bare(u.hostname)) }, (r) => {
          // Переадресация ведёт туда, куда человек не соглашался.
          if (r.statusCode !== 200) {
            r.destroy();
            return fail('bad');
          }
          const all: Buffer[] = [];
          let size = 0;
          r.on('data', (b: Buffer) => {
            size += b.length;
            if (size <= MOST) return void all.push(b);
            r.destroy();
            fail('bad');
          });
          r.on('end', () => done({ ok: true, body: Buffer.concat(all) }));
          r.on('error', () => fail('net'));
          r.on('close', () => fail('net'));
        });
        q.on('error', (e: NodeJS.ErrnoException) => fail(isTls(e) ? 'tls' : 'net'));
      });
    } catch {
      return { ok: false, why: 'net' };
    } finally {
      agent.destroy();
    }
  }

  /** Имя может вести на сам этот компьютер. Проверяем те же адреса, к которым пойдёт запрос, а не спрашиваем дважды. */
  private guard(target: string): LookupFunction {
    return (host: string, o: LookupOptions, done) => {
      this.ask(host, (e, all) => {
        // Свой прокси на этом компьютере — дело обычное, его задал сам человек.
        const no = !this.self && bare(host) === target && all?.some((a) => closed(shut(), a.address));
        if (e || no || !all?.[0]) return done(e ?? new Error('closed'), '', 0);
        const fit = o.family === 4 || o.family === 6 ? all.filter((a) => a.family === o.family) : all;
        const one = fit[0] ?? all[0];
        if (o.all) (done as unknown as (e: null, all: LookupAddress[]) => void)(null, fit);
        else done(null, one.address, one.family);
      });
    };
  }
}

const isTls = (e: NodeJS.ErrnoException) => /CERT|SELF_SIGNED|UNABLE_TO|^ERR_SSL|^ERR_TLS|EPROTO/.test(e.code ?? '');
/** «127.0.0.1:3128» без схемы Node молча пропускает и идёт напрямую. */
const withScheme = (env: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).map(([k, v]) => [k, /^no_proxy$/i.test(k) || !v || v.includes('://') ? v : `http://${v}`]),
  );
