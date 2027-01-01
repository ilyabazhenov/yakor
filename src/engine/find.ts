import { randomUUID, type X509Certificate } from 'node:crypto';
import { climb, issuers, MOST, own, places, type Link } from '../core/chain.ts';
import { faceOf, nameOf, refuse, split, type Refusal } from '../core/cert.ts';
import { say, type Label } from '../i18n/say.ts';
import type { ChainView, Found, Via } from '../shared/model.ts';
import type { Got, Miss } from '../sources/issuer.ts';

/** Больше адресов человек не прочтёт, а сервер столько запасных и не называет. */
const ADDRESSES = 4;
export const OFF: Found = { is: 'off' };

export interface Needs {
  /** Сертификаты, которые Yakor уже знает. */
  known: () => X509Certificate[];
  /** Все сертификаты Mac. */
  all: () => Promise<{ x: X509Certificate; system: boolean }[]>;
  allowed: (url: string) => boolean;
  get: (url: string, signal: AbortSignal) => Promise<Got>;
  /** Поставить корень в очередь на сверку. Пишет, только если `still` в момент записи ещё правда. */
  add: (x: X509Certificate, via: Via, still: () => boolean) => Promise<Found>;
  unfit: (x: X509Certificate, why: Refusal) => Found;
}
interface Search {
  /** Чей корень ищем: адрес сайта или имя из сертификата. */
  whose: string;
  start: Link;
  pool: Link[];
  /** Отпечатки корней macOS. */
  system: Set<string>;
  /** Отмена и признак того, что этот поиск уже не нужен. */
  stop: AbortController;
  /** Что предложили скачать. Окно знает только номер: назвать свой адрес оно не может. */
  offer?: { id: string; urls: string[]; busy: boolean } | undefined;
}

/** Поиск корня по сертификату, который под ним. Живёт один: новый отменяет прежний. Ничего не ставит. */
export class Finder {
  private stop = new AbortController();
  private now: Search | null = null;
  private readonly n: Needs;
  constructor(n: Needs) {
    this.n = n;
  }

  cancel(): void {
    this.stop.abort();
    this.now = null;
  }

  /** `first` — с чего начинать: сначала сам сертификат, за ним всё, что пришло вместе с ним. */
  async start(whose: string, first: (signal: AbortSignal) => Promise<Link[]>): Promise<Found> {
    this.cancel();
    const stop = (this.stop = new AbortController());
    const [start, ...rest] = await first(stop.signal);
    if (stop.signal.aborted) return OFF;
    if (!start) return { is: 'silent' };
    const mac = await this.n.all();
    if (stop.signal.aborted) return OFF;
    this.now = {
      whose,
      start,
      stop,
      system: new Set(mac.filter((c) => c.system).map((c) => c.x.fingerprint256)),
      pool: [
        ...rest,
        ...this.n.known().map((x) => ({ x, from: 'yakor' as const })),
        ...mac.map(({ x }) => ({ x, from: 'mac' as const })),
      ],
    };
    return this.step(this.now);
  }

  /** Человек прочитал адреса и нажал «Скачать». */
  async load(id: string): Promise<Found> {
    const mine = this.now;
    const offer = mine?.offer;
    if (!mine || offer?.id !== id || offer.busy) return OFF;
    offer.busy = true;
    const top = climb(mine.start, mine.pool).at(-1)!;
    const miss: { why: Miss; host: string }[] = [];
    for (const url of offer.urls) {
      const got = await this.n.get(url, mine.stop.signal);
      if (mine.stop.signal.aborted) return OFF;
      const host = new URL(url).host;
      const fresh = got.ok ? certs(got.body).map((x) => ({ x, from: 'net' as const, host })) : [];
      // Ответить могли чем угодно. Берём, только если этим сертификатом и правда подписан нижний.
      if (issuers(top.x, fresh).length) {
        mine.pool.unshift(...fresh);
        // Выше не поднялись: центры подписали друг друга по кругу, или цепочка слишком длинная. Спрашивать снова незачем.
        const same = climb(mine.start, mine.pool).at(-1)!.x.fingerprint256 === top.x.fingerprint256;
        return same ? this.letter(mine, 'none') : this.step(mine);
      }
      miss.push({ why: got.ok ? 'bad' : got.why, host });
    }
    offer.busy = false;
    // Говорим о том сервере, с которым вышло ближе всего к делу.
    const one = (['tls', 'bad', 'net'] as const).flatMap((w) => miss.find((m) => m.why === w) ?? [])[0]!;
    return this.letter(mine, one.why, { id, host: one.host });
  }

  private async step(mine: Search): Promise<Found> {
    const way = climb(mine.start, mine.pool);
    const top = way.at(-1)!;
    const { whose } = mine;
    if (own(top.x)) {
      const why = refuse(top.x, new Date());
      // Сертификат сайта, подписанный им самим: выше никого нет и не будет.
      if (way.length === 1 && why === 'not-ca') return this.end({ is: 'self', whose });
      if (mine.system.has(top.x.fingerprint256)) return this.end({ is: 'public', whose, chain: view(way) });
      if (why) return this.end(this.n.unfit(top.x, why));
      // Корень мог прислать и сам сайт: тогда сайт и есть то место, откуда он взялся.
      const host = top.from === 'site' ? whose : top.host;
      const via: Via = {
        how: 'chain',
        name: whose,
        ...(host && { host }),
        ...(top.from === 'yakor' && { known: true }),
      };
      const found = await this.n.add(top.x, via, () => !mine.stop.signal.aborted);
      return this.end(found);
    }
    const urls = places(top.x).filter(this.n.allowed).slice(0, ADDRESSES);
    if (!urls.length) return this.letter(mine, 'none');
    mine.offer = { id: randomUUID(), urls, busy: false };
    return {
      is: 'ask',
      id: mine.offer.id,
      whose,
      chain: view(way),
      need: need(top.x),
      urls,
    };
  }
  private letter(mine: Search, why: Miss | 'none', o: { id?: string; host?: string } = {}): Found {
    const way = climb(mine.start, mine.pool);
    return { is: 'letter', why, whose: mine.whose, need: need(way.at(-1)!.x), ...o };
  }
  private end(f: Found): Found {
    if (f.is !== 'off') this.now = null;
    return f;
  }
}

/** Имени в сертификате может не быть. */
const called = (name: string): Label => name || say('tool.noname');
const need = (x: X509Certificate) => called(nameOf(x, 'issuer'));
/** Файл, где рядом лежит закрытый ключ, не разбираем и здесь. */
const certs = (body: Buffer): X509Certificate[] =>
  body.includes('PRIVATE KEY')
    ? []
    : split(body)
        .flatMap((x) => (x ? [x] : []))
        .slice(0, MOST);
const view = (way: Link[]): ChainView[] =>
  way.map(({ x, from }, i) => {
    const face = faceOf(x);
    const kind = own(x) ? 'root' : x.ca ? 'middle' : face.site ? 'site' : 'plain';
    return { name: called((i === 0 && !x.ca && face.site) || face.name), kind, from };
  });

/** Чей корень ищем, если начали с файла. */
export const whoseOf = (x: X509Certificate): string => {
  const face = faceOf(x);
  return face.site || face.name;
};
