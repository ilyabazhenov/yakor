import { randomUUID, type X509Certificate } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  faceOf,
  fpOf,
  MAX_FILE,
  pem,
  readCerts,
  refuse,
  rootsIn,
  split,
  type Read,
  type Refusal,
  type Root,
} from '../core/cert.ts';
import { lowest, MOST } from '../core/chain.ts';
import { cleanFp, isFp, isOurs, short, visible } from '../core/text.ts';
import { lines, say, type Label, type Say } from '../i18n/say.ts';
import { writeAtomic } from '../platform/files.ts';
import type { Places } from '../platform/places.ts';
import {
  Cancelled,
  Changed,
  Failure,
  KEYCHAIN,
  type Cert,
  type Env,
  type Installation,
  type Keys,
  type Look,
  type Run,
  type Target,
} from '../platform/types.ts';
import { hostName, parseAddress } from '../sources/address.ts';
import { SourceError, type Fetched, type GitSource } from '../sources/git.ts';
import type { IssuerSource } from '../sources/issuer.ts';
import type {
  Busy,
  CertView,
  Found,
  Outcome,
  Pair,
  Picked,
  Preview,
  Proof,
  Settings,
  SiteView,
  Snapshot,
  ToolView,
  Via,
  Wrong,
} from '../shared/model.ts';
import type { Go } from '../shared/bridge.ts';
import { replacement } from '../shared/status.ts';
import type { Lang } from '../shared/langs.ts';
import { Finder, OFF, whoseOf } from './find.ts';
import { openWith, siteCerts, siteRoot, siteUrl } from './sites.ts';
import { Store, type CertRecord, type EventRecord, type Skipped, type SourceRecord, type Undo } from './store.ts';

const DAY = 86_400_000;
export const SOON = 30;
/** Почему сертификат или файл не подошёл. */
const why = (x: Refusal | 'secret'): Say => say(`why.${x}`);
/** Имени в сертификате может не быть. */
const called = (c: { name: string }): Label => c.name || say('tool.noname');
const WRONG: Record<Exclude<Refusal, 'not-ca' | 'not-root'>, Wrong['kind']> = {
  // Сертификат прочитался, но проверить его нечем: незнакомый ключ, подпись старого вида или порча.
  broken: 'unsure',
  'bad-signature': 'unsure',
  'weak-key': 'weak',
  'odd-key': 'unsure',
  expired: 'expired',
  'not-yet': 'early',
};
const below = (r: Refusal) => r === 'not-ca' || r === 'not-root';
const wrongOf = (x: X509Certificate, r: Refusal): Wrong => {
  const { name, by, from, to } = faceOf(x);
  return { name, by, from, to, kind: below(r) ? 'unsure' : WRONG[r] };
};
/** Что лежит в файле, который не подошёл. `below` — сертификат под корнем: по нему корень можно найти. */
function wrongFile(body: Buffer, refused: Read['refused']): Wrong | 'below' | undefined {
  // Рядом с корневым часто лежат сертификаты сайта. Говорим о корневом: он ближе к тому, что нужно.
  const one =
    refused.find((x) => !below(x.why) && x.why !== 'broken') ?? refused.find((x) => below(x.why)) ?? refused[0];
  if (!one) return;
  if (below(one.why)) return 'below';
  const x = split(body).find((c) => c && fpOf(c.raw) === one.fp);
  return x ? wrongOf(x, one.why) : { kind: 'damaged' };
}
/** Сеть и VPN пропадают часто. Непонятный сбой тоже может пройти сам. */
const PASSING = new Set(['offline', 'failed']);
/** Больше в репозиторий такого размера почти не поместится. */
const MAX_SKIPPED = 2000;

interface Seen {
  inst: Installation;
  target: Target;
  look: Look;
}
export interface Note {
  title: Label;
  text: Label;
  /** Что открыть по нажатию. */
  go?: Go;
}
export interface Deps {
  store: Store;
  keychain: Keys;
  /** Все остальные инструменты, по порядку на экране. */
  tools: Target[];
  env: Env;
  git: GitSource;
  /** Скачивает сертификат издателя. */
  issuer: IssuerSource;
  run: Run;
  places: Places;
  system: string;
  /** Язык macOS. Его берём, пока человек не выбрал свой. */
  lang: Lang;
  changed?: () => void;
  notify?: (n: Note) => void;
  /** Проверять сайты самими инструментами. В тестах выключено там, где это не нужно. */
  open?: boolean;
}

const UNSURE: Look = {
  has: [],
  trouble: {
    kind: 'unsure',
    title: say('trouble.unsure'),
    text: say('trouble.unsureText'),
  },
};
/** Слова системы человеку не показываем: в них бывают пути и имена. */
const reason = (e: unknown): Say =>
  e instanceof Changed ? say('err.changed') : e instanceof Failure ? e.say : say('err.other');
/** Как назвать инструмент, которого сейчас на Mac нет. */
const KIND: Record<string, string> = { node: 'Node.js', java: 'Java', python: 'Python', uv: 'uv', brew: 'Homebrew' };
/** Что вышло из просьбы убрать. */
interface Taken {
  fps: string[];
  tools: string[];
  /** Своё, которое убрать не удалось. */
  left: Installation[];
  /** Доверяют и дальше: сертификат там поставил не Yakor. */
  foreign: Installation[];
  /** Инструменты, которых сейчас на Mac нет. */
  away: string[];
  /** Согласие дали не на всё. */
  part: boolean;
}
type By = NonNullable<CertRecord['by']>;
/** Сертификат дала компания. Остальное пришло по сети, и подменить его мог кто угодно. */
const firm = (v: Via): boolean => v.how === 'repo' || (v.how === 'file' && !v.site);
const no = (code: string, text: Label): Outcome => ({ ok: false, code, text });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const names = (l: Installation[]): Label[] => l.map((i) => i.name);

export class Engine {
  private readonly d: Deps;
  private readonly store: Store;
  /** Итог последнего полного осмотра. Наполовину осмотренное сюда не попадает: по нему судят окно и просьбы. */
  private seen: Seen[] = [];
  private chain: Look | undefined;
  /** Ещё не установленные, которым macOS доверяет и без Yakor: их поставил администратор или сам человек. */
  private vouched = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  private busy: Busy | null = null;
  private checkedAt: string | undefined;
  private ready = false;
  private blank: boolean;
  /** Последняя просьба установить. Передумать можно, даже пока она ждёт очереди. */
  private asking = { off: false };
  /** Приложение закрывают: новых изменений не начинаем. */
  private closing = false;
  private failed: Snapshot['failed'];
  /** Переменные, о которых открытые терминалы ещё не знают. Живёт до «Готово» или перезапуска. */
  private unseen = new Set<string>();
  private wiped: Label | undefined;
  /** Что изменилось в источниках за эту проверку. Уведомление одно на всё, а не на каждый сертификат. */
  private news = { fresh: new Set<string>(), gone: new Map<string, Label>() };
  private roots = new Map<string, string>();
  private siteTrouble = new Map<string, { url: string; bad: 'trust' | 'cert' }>();
  private readonly fetched = new Map<string, { at: number; got: Fetched }>();

  constructor(d: Deps) {
    this.d = d;
    this.store = d.store;
    this.blank = d.store.fresh;
  }

  /** Изменения идут строго по одному. */
  private one<T>(work: () => Promise<T>): Promise<T> {
    const go = async () => {
      if (this.closing) throw new Error('closing');
      try {
        return await work();
      } finally {
        // Осмотр мог заметить отозванное доверие, чем бы ни кончилось само дело.
        await this.settleLapsed().catch(() => {});
      }
    };
    const next = this.queue.then(go, go);
    this.queue = next.catch(() => {});
    return next;
  }
  /** Приложение закрывают: окно с паролем снимаем, начатое изменение дописываем, остального не ждём. */
  async close(): Promise<void> {
    this.closing = true;
    this.finder.cancel();
    this.cancelInstall();
    if (this.working && this.busy?.what !== 'connect') await this.queue;
  }
  get working(): boolean {
    return this.busy !== null && this.busy.what !== 'check';
  }
  private show(busy: Busy | null): void {
    this.busy = busy;
    this.d.changed?.();
  }

  private get s() {
    return this.store.state;
  }
  private cert(fp: string): Cert {
    const c = this.s.certs[fp];
    if (!c) throw new Error('Такого сертификата нет');
    return { fp, name: c.name, der: Buffer.from(c.der, 'base64') };
  }
  private yes(fp: string): boolean {
    return this.s.certs[fp]?.decision === 'yes';
  }
  private wanted(): Cert[] {
    return Object.keys(this.s.certs)
      .filter((fp) => this.yes(fp))
      .map((fp) => this.cert(fp));
  }
  /** Своё, на что согласия уже или ещё нет, а оно здесь лежит. */
  private owed(x: Seen): string[] {
    return (this.s.owned[x.inst.id] ?? []).filter((fp) => this.s.certs[fp] && !this.yes(fp));
  }
  private lies(fp: string): boolean {
    return Object.values(this.s.owned).some((l) => l.includes(fp));
  }
  private own(id: string, fps: Iterable<string>): void {
    const l = [...new Set(fps)];
    if (l.length) this.s.owned[id] = l;
    else delete this.s.owned[id];
  }
  /** Сертификат больше не нужен. Если он где-то ещё лежит, запись прячем, а не забываем: без неё его не убрать. */
  private drop(fp: string): void {
    const c = this.s.certs[fp]!;
    // Сомнение помним и после: тот же репозиторий может предложить его снова.
    if (!this.lies(fp) && !c.doubt) delete this.s.certs[fp];
    else {
      c.hidden = true;
      c.sources = [];
      // Источник его больше не предлагает: вернуть старым «Вернуть» без нового согласия нельзя.
      c.goneAt ??= new Date().toISOString();
    }
  }
  private event(icon: string, title: Label, text: Label, undo?: Undo): EventRecord {
    const e: EventRecord = { id: randomUUID(), at: new Date().toISOString(), icon, title, text, undo };
    this.s.events.unshift(e);
    return e;
  }

  // ---------- Осмотр ----------

  /** Смотрит, что стоит и кому доверяет. Ничего не меняет. */
  private async look(): Promise<void> {
    this.d.env.forget();
    const want = this.wanted();
    const seen: Seen[] = [];
    for (const target of [this.d.keychain, ...this.d.tools]) {
      const found = await target.detect();
      // Связку смотрим первой: по ней uv узнаёт, что видит сам.
      const looks = await Promise.all(
        found.map(async (inst) => ({
          inst,
          target,
          look: await target.inspect(inst, want).catch(() => UNSURE),
        })),
      );
      seen.push(...looks);
      if (target === this.d.keychain) this.chain = looks[0]?.look;
    }
    this.seen = seen;
    this.lapse();
    // Оболочка могла просто не ответить: по этому не судим.
    for (const x of seen)
      if (x.look.trouble?.kind !== 'unsure' && this.s.accepted[x.inst.id] !== this.stuck(x))
        delete this.s.accepted[x.inst.id];
    // Пометка в самом инструменте главнее нашей записи: запись могла потеряться вместе с данными.
    for (const x of seen) {
      if (x.inst.id === KEYCHAIN || x.target.whole) continue;
      const mine = (await x.target.mine(x.inst, []).catch(() => null))
        ?.map((c) => c.fp)
        .filter((fp) => this.s.certs[fp]);
      if (!mine) continue;
      // Закрытое меняет сам человек нашей командой: чего там нет, то он убрал.
      const had = x.look.trouble?.kind === 'admin' ? [] : (this.s.owned[x.inst.id] ?? []);
      this.own(x.inst.id, [...had, ...mine]);
    }
    await this.vouch();
    this.marks();
  }
  /**
   * Каким из ждущих macOS уже доверяет. Доверие, которое оставил сам Yakor, не в счёт: после обрыва сертификат лежит в
   * связке без согласия человека. Не удалось посмотреть — значит, не доверяет.
   */
  private async vouch(): Promise<void> {
    const ours = this.s.owned[KEYCHAIN] ?? [];
    const ask = Object.keys(this.s.certs)
      .filter((fp) => !this.yes(fp) && !this.s.certs[fp]!.hidden && !ours.includes(fp))
      .map((fp) => this.cert(fp));
    const has = async () => {
      const [inst] = ask.length ? await this.d.keychain.detect() : [];
      return inst ? (await this.d.keychain.inspect(inst, ask)).has : [];
    };
    const was = this.vouched;
    this.vouched = new Set(await has().catch(() => []));
    // Окно судит по снимку: со старым оно осталось бы без поля для отпечатка.
    if (was.size !== this.vouched.size || [...was].some((fp) => !this.vouched.has(fp))) this.d.changed?.();
  }
  /**
   * Согласились только потому, что macOS доверяла сама, а она перестала. Сами это доверие не возвращаем: компания могла
   * отозвать корень после взлома. Из инструментов его уберёт `tidy`.
   */
  private lapse(): void {
    if (!this.chain || this.chain.trouble) return;
    for (const [fp, c] of Object.entries(this.s.certs)) {
      if (c.decision !== 'yes' || c.by !== 'mac' || this.chain.has.includes(fp)) continue;
      // Истёкшему не верит никто: об этом сказано отдельно.
      if (Date.parse(c.to) < Date.now()) continue;
      this.withdraw(c, 'wait');
      c.lapsed = true;
      this.event('alert', say('log.lapsed', { cert: called(c) }), say('log.waits'));
    }
  }
  /** Единственное место, где согласие снимают: пометки, сделанные до него, возвращаются. */
  private withdraw(c: CertRecord, decision: 'wait' | 'no'): void {
    c.decision = decision;
    delete c.installedAt;
    delete c.by;
    if (c.wasGone) c.goneAt ??= c.wasGone;
    delete c.wasGone;
  }
  /** Доделывает за `lapse`: убирает из инструментов и говорит один раз обо всех. Кого человек убрал сам, о том молчим. */
  private async settleLapsed(): Promise<void> {
    const all = Object.entries(this.s.certs).filter(([, c]) => c.lapsed);
    if (!all.length || this.closing) return;
    await this.tidy();
    for (const [, c] of all) delete c.lapsed;
    this.store.save();
    const l = all.filter(([, c]) => c.decision === 'wait' && !c.hidden).map(([fp]) => fp);
    this.d.changed?.();
    if (!l.length) return;
    const names = l.map((fp) => called(this.s.certs[fp]!));
    this.d.notify?.({
      title: say('log.lapsed', { cert: l.length === 1 ? names[0]! : names }),
      text: l.length === 1 ? say('note.waits', { cert: names[0]! }) : say('note.waitsMany', { n: l.length }),
      go: `ask:${l[0]!}`,
    });
  }
  private proof(fp: string): Proof {
    const c = this.s.certs[fp]!;
    if (this.vouched.has(fp)) return 'mac';
    return this.given(c) ? 'soft' : 'strict';
  }
  /** Сертификат сейчас даёт сама компания: он в подключённом репозитории или в файле, и сверка его не опровергла. */
  private given(c: CertRecord): boolean {
    return !c.goneAt && !c.doubt && firm(c.via) && (c.via.how !== 'repo' || c.sources.length > 0);
  }
  /** Чему доверяет связка ключей. Нужно инструментам, которые смотрят в неё. */
  inKeychain = (): Set<string> | null => {
    const look = this.chain;
    return look && !look.trouble ? new Set(look.has) : null;
  };

  private pair(x: Seen, fp: string, off = this.s.off[x.inst.id]): Pair {
    if (!this.yes(fp)) return 'none';
    if (x.look.has.includes(fp)) return 'ok';
    if (off?.includes(fp)) return 'off';
    if (x.look.trouble) return x.look.trouble.kind;
    // Истёкшему не верит никто: исправлять нечего, а о сроке уже сказано отдельно.
    if (Date.parse(this.s.certs[fp]!.to) < Date.now()) return 'none';
    return 'lost';
  }
  private lostIn(x: Seen): string[] {
    return this.wanted()
      .map((c) => c.fp)
      .filter((fp) => this.pair(x, fp) === 'lost');
  }
  /** Отмечает новые поломки: событие и уведомление один раз на поломку. */
  private marks(): void {
    const ids = new Set(this.seen.map((x) => x.inst.id));
    for (const id of Object.keys(this.s.broken))
      if (!ids.has(id) || !this.lostIn(this.seen.find((x) => x.inst.id === id)!).length) delete this.s.broken[id];
    for (const x of this.seen) {
      const n = this.lostIn(x).length;
      if (!n && this.failed?.id === x.inst.id) this.failed = undefined;
      if (!n || this.s.broken[x.inst.id]) continue;
      this.s.broken[x.inst.id] = new Date().toISOString();
      const had = this.s.owned[x.inst.id]?.length;
      const tool = x.inst.name;
      const title = had ? say('log.lost', { tool, n }) : say('log.new', { tool });
      this.event('alert', title, say(x.inst.kind === 'java' ? 'log.javaReset' : 'log.changed'));
      this.d.notify?.({ title, text: say('note.fix') });
    }
  }

  /** Полная проверка: источники, инструменты, сайты. */
  check(o: { sources?: boolean; sites?: boolean } = {}): Promise<Outcome> {
    return this.one(async () => {
      this.show({ what: 'check' });
      try {
        if (o.sources !== false) await this.pullAll(true);
        await this.look();
        await this.recall();
        await this.tidy();
        this.certFiles();
        this.expiry();
        if (o.sites !== false) await this.visit();
        this.checkedAt = new Date().toISOString();
        this.ready = true;
        this.store.save();
        const broken = this.seen.find((x) => this.lostIn(x).length);
        const src = this.s.sources.find((x) => x.problem);
        return {
          ok: true,
          text: broken
            ? say('done.checkedLost', { tool: broken.inst.name })
            : src
              ? say('done.checkedSource', { name: src.name })
              : say('done.checked'),
        };
      } finally {
        this.show(null);
      }
    });
  }
  /** Доделывает своё: убирает остатки и собирает файлы, где изменились корни macOS. */
  private async tidy(): Promise<void> {
    if (this.store.damaged) return;
    let done = false;
    for (const x of this.seen) {
      // Из связки убираем только по просьбе: macOS спросит пароль.
      const owed = x.inst.id === KEYCHAIN ? [] : this.owed(x);
      if (owed.length && !this.shut(x))
        await this.twice(x, [], owed).then(
          () => (done = true),
          () => {},
        );
      // Только то, что работало: пропавшее возвращает человек кнопкой «Исправить».
      const mine = (this.s.owned[x.inst.id] ?? []).filter((fp) => x.look.has.includes(fp));
      if (mine.length) await x.target.refresh?.(mine.map((fp) => this.cert(fp))).catch(() => {});
    }
    if (done) await this.syncEnv();
  }
  private expiry(): void {
    const views = this.views();
    const soon = views.filter((c) => c.decision === 'yes' && c.soon);
    for (const c of soon) {
      const now = c.daysLeft >= 0 ? 'soon' : 'over';
      const title = say(`log.${now}`, { cert: c.name });
      const rec = this.s.certs[c.fp]!;
      if (rec.warned === now) continue;
      rec.warned = now;
      this.event('clock', title, now === 'soon' ? say('log.daysLeft', { n: c.daysLeft }) : say('log.noTrust'));
      // Замена уже стоит: спрашивать о ней незачем.
      if (replacement(views, c)?.decision !== 'yes') this.d.notify?.({ title, text: say('note.replace') });
    }
  }

  // ---------- Изменения ----------

  /** Одно изменение: сначала запись в журнал, потом дело, потом отметка о владельце. */
  private async change(x: Seen, add: string[], remove: string[], step?: (n: number) => void): Promise<void> {
    if (this.closing) throw new Cancelled();
    const id = x.inst.id;
    const next = [...new Set([...(this.s.owned[id] ?? []), ...add])].filter((fp) => !remove.includes(fp));
    const certs = (l: string[]) => l.map((fp) => this.cert(fp));
    this.store.begin({ tool: id, add, remove });
    try {
      const keep = next.filter((fp) => add.includes(fp) || this.yes(fp));
      await x.target.apply(x.inst, { add: certs(add), remove: certs(remove), keep: certs(keep) }, step);
      this.own(id, next);
      this.store.save();
    } catch (e) {
      await this.settle(id, add, remove);
      throw e;
    } finally {
      this.store.end();
    }
  }
  /** Изменение оборвалось: смотрим, что из него успело случиться, и записываем, что теперь наше. */
  private async settle(id: string, add: string[], remove: string[]): Promise<void> {
    const x = this.seen.find((y) => y.inst.id === id);
    const known = [...add, ...remove].filter((fp) => this.s.certs[fp]).flatMap((fp) => rootsIn(pem(this.cert(fp).der)));
    const here = (await x?.target.mine(x.inst, known).catch(() => null)) ?? null;
    const mine = new Set(this.s.owned[id] ?? []);
    // Посмотреть не вышло — считаем своим: лишняя запись безвредна, а без неё сертификат уже не убрать.
    for (const { fp } of known) {
      const lies = !here || here.some((c) => c.fp === fp);
      if (add.includes(fp) && lies) mine.add(fp);
      if (remove.includes(fp) && !lies) mine.delete(fp);
    }
    this.own(id, mine);
    this.store.save();
  }
  /** Файл поменялся на ходу: один раз пробуем заново, потом честно говорим. */
  private async twice(x: Seen, add: string[], remove: string[], step?: (n: number) => void): Promise<void> {
    try {
      await this.change(x, add, remove, step);
    } catch (e) {
      if (!(e instanceof Changed)) throw e;
      await this.change(x, add, remove, step);
    }
  }
  /** Файлы оболочки могут быть закрыты. Сертификаты уже стоят, поэтому это не сбой, а подсказка у инструмента. */
  private async syncEnv(): Promise<void> {
    const needs = this.seen
      .filter((x) => this.s.owned[x.inst.id]?.some((fp) => this.yes(fp)))
      .flatMap((x) => x.target.needs?.(x.inst) ?? []);
    const on = needs.filter((n) => !n.file || existsSync(n.file));
    try {
      for (const name of await this.d.env.sync(on)) this.unseen.add(name);
    } catch {
      this.d.env.forget();
    }
    for (const name of this.unseen) if (!on.some((n) => n.name === name)) this.unseen.delete(name);
  }
  /** Отдельные файлы для команды, которую человек выполняет с паролем администратора. */
  private certFiles(): void {
    if (this.store.damaged) return;
    const dir = join(this.d.places.yakor, 'certs');
    const want = this.seen.some((x) => x.look.trouble?.kind === 'admin') ? this.wanted() : [];
    if (existsSync(dir))
      for (const f of readdirSync(dir))
        if (!want.some((c) => f === `${c.fp.toLowerCase()}.pem`)) rmSync(join(dir, f), { force: true });
    for (const c of want) {
      const f = join(dir, `${c.fp.toLowerCase()}.pem`);
      if (!existsSync(f)) writeAtomic(f, pem(c.der), 0o644);
    }
    if (!want.length) rmSync(dir, { recursive: true, force: true });
  }
  /** Куда можно ставить: чужую настройку и закрытое не трогаем. */
  private open(x: Seen): boolean {
    const t = x.look.trouble;
    return !t || t.kind === 'unsure' || (t.kind === 'own' && !!t.command);
  }
  /** Отсюда не можем даже убрать своё. */
  private shut(x: Seen): boolean {
    return x.look.trouble?.kind === 'admin' || x.look.trouble?.kind === 'sealed';
  }

  private guard(): Outcome | null {
    return this.store.damaged ? no('damaged', say('no.damaged')) : null;
  }

  /** Согласие человека. Окно лишь передаёт введённое, сравнивает движок. */
  approve(fp: string, typed: string): Promise<Outcome> {
    return this.agree(fp, () => {
      // Отпечаток из команды самого Yakor совпадёт всегда и ничего не докажет.
      if (isOurs(typed)) return no('mismatch', say('ask.ours'));
      const got = cleanFp(typed);
      return isFp(got) && got === fp ? 'typed' : no('mismatch', say('no.mismatch'));
    });
  }
  /** Человек ввёл полный, но чужой отпечаток. Закрыть окно и обойти после этого сверку нельзя. */
  doubt(fp: string, typed: string): null {
    const rec = this.s.certs[fp];
    const got = cleanFp(typed);
    if (this.store.damaged || !rec || rec.decision === 'yes' || rec.doubt || !isFp(got) || got === fp) return null;
    rec.doubt = rec.via.how === 'file' && firm(rec.via) ? 'file' : 'other';
    this.store.save();
    this.d.changed?.();
    return null;
  }
  /**
   * Согласие без отпечатка. Можно ли так, решает движок: окно говорит только, что увидел человек. Без предупреждения
   * ставим, лишь пока macOS доверяет сертификату сама.
   */
  approveBare(fp: string, by: 'mac' | 'warned'): Promise<Outcome> {
    return this.agree(fp, async () => {
      await this.vouch();
      const proof = this.proof(fp);
      // Записываем настоящее основание, а не то, что прислало окно.
      if (proof === 'mac') return 'mac';
      return proof === 'soft' && by === 'warned' ? 'warned' : no('mismatch', say('no.proof'));
    });
  }
  private agree(
    fp: string,
    /** На чём держится согласие или почему его нет. */
    check: () => By | Outcome | Promise<By | Outcome>,
  ): Promise<Outcome> {
    const ask = (this.asking = { off: false });
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (!rec || rec.decision === 'yes') return no('gone', say('no.queue'));
      const by = await check();
      if (typeof by !== 'string') return by;
      const bad = this.unfit(fp);
      if (bad) return bad;
      this.show({ what: 'install', human: by !== 'mac' });
      try {
        return await this.install(fp, rec, ask, by);
      } finally {
        this.show(null);
      }
    });
  }
  private unfit(fp: string): Outcome | null {
    const x = split(this.cert(fp).der)[0];
    const bad = x ? refuse(x, new Date()) : 'broken';
    return bad ? no('refused', say('no.unfit', { why: why(bad) })) : null;
  }
  private async install(fp: string, rec: CertRecord, ask: { off: boolean }, by: By): Promise<Outcome> {
    await this.look();
    const want = [this.cert(fp)];
    const cert = called(rec);
    const key = this.seen[0]!;
    const has = async (x: Seen) => (await x.target.inspect(x.inst, want).catch(() => UNSURE)).has.includes(fp);
    const done: string[] = [];
    const ready = await has(key);
    // Окна с паролем может и не быть: корень уже поставил MDM. Отмена действует и тогда.
    if (ask.off) return no('cancelled', say('no.cancelled'));
    // Доверие macOS пропало за эти секунды: на него и соглашались, а своего на этом основании не даём.
    if (!ready && by === 'mac') {
      await this.vouch();
      return no('mismatch', say('no.proof'));
    }
    if (!ready) {
      try {
        await this.change(key, [fp], []);
        done.push(key.inst.id);
      } catch (e) {
        // Отмена разошлась с паролем на мгновение: доверие уже записано, и молчать об этом нельзя.
        if (this.s.owned[KEYCHAIN]?.includes(fp)) return no('late', say('no.late', { cert }));
        // Окно macOS снял сам Yakor по просьбе человека: это его отмена, а не отказ в macOS.
        if (e instanceof Cancelled) return no('cancelled', say(ask.off ? 'no.cancelled' : 'no.install'));
        return no('failed', reason(e));
      }
    }
    rec.decision = 'yes';
    rec.installedAt = new Date().toISOString();
    rec.by = by;
    // Доверие macOS сомнений не снимает: если она передумает, понадобится верный отпечаток.
    if (by === 'typed') delete rec.doubt;
    if (rec.goneAt) rec.wasGone = rec.goneAt;
    delete rec.goneAt;
    delete rec.kept;
    delete rec.hidden;
    delete rec.warned;
    const whole = (id: string) => this.seen.some((x) => x.inst.id === id && x.target.whole);
    for (const k of Object.keys(this.s.off)) if (!whole(k)) this.s.off[k] = this.s.off[k]!.filter((f) => f !== fp);
    this.store.save();
    this.show({ what: 'install' });
    const bad: Label[] = [];
    for (const x of this.seen.slice(1)) {
      // uv включается целиком: раз человек его выключил, новый сертификат этого не меняет.
      if (x.target.whole && this.s.off[x.inst.id]?.length) {
        this.s.off[x.inst.id] = [...new Set([...this.s.off[x.inst.id]!, fp])];
        continue;
      }
      if (!this.open(x) || (await has(x))) continue;
      try {
        await this.twice(x, [fp], []);
        done.push(x.inst.id);
      } catch {
        bad.push(x.inst.name);
      }
    }
    const n = done.filter((id) => id !== KEYCHAIN).length;
    const into = ready
      ? n
        ? say('log.toTools', { n })
        : say('log.had')
      : n
        ? say('log.intoTools', { n })
        : say('log.into');
    const e = this.event('shield', say(by === 'warned' ? 'log.installedBare' : 'log.installed', { cert }), into, {
      do: 'install',
      fp,
      tools: done,
    });
    await this.syncEnv();
    await this.after();
    return { ok: true, text: bad.length ? say('done.installedPart', { cert, tools: bad }) : e.title, event: e.id };
  }
  cancelInstall(): Outcome {
    this.asking.off = true;
    this.d.keychain.cancel();
    return { ok: true };
  }
  private async after(): Promise<void> {
    if (this.closing) return this.store.save();
    await this.look();
    this.certFiles();
    await this.visit();
    this.checkedAt = new Date().toISOString();
    this.store.save();
  }

  fix(): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      try {
        await this.look();
        return await this.mend(
          this.seen.map((x) => [x, this.lostIn(x)] as const).filter(([, l]) => l.length),
          'fix',
        );
      } finally {
        this.show(null);
      }
    });
  }
  private async mend(work: (readonly [Seen, string[]])[], kind: 'fix' | 'redo'): Promise<Outcome> {
    this.failed = undefined;
    if (!work.length) return { ok: true, text: say('done.nothing') };
    const tried: [Seen, string][] = [];
    /** Записано без ошибок. Подтвердил ли это сам инструмент, покажет осмотр. */
    const put = new Set<Seen>();
    let refused = false;
    let bad: { x: Seen; text: Label } | undefined;
    for (const [x, lost] of work) {
      const show = (n: number) =>
        this.show({
          what: 'fix',
          id: x.inst.id,
          tool: x.inst.name,
          step: n,
          of: lost.length,
          human: x.inst.id === KEYCHAIN,
        });
      show(1);
      try {
        tried.push(...lost.map((fp) => [x, fp] as [Seen, string]));
        await this.twice(x, lost, [], show);
        put.add(x);
        // «Настроить снова» удалось: только теперь инструмент больше не выключен.
        delete this.s.off[x.inst.id];
      } catch (e) {
        const own = this.s.owned[x.inst.id] ?? [];
        if (this.s.off[x.inst.id]) this.s.off[x.inst.id] = this.s.off[x.inst.id]!.filter((fp) => !own.includes(fp));
        if (e instanceof Cancelled) {
          refused = true;
          break;
        }
        bad = { x, text: e instanceof Changed ? say('err.changedText') : say('err.kept', { why: reason(e) }) };
      }
    }
    await this.syncEnv();
    await (this.closing ? this.look() : this.after());
    // Сделанным считаем только то, что подтвердил сам инструмент, а не то, что мы пытались сделать.
    const now = (id: string, fp: string) => {
      const x = this.seen.find((y) => y.inst.id === id);
      return x ? this.pair(x, fp) : 'none';
    };
    const sure = tried.filter(([x, fp]) => now(x.inst.id, fp) === 'ok');
    const done = tried.filter((t) => put.has(t[0]) || sure.includes(t));
    const all = sure.length === done.length;
    const tools = names([...new Set(done.map(([x]) => x.inst))]);
    const title = !all
      ? say('log.unsure', { tools })
      : tools.length === 1
        ? say('log.fixed', { tool: tools[0]! })
        : say('log.fixedMany', { tools });
    let id: string | undefined;
    if (done.length)
      id = this.event(
        'check',
        title,
        !all ? say('log.lookAgain') : tools.length === 1 ? say('log.added', { n: done.length }) : say('log.addedMany'),
        { do: kind, pairs: done.map(([x, fp]) => [x.inst.id, fp]) },
      ).id;
    const still = tried.find(([x, fp]) => now(x.inst.id, fp) === 'lost');
    if (still && !refused) bad ??= { x: still[0], text: say('err.unseen') };
    // В обзоре причина нужна, только пока инструмент и правда сломан.
    if (bad && this.s.broken[bad.x.inst.id]) this.failed = { id: bad.x.inst.id, text: bad.text };
    this.store.save();
    if (refused)
      return done.length ? no('cancelled', say('no.rest', { done: title })) : no('cancelled', say('no.change'));
    if (bad) return no('failed', say('no.fix', { tool: bad.x.inst.name }));
    return { ok: true, text: title, event: id };
  }
  /** «Настроить снова» после отмены. */
  redo(tool: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      try {
        await this.look();
        const work: [Seen, string[]][] = [];
        for (const id of tool === '*' ? Object.keys(this.s.off) : [tool]) {
          const x = this.seen.find((y) => y.inst.id === id);
          const lost = x ? (this.s.off[id] ?? []).filter((fp) => this.pair(x, fp, []) === 'lost') : [];
          if (x && lost.length) work.push([x, lost]);
          else delete this.s.off[id];
        }
        return await this.mend(work, 'redo');
      } finally {
        this.show(null);
      }
    });
  }

  decline(fp: string): Outcome | Promise<Outcome> {
    const rec = this.s.certs[fp];
    if (!rec || rec.decision !== 'wait') return no('gone', say('no.queue'));
    // После обрыва сертификат мог остаться в связке без согласия. Тогда отказ значит «убрать».
    if (this.lies(fp)) return this.remove(fp);
    rec.decision = 'no';
    const e = this.event('x', say('log.declined', { cert: called(rec) }), say('log.declinedText'), {
      do: 'decline',
      fp,
    });
    this.store.save();
    this.d.changed?.();
    return { ok: true, text: e.title, event: e.id };
  }
  /** «Оставить как есть». О лишнем доверии молчать нельзя, поэтому только для своей настройки и администратора. */
  accept(tools: string[]): Outcome {
    const all = tools.map((id) => this.seen.find((y) => y.inst.id === id));
    if (all.some((x) => x && this.owed(x).length)) return no('gone', say('no.accept'));
    const kinds = all.flatMap((x) => {
      const kind = x && this.stuck(x);
      return kind ? [{ id: x.inst.id, name: x.inst.name, kind }] : [];
    });
    if (!kinds.length) return no('gone', say('no.toolGone'));
    for (const { id, kind } of kinds) this.s.accepted[id] = kind;
    const e = this.event('check', say('log.accepted', { tool: kinds.map((k) => k.name) }), say('log.keptText'), {
      do: 'accept',
      tools: kinds.map((k) => k.id),
    });
    this.store.save();
    this.d.changed?.();
    return { ok: true, text: e.title, event: e.id };
  }
  /** Из-за чего Yakor не справится сам: по этому признаку помним, что человек оставил как есть. */
  private stuck(x: Seen): string | null {
    const t = x.look.trouble;
    if (!t || (t.kind !== 'own' && t.kind !== 'admin') || this.owed(x).length) return null;
    return typeof t.title === 'string' ? t.title : t.title.k;
  }
  gotIt(): Outcome {
    this.unseen.clear();
    this.d.changed?.();
    return { ok: true };
  }
  keep(fp: string): Outcome {
    const rec = this.s.certs[fp];
    if (!rec?.goneAt) return no('gone', say('no.inSource'));
    rec.kept = true;
    const e = this.event('check', say('log.kept', { cert: called(rec) }), say('log.keptText'), { do: 'keep', fp });
    this.store.save();
    this.d.changed?.();
    return { ok: true, text: e.title, event: e.id };
  }

  /**
   * Убирает своё из всех инструментов. Чужое, например от MDM, остаётся.
   * Сначала связка ключей: без согласия в окне macOS не меняем ничего. Дальше один сбойный инструмент не мешает
   * остальным, а остаток `tidy` уберёт при следующей проверке.
   */
  private async takeOut(
    fps: string[],
    /** Согласие есть. Решение записываем сразу: после обрыва остаток доделает `tidy`. */
    agreed: (fps: string[]) => void,
    only?: string[],
  ): Promise<Taken | Outcome> {
    await this.look();
    const tools: string[] = [];
    const left: Installation[] = [];
    let part = false;
    const ours = (x: Seen) => (this.s.owned[x.inst.id] ?? []).filter((fp) => fps.includes(fp));
    let said = false;
    const settle = () => {
      if (said) return;
      said = true;
      agreed(fps);
      this.store.save();
    };
    for (const x of this.seen) {
      if (x.inst.id !== KEYCHAIN) settle();
      const mine = ours(x);
      if (!mine.length || (only && !only.includes(x.inst.id))) continue;
      const key = x.inst.id === KEYCHAIN;
      if (this.shut(x)) {
        left.push(x.inst);
        continue;
      }
      this.show({ what: 'remove', id: x.inst.id, tool: x.inst.name, human: key });
      try {
        await this.twice(x, [], mine);
        tools.push(x.inst.id);
      } catch (e) {
        if (!key) {
          left.push(x.inst);
          continue;
        }
        const still = ours(x);
        if (still.length === mine.length)
          return e instanceof Cancelled ? no('cancelled', say('no.change')) : no('failed', reason(e));
        // Часть сертификатов человек убрать разрешил: с ними доводим до конца, остальные не трогаем.
        part = still.length > 0;
        fps = fps.filter((fp) => !still.includes(fp));
        tools.push(x.inst.id);
      }
    }
    settle();
    // Проверяем делом: кто всё ещё доверяет.
    const want = fps.map((fp) => this.cert(fp));
    const foreign: Installation[] = [];
    if (!only)
      for (const x of this.seen) {
        if (x.target.whole || left.includes(x.inst)) continue;
        const look = await x.target.inspect(x.inst, want).catch(() => UNSURE);
        if (look.has.length && !ours(x).length) foreign.push(x.inst);
      }
    const away = Object.keys(this.s.owned).filter(
      (id) => !this.seen.some((x) => x.inst.id === id) && this.s.owned[id]!.some((fp) => fps.includes(fp)),
    );
    return { fps, tools, left, foreign, part, away: [...new Set(away.map((id) => KIND[id.split(':')[0]!] ?? id))] };
  }
  private rest(r: Taken, first?: Label): Label {
    const out: Label[] = first ? [first] : [];
    if (r.left.length) out.push(say('log.left', { tools: names(r.left) }));
    if (r.foreign.length) out.push(say('log.foreign', { tools: names(r.foreign) }));
    if (!r.left.length && !r.foreign.length) out.push(this.many(r.tools));
    if (r.away.length) out.push(say('log.away', { tools: r.away }));
    return lines([...out, ...this.bye(r.tools)]);
  }
  /** Программы, запущенные раньше, помнят переменные с файлами, которых уже нет. */
  private bye(tools: string[]): Label[] {
    const env = this.seen.some(
      ({ inst, target }) => tools.includes(inst.id) && target.needs?.(inst).length && !this.s.owned[inst.id]?.length,
    );
    return env ? [this.d.env.goodbye()] : [];
  }

  remove(fp: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (!rec || (rec.decision !== 'yes' && !this.lies(fp))) return no('gone', say('no.notInstalled'));
      try {
        // Без согласия его никто не ставил, поэтому и вернуть можно только через согласие.
        const cert = called(rec);
        let gone = true;
        let by: CertRecord['by'];
        const r = await this.takeOut([fp], () => {
          // Смотрим после осмотра: macOS могла перестать ему доверять.
          gone = !!rec.goneAt || rec.decision !== 'yes';
          by = rec.by;
          this.withdraw(rec, 'no');
          if (!rec.sources.length) rec.hidden = true;
        });
        if ('ok' in r) return r;
        const e = this.event(
          'trash',
          r.left.length || r.foreign.length
            ? say('log.removedPart', { cert })
            : r.away.length
              ? say('log.removedAway', { cert, tools: r.away })
              : say('log.removed', { cert }),
          this.rest(r),
          { do: 'remove', fp, gone, by, addedAt: rec.addedAt },
        );
        await this.syncEnv();
        await this.after();
        return { ok: true, text: e.title, event: e.id };
      } finally {
        this.show(null);
      }
    });
  }
  private many(tools: string[]): Say {
    const n = tools.filter((t) => t !== KEYCHAIN).length;
    if (!tools.includes(KEYCHAIN)) return n ? say('log.fromTools', { n }) : say('log.fromList');
    return n ? say('log.fromBoth', { n }) : say('log.fromKeychain');
  }

  wipe(): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      this.wiped = undefined;
      try {
        const have = this.wanted().length;
        const was = new Set(
          Object.keys(this.s.certs).filter((fp) => this.s.certs[fp]!.decision !== 'no' || this.lies(fp)),
        );
        const r = await this.takeOut(Object.keys(this.s.certs), (fps) => {
          for (const fp of fps) {
            this.withdraw(this.s.certs[fp]!, 'no');
          }
        });
        if ('ok' in r) return r;
        const undo: Undo = {
          do: 'wipe',
          certs: r.fps.filter((fp) => was.has(fp)),
          no: r.fps.filter((fp) => !was.has(fp) && !this.s.certs[fp]!.hidden),
          sources: r.part ? [] : this.s.sources,
          off: r.part ? {} : this.s.off,
        };
        for (const fp of r.fps) {
          const c = this.s.certs[fp]!;
          if (r.part) continue;
          c.hidden = true;
          c.sources = [];
        }
        if (!r.part) {
          this.s.sources = [];
          this.s.off = {};
          this.s.accepted = {};
          this.s.broken = {};
        }
        const n = this.wanted().length;
        const e = this.event(
          'trash',
          r.part
            ? say('log.wipedSome', { n: have - n, all: have })
            : say(r.left.length ? 'log.wipedPart' : 'log.wiped'),
          this.rest(r),
          undo,
        );
        await this.syncEnv();
        if (!r.part) rmSync(this.d.places.yakor, { recursive: true, force: true });
        if (!r.part && !r.left.length && !r.foreign.length && !r.away.length)
          this.wiped = lines([say('home.wipedText'), ...this.bye(r.tools)]);
        await this.after();
        return r.part
          ? no('cancelled', say('no.restCerts', { done: e.title }))
          : { ok: true, text: e.title, event: e.id };
      } finally {
        this.show(null);
      }
    });
  }

  /** Отменяет только своё действие и не трогает то, что сделали позже. */
  undo(id: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const e = this.s.events.find((x) => x.id === id);
      if (!e?.undo || e.undone) return no('gone', say('no.undone'));
      try {
        const r = await this.back(e, e.undo);
        await this.syncEnv();
        if (!r.ok) return r;
        e.undone = true;
        await this.after();
        return r;
      } finally {
        this.show(null);
      }
    });
  }
  /** То же самое потом сделали ещё раз: старая отмена этого не трогает. */
  private later(e: EventRecord, tool: string, fp: string): boolean {
    return this.s.events.slice(0, this.s.events.indexOf(e)).some(({ undo: u, undone }) => {
      if (!u || undone) return false;
      if (u.do === 'install') return u.fp === fp && (tool === '*' || u.tools.includes(tool));
      return tool !== '*' && (u.do === 'fix' || u.do === 'redo') && u.pairs.some(([t, f]) => t === tool && f === fp);
    });
  }
  private async back(e: EventRecord, u: Undo): Promise<Outcome> {
    if (u.do === 'fix' || u.do === 'redo') {
      const at = (id: string) => this.seen.find((x) => x.inst.id === id);
      if (!u.pairs.some(([t]) => at(t))) return no('gone', say('no.toolGone'));
      const pairs = u.pairs.filter(([t, fp]) => at(t) && this.s.owned[t]?.includes(fp) && !this.later(e, t, fp));
      if (!pairs.length) return no('gone', say('no.setAgain'));
      const tools = [...new Set(pairs.map(([t]) => t))];
      for (const tool of tools) {
        // Переключатель один на все сертификаты: выключаем целиком.
        const whole = at(tool)!.target.whole;
        const fps = whole ? this.s.owned[tool]! : pairs.filter(([t]) => t === tool).map(([, fp]) => fp);
        const r = await this.takeOut(fps, () => {}, [tool]);
        if ('ok' in r) return r;
        if (r.left.length) return no('failed', say('no.file', { tool: r.left[0]!.name }));
        const off = whole ? this.wanted().map((c) => c.fp) : r.fps;
        this.s.off[tool] = [...new Set([...(this.s.off[tool] ?? []), ...off])];
        this.store.save();
      }
      return { ok: true, text: lines([say('done.switchedOff'), ...this.bye(tools)]) };
    }
    if (u.do === 'wipe') {
      this.s.sources = [...this.s.sources, ...u.sources.filter((x) => !this.s.sources.some((y) => y.id === x.id))];
      for (const fp of u.certs) {
        const c = this.s.certs[fp];
        if (!c || c.decision === 'yes') continue;
        c.decision = 'wait';
        delete c.hidden;
      }
      for (const fp of u.no ?? []) if (this.s.certs[fp]?.decision === 'no') delete this.s.certs[fp].hidden;
      // Выключенный переключатель uv остаётся выключенным. Остальное включит новое согласие.
      this.s.off = { ...u.off, ...this.s.off };
      await this.pullAll(false);
      return { ok: true, text: say('done.sourcesBack') };
    }
    if (u.do === 'accept') {
      for (const id of u.tools) delete this.s.accepted[id];
      const l = this.seen.filter((x) => u.tools.includes(x.inst.id)).map((x) => x.inst.name);
      return { ok: true, text: l.length ? say('done.acceptUndone', { tool: l }) : say('no.toolGone') };
    }
    const rec = this.s.certs[u.fp];
    if (!rec) return no('gone', say('no.certGone'));
    const cert = called(rec);
    if (u.do === 'keep') {
      delete rec.kept;
      return { ok: true, text: say('done.keepUndone', { cert }) };
    }
    if (u.do === 'decline') {
      if (rec.decision === 'no') rec.decision = 'wait';
      return { ok: true, text: say('done.waitsAgain', { cert }) };
    }
    if (u.do === 'install') {
      if (rec.decision !== 'yes') return no('gone', say('no.already'));
      if (this.later(e, '*', u.fp)) return no('gone', say('no.installedAgain'));
      const r = await this.takeOut([u.fp], () => {
        this.withdraw(rec, 'wait');
      });
      if ('ok' in r) return r;
      e.text = this.rest(r, say('log.cancelled'));
      const all = !r.left.length && !r.foreign.length;
      const done = say('done.cancelled', { cert });
      return { ok: true, text: all ? lines([done, ...this.bye(r.tools)]) : this.rest(r, done) };
    }
    if (rec.decision === 'yes') return no('gone', say('no.installed'));
    delete rec.hidden;
    await this.vouch();
    const by = u.by ?? 'typed';
    // Прежнее согласие годится, только пока держится на том же: компания могла убрать сертификат из репозитория, macOS —
    // перестать доверять, а сам он — прийти заново из другого места или не пройти сверку.
    const holds = by === 'typed' || (by === 'mac' ? this.vouched.has(u.fp) : this.proof(u.fp) !== 'strict');
    const same = !u.addedAt || u.addedAt === rec.addedAt;
    if (u.gone || rec.goneAt || rec.doubt || rec.decision !== 'no' || !same || !holds) {
      this.withdraw(rec, 'wait');
      return { ok: true, text: say('note.waits', { cert }) };
    }
    const bad = this.unfit(u.fp);
    if (bad) return bad;
    this.show({ what: 'install', human: by !== 'mac' });
    const r = await this.install(u.fp, rec, (this.asking = { off: false }), by);
    return r.ok ? { ok: true, text: say('done.returned', { cert }) } : r;
  }

  // ---------- Источники ----------

  private async get(url: string): Promise<{ got: Fetched } | { code: SourceError['code'] }> {
    const a = parseAddress(url);
    if (!a) return { code: 'wrong' };
    const had = this.fetched.get(a.url + a.rest + a.branch + a.folder);
    // «Повторить» после пустого ответа должно спросить снова.
    if (had?.got.roots.length && Date.now() - had.at < 120_000) return { got: had.got };
    try {
      const got = await this.d.git.fetch(a);
      this.fetched.clear();
      this.fetched.set(a.url + a.rest + a.branch + a.folder, { at: Date.now(), got });
      return { got };
    } catch (e) {
      return { code: e instanceof SourceError ? e.code : 'failed' };
    }
  }
  /** Что лежит по адресу. Ничего не сохраняет. */
  async preview(url: string): Promise<Preview> {
    const r = await this.get(url);
    if ('code' in r) return { ok: false, problem: r.code, certs: [], secrets: [], refused: [] };
    const { got } = r;
    return {
      ok: got.roots.length > 0,
      problem: got.roots.length ? undefined : 'empty',
      branch: short(got.branch),
      folder: short(got.folder),
      certs: got.roots.map((c) => ({ fp: c.fp, name: called(c), to: c.to })),
      secrets: got.secrets,
      refused: got.refused.map((x) => ({ name: called(x), why: why(x.why) })),
    };
  }
  connect(url: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const a = parseAddress(url);
      if (!a) return no('wrong', say('no.address'));
      this.show({ what: 'connect' });
      try {
        const r = await this.get(url);
        if ('code' in r) return no(r.code, say('no.read'));
        if (!r.got.roots.length) return no('empty', say('no.empty'));
        const same = this.s.sources.find(
          (x) =>
            x.host === a.host &&
            x.repo.toLowerCase() === a.repo.toLowerCase() &&
            x.branch === r.got.branch &&
            x.folder === r.got.folder,
        );
        if (same) return no('same', say('no.same'));
        this.wiped = undefined;
        const src: SourceRecord = {
          id: randomUUID(),
          url: a.url,
          name: capital(a.repo.split('/').at(-2) ?? a.repo),
          host: a.host,
          repo: a.repo,
          wantBranch: a.branch || a.rest ? r.got.branch : '',
          wantFolder: r.got.folder,
          branch: r.got.branch,
          folder: r.got.folder,
        };
        this.s.sources.push(src);
        const n = this.merge(src, r.got, false);
        const e = this.event(
          'branch',
          say('log.connected', { name: src.name }),
          say('log.connectedText', { n: r.got.roots.length }),
        );
        await this.after();
        return { ok: true, text: n ? say('done.connected') : e.title };
      } finally {
        this.show(null);
      }
    });
  }
  disconnect(id: string): Promise<Outcome> {
    return this.one(() => {
      const src = this.s.sources.find((x) => x.id === id);
      if (!src) return Promise.resolve(no('gone', say('no.sourceGone')));
      this.s.sources = this.s.sources.filter((x) => x !== src);
      for (const [fp, c] of Object.entries(this.s.certs)) {
        c.sources = c.sources.filter((x) => x !== id);
        // Установленные остаются: отключить источник не значит перестать доверять.
        if (!c.sources.length && c.via.how === 'repo' && c.decision !== 'yes') this.drop(fp);
      }
      this.event('branch', say('log.disconnected', { name: src.name }), say('log.disconnectedText'));
      this.store.save();
      this.d.changed?.();
      return Promise.resolve<Outcome>({ ok: true, text: say('done.disconnected', { name: src.name }) });
    });
  }
  retrySource(id: string): Promise<Outcome> {
    return this.one(async () => {
      const src = this.s.sources.find((x) => x.id === id);
      if (!src) return no('gone', say('no.sourceGone'));
      this.show({ what: 'check' });
      try {
        await this.pull(src);
        // Человек сам увидел отказ: записываем сразу, а уведомлять уже не о чем.
        if (src.problem && !PASSING.has(src.problem.code)) this.lostSource(src, true);
        await this.vouch();
        this.announce(false);
        return src.problem ? no(src.problem.code, say('no.access')) : { ok: true, text: say('done.access') };
      } finally {
        this.show(null);
      }
    });
  }
  /** `tell` — проверка идёт сама. В ответ на действие человека уведомления не нужны: он и так смотрит в окно. */
  private async pullAll(tell: boolean): Promise<void> {
    for (const src of [...this.s.sources]) await this.pull(src);
    await this.vouch();
    this.announce(tell);
  }
  /** Одно уведомление на каждый вид новостей. Говорим после всех источников: сертификат мог переехать из одного в другой. */
  private announce(tell: boolean): void {
    const fresh = [...this.news.fresh].filter((fp) => this.s.certs[fp]?.decision === 'wait');
    const gone = [...this.news.gone].filter(([fp]) => this.s.certs[fp]?.goneAt);
    this.news = { fresh: new Set(), gone: new Map() };
    for (const [fp, text] of gone) this.event('shield', say('log.gone', { cert: called(this.s.certs[fp]!) }), text);
    const deaf = this.s.sources.filter((src) => this.lostSource(src));
    // Сначала запоминаем, что сказали: выход посреди проверки не должен повторить уведомление.
    this.store.save();
    if (!tell) return;
    const n = fresh.length;
    if (n === 1)
      this.d.notify?.({
        title: say('note.fresh'),
        text: say(this.vouched.has(fresh[0]!) ? 'note.ready' : 'note.waits', {
          cert: called(this.s.certs[fresh[0]!]!),
        }),
        go: `ask:${fresh[0]!}`,
      });
    if (n > 1)
      this.d.notify?.({
        title: say('note.freshMany'),
        text: say('note.waitsMany', { n }),
        go: `ask:${fresh[0]!}`,
      });
    const m = gone.length;
    if (m === 1)
      this.d.notify?.({
        title: say('note.gone'),
        text: say('note.goneText', { cert: called(this.s.certs[gone[0]![0]]!) }),
      });
    if (m > 1) this.d.notify?.({ title: say('note.goneMany'), text: say('note.goneManyText', { n: m }) });
    if (deaf.length === 1) this.d.notify?.({ title: this.unread(deaf[0]!), text: say('note.unread') });
    if (deaf.length > 1)
      this.d.notify?.({
        title: say('note.unreadMany', { n: deaf.length }),
        text: say('note.list', { names: deaf.map((x) => this.label(x)) }),
      });
  }
  /** Имя источника — это владелец. У двух репозиториев одной компании оно общее, тогда показываем полный путь. */
  private label(src: SourceRecord): string {
    return this.s.sources.some((x) => x !== src && x.name === src.name) ? short(src.repo) : short(src.name);
  }
  private unread(src: SourceRecord): Say {
    return say(src.problem?.code === 'denied' ? 'log.denied' : 'log.unread', { name: this.label(src) });
  }
  /**
   * Пора ли сказать, что источник не читается: без этого человек думал бы, что новых сертификатов просто нет.
   * Без сети ждём сутки и ещё три неудачи после них: ноутбук мог проспать выходные и проснуться до VPN.
   */
  private lostSource(src: SourceRecord, now = false): boolean {
    const p = src.problem;
    if (!p) return false;
    const kind = PASSING.has(p.code) ? 'net' : 'hard';
    if (p.told === 'hard' || p.told === kind) return false;
    if (!now && (p.fails ?? 0) < (kind === 'hard' ? 2 : 3)) return false;
    const first = !p.told;
    p.told = kind;
    this.event('alert', this.unread(src), say('log.unreadText'));
    return first;
  }
  /** Запоминает, что не подошло, и пишет в историю о новом. */
  private skip(src: SourceRecord, got: Fetched, tell: boolean): void {
    const all: Skipped[] = [
      ...got.secrets.map((name) => ({ name, why: 'secret' as const })),
      // Об истёкшем, который уже в списке, говорит сам список.
      ...got.refused.filter((x) => !x.fp || !this.s.certs[x.fp]),
    ].slice(0, MAX_SKIPPED);
    const key = (x: Skipped) => x.fp ?? `${x.why} ${x.name}`;
    const had = src.skipped && new Set(src.skipped.map(key));
    src.skipped = all;
    const fresh = tell && had ? all.filter((x) => !had.has(key(x))) : [];
    const [one] = fresh;
    if (!one) return;
    const name = this.label(src);
    if (fresh.length === 1)
      return void this.event(
        'branch',
        say('log.skipped', { file: called(one) }),
        say('log.skippedWhy', { name, why: why(one.why) }),
      );
    const list = fresh.slice(0, 3).map((x) => say('log.file', { file: called(x), why: why(x.why) }));
    const more = fresh.length - list.length;
    this.event(
      'branch',
      say('log.skippedMany', { name, n: fresh.length }),
      more ? say('log.more', { list, n: more }) : say('log.list', { list }),
    );
  }
  private async pull(src: SourceRecord): Promise<void> {
    const a = parseAddress(src.url);
    if (!a) return;
    try {
      const got = await this.d.git.fetch(a, { branch: src.wantBranch, folder: src.wantFolder });
      src.branch = got.branch;
      src.checkedAt = new Date().toISOString();
      if (src.problem?.told)
        this.event('branch', say('log.readAgain', { name: this.label(src) }), say('log.readAgainText'));
      delete src.problem;
      this.merge(src, got, true);
    } catch (e) {
      // Недоступный источник ничего не удаляет.
      const code = e instanceof SourceError ? e.code : 'failed';
      const p = src.problem;
      const net = PASSING.has(code);
      // Сеть и отказ — разные причины, у каждой свой счёт.
      const same = !!p && PASSING.has(p.code) === net;
      const since = same ? p.since : new Date().toISOString();
      src.problem = {
        code,
        since,
        fails: (same ? (p.fails ?? 0) : 0) + (!net || Date.now() - Date.parse(since) >= DAY ? 1 : 0),
        told: p?.told,
      };
    }
  }
  /** Сводит источник с тем, что уже известно. Возвращает число новых сертификатов. */
  private merge(src: SourceRecord, got: Fetched, tell: boolean): number {
    src.commit = got.commit;
    src.checkedAt = new Date().toISOString();
    this.skip(src, got, tell);
    const via: Via = { how: 'repo', name: src.name, repo: src.repo, host: hostName(src.host) };
    const author = got.commit.author && say('log.author', { name: got.commit.author });
    let fresh = 0;
    for (const r of got.roots) {
      const c = this.s.certs[r.fp];
      if (c) {
        // Нашёлся сам, а теперь лежит у компании: этот источник надёжнее.
        if (c.via.how === 'found' || (!firm(c.via) && c.decision !== 'yes')) c.via = via;
        if (!c.sources.includes(src.id)) c.sources.push(src.id);
        delete c.goneAt;
        delete c.wasGone;
        delete c.kept;
        if (!c.hidden) continue;
        // Источник подключили заново: старый отказ был про прежний.
        delete c.hidden;
        if (c.decision === 'no') c.decision = 'wait';
        if (c.decision !== 'wait') continue;
        fresh++;
        if (tell) this.news.fresh.add(r.fp);
        continue;
      }
      fresh++;
      this.s.certs[r.fp] = {
        ...this.record(r, via),
        sources: [src.id],
        commit: got.commit,
      };
      if (!tell) continue;
      this.event('shield', say('log.found', { cert: called(r) }), author || say('log.waits'));
      this.news.fresh.add(r.fp);
    }
    for (const [fp, c] of Object.entries(this.s.certs)) {
      if (!c.sources.includes(src.id) || got.roots.some((r) => r.fp === fp)) continue;
      // Файл на месте, просто срок вышел: компания его не убирала.
      if (got.refused.some((r) => r.fp === fp && r.why === 'expired')) continue;
      c.sources = c.sources.filter((x) => x !== src.id);
      if (c.sources.length || c.via.how !== 'repo') continue;
      if (c.decision !== 'yes') {
        this.drop(fp);
        continue;
      }
      c.goneAt = new Date().toISOString();
      this.news.gone.set(fp, author || src.name);
    }
    return fresh;
  }
  private record(r: Root, via: Via): CertRecord {
    return {
      der: r.der.toString('base64'),
      name: r.name,
      from: r.from,
      to: r.to,
      limited: r.limited,
      decision: 'wait',
      sources: [],
      via,
      addedAt: new Date().toISOString(),
    };
  }

  /**
   * Корни ждут сверки. Возвращает первый, который надо сверить, или пусто, если все уже установлены. Зовём только
   * изнутри `one`: сама в очередь не встаёт, иначе та ждала бы саму себя.
   */
  private enqueue(roots: Root[], via: Via): string {
    let first = '';
    for (const root of roots) {
      const c = this.s.certs[root.fp];
      if (c && !c.hidden) {
        if (c.decision !== 'yes') {
          first ||= root.fp;
          // Yakor нашёл его сам, репозиторий его убрал или отпечаток не совпал, а теперь человеку прислали файл. Тот же
          // файл второй раз ничего не меняет, и живой репозиторий на файл тоже.
          if (firm(via) && c.doubt !== 'file' && !this.given(c)) {
            c.via = via;
            delete c.goneAt;
            delete c.doubt;
          }
        }
        continue;
      }
      this.s.certs[root.fp] = {
        ...this.record(root, via),
        ...(c?.doubt && (c.doubt === 'file' || !firm(via)) && { doubt: c.doubt }),
      };
      first ||= root.fp;
    }
    this.wiped = undefined;
    this.store.save();
    this.d.changed?.();
    return first;
  }

  /** Файл выбирает человек в окне системы; путь приходит от main, а не от страницы. */
  async addFile(path: string): Promise<Picked> {
    const stop = this.guard();
    if (stop) return stop;
    let body: Buffer;
    try {
      if (statSync(path).size > MAX_FILE) return no('big', say('no.big'));
      body = readFileSync(path);
    } catch {
      return no('read', say('no.unreadable'));
    }
    const r = readCerts(path, body);
    if (r.secret) return no('secret', say('no.secret'));
    if (r.roots.length)
      return this.one(async () => {
        const site = split(body).some((x) => x && !x.ca);
        const fp = this.enqueue(r.roots, { how: 'file', name: visible(basename(path)), ...(site && { site }) });
        await this.vouch();
        return fp ? { ok: true, fp } : no('same', say('no.installed'));
      });
    const wrong = wrongFile(body, r.refused);
    if (!wrong) return no('refused', say('no.noCerts'));
    if (wrong !== 'below') return { ...no('refused', say('wrong.title')), wrong };
    // Корня в файле нет, но по нему видно, кто выше.
    const all = split(body)
      .flatMap((x) => (x ? [x] : []))
      .slice(0, MOST);
    const start = lowest(all)!;
    const links = [start, ...all.filter((x) => x !== start)].map((x) => ({ x, from: 'file' as const }));
    const found = await this.seek(this.finder.start(whoseOf(start), () => Promise.resolve(links)));
    return { ...no('refused', say('wrong.title')), found };
  }

  // ---------- Поиск корня ----------

  /** Ищет вне очереди: сеть отвечает долго, а установка ждать не должна. В очередь встаёт только запись. */
  private readonly finder = new Finder({
    known: () => Object.keys(this.s.certs).flatMap((fp) => split(this.cert(fp).der).flatMap((x) => (x ? [x] : []))),
    all: () => this.d.keychain.all(),
    allowed: (url) => this.d.issuer.allowed(url),
    get: (url, signal) => this.d.issuer.get(url, signal),
    unfit: (x, why) => ({ is: 'unfit', wrong: wrongOf(x, why) }),
    add: (x, via, still) =>
      this.one(async (): Promise<Found> => {
        // Очередь могла быть занята полминуты, и за это время человек передумал.
        if (!still()) return OFF;
        const stop = this.guard();
        if (stop && !stop.ok) return { is: 'no', text: stop.text };
        const roots = readCerts('root.der', Buffer.from(x.raw)).roots;
        const whose = via.how === 'chain' ? via.name : '';
        const fp = this.enqueue(roots, via);
        await this.vouch();
        return fp ? { is: 'root', fp, whose } : { is: 'have', name: called({ name: roots[0]!.name }), whose };
      }),
  });
  async find(input: string): Promise<Found> {
    const stop = this.guard();
    if (stop && !stop.ok) return { is: 'no', text: stop.text };
    const url = siteUrl(input, true);
    if (!url) return { is: 'wrong' };
    const sent = async (signal: AbortSignal) =>
      (await siteCerts(url, signal)).all.map((x) => ({ x, from: 'site' as const }));
    const found = await this.seek(this.finder.start(short(new URL(url).host), sent));
    // В настройках этот адрес уже не «неизвестный»: его корень ждёт сверки.
    if (found.is === 'root' && this.s.sites.includes(url)) {
      this.roots.set(url, found.fp);
      this.d.changed?.();
    }
    return found;
  }
  private seek(found: Promise<Found>): Promise<Found> {
    return found.catch((e: unknown) => ({ is: 'no', text: reason(e) }));
  }
  findLoad(id: string): Promise<Found> {
    return this.seek(this.finder.load(id));
  }
  cancelFind(): null {
    this.finder.cancel();
    return null;
  }

  // ---------- Сайты и настройки ----------

  private async visit(): Promise<void> {
    if (!this.s.sites.length) return this.siteTrouble.clear();
    const known = Object.keys(this.s.certs).map((fp) => this.cert(fp));
    await Promise.all(this.s.sites.map(async (u) => this.roots.set(u, await siteRoot(u, known))));
    if (this.d.open === false) return;
    const proxy = await this.d.env.proxy();
    const next = new Map<string, { url: string; bad: 'trust' | 'cert' }>();
    for (const url of this.s.sites) {
      const fp = this.roots.get(url) ?? '';
      if (this.s.certs[fp]?.decision !== 'yes') continue;
      await Promise.all(
        this.seen.map(async (x) => {
          if (this.pair(x, fp) !== 'ok') return;
          const v = await openWith(this.d.run, this.d.places, x.inst, url, proxy).catch(() => 'skip' as const);
          if (v === 'trust' || v === 'cert') next.set(x.inst.id, { url, bad: v });
        }),
      );
    }
    this.siteTrouble = next;
  }
  addSite(input: string): Promise<Outcome> {
    const url = siteUrl(input);
    if (!url) return Promise.resolve(no('wrong', say('no.site')));
    if (this.s.sites.includes(url)) return Promise.resolve(no('same', say('no.siteSame')));
    this.s.sites.push(url);
    this.store.save();
    this.d.changed?.();
    return this.one(async () => {
      await this.visit();
      this.d.changed?.();
      return { ok: true };
    });
  }
  removeSite(url: string): Outcome {
    this.s.sites = this.s.sites.filter((x) => x !== url);
    this.roots.delete(url);
    for (const [k, v] of this.siteTrouble) if (v.url === url) this.siteTrouble.delete(k);
    this.store.save();
    this.d.changed?.();
    return { ok: true };
  }
  settings(p: Partial<Settings>): Outcome {
    Object.assign(this.s.settings, p);
    this.store.save();
    this.d.changed?.();
    return { ok: true };
  }
  /** Человек решил начать заново после нечитаемого файла. */
  async reset(): Promise<Outcome> {
    await this.one(async () => {
      if (!this.store.damaged) return;
      await this.look();
      await this.recover();
      this.store.reset();
    });
    await this.check();
    return { ok: true };
  }

  /** Первый запуск или папку с данными удалили. Пока не осмотрелись, ничего не записываем. */
  private async recall(): Promise<void> {
    if (!this.blank) return;
    if (!Object.keys(this.s.certs).length) await this.recover();
    this.blank = false;
  }
  /** Данных нет, а сертификаты на Mac могли остаться. Собираем список по своим записям в инструментах. */
  private async recover(): Promise<void> {
    const found = new Map<string, Root>();
    const at = new Map<string, string[]>();
    const take = async (x: Seen, known: Root[]) => {
      // В чужие руки эти файлы попасть могли, поэтому правила те же, что для репозитория. Истёкший берём: его нужно убрать.
      const fits = ({ der }: Root) => [null, 'expired'].includes(refuse(split(der)[0]!, new Date()));
      const mine = ((await x.target.mine(x.inst, known).catch(() => null)) ?? []).filter(fits);
      if (mine.length) at.set(x.inst.id, mine.map((c) => c.fp)); // prettier-ignore
      return mine;
    };
    const [key, ...rest] = this.seen;
    for (const x of rest) if (!x.target.whole) for (const c of await take(x, [])) found.set(c.fp, c);
    if (!found.size) return;
    const known = [...found.values()];
    const kept = await take(key!, known);
    // Установленным считаем только то, чему верит сама macOS: на это когда-то дали пароль. Остальное уберёт `tidy`.
    const { has } = await key!.target.inspect(key!.inst, known);
    has.push(...kept.map((c) => c.fp));
    for (const x of rest) if (x.target.whole) await take(x, known.filter((c) => has.includes(c.fp))); // prettier-ignore
    for (const c of known)
      this.s.certs[c.fp] = {
        ...this.record(c, { how: 'found' }),
        ...(has.includes(c.fp)
          ? {
              decision: 'yes',
              installedAt: new Date().toISOString(),
              // Не мы его ставили в связку: согласие держится на чужом доверии.
              ...(!kept.some((k) => k.fp === c.fp) && { by: 'mac' }),
            }
          : { decision: 'no', hidden: true }),
      };
    for (const [id, fps] of at) this.own(id, fps);
  }

  /** Старт: сверяем начатое в прошлый раз с тем, что есть. Окно с паролем само не появляется. */
  async start(): Promise<void> {
    await this.one(async () => {
      // Без данных журнал не сверить: оставляем его, пока человек не решит.
      const p = this.store.damaged ? null : this.store.pending();
      await this.look();
      if (p) {
        const x = this.seen.find((y) => y.inst.id === p.tool);
        x?.target.sweep?.(x.inst);
        // Сертификат мог успеть встать, а согласие не записаться: спрашиваем заново, но помним, что он наш.
        await this.settle(p.tool, p.add, p.remove);
        this.store.end();
        // Оставленное Yakor до сверки с журналом выглядело чужим.
        await this.vouch();
      }
      if (!this.store.damaged) {
        await this.recall();
        await this.syncEnv();
        this.store.save();
      }
    }).catch(() => {
      // Не вышло осмотреться: ничего не меняем и не записываем, следующая проверка попробует снова.
    });
    this.ready = true;
    this.d.changed?.();
  }

  watched(): string[] {
    return this.seen.flatMap((x) => (this.s.owned[x.inst.id]?.length ? (x.target.watch?.(x.inst) ?? []) : []));
  }

  // ---------- Что видит окно ----------

  private views(): CertView[] {
    const now = Date.now();
    // Порядок групп одинаковый на всех языках: репозитории, файлы, найденное.
    const rank = (c: CertView) => (c.source ? -1 : ['repo', 'file', 'chain', 'found'].indexOf(c.via.how));
    const name = new Map(this.s.sources.map((x) => [x.id, this.label(x)]));
    const group = (c: CertView) => (c.source && name.get(c.source)) ?? c.group;
    /** Где он сейчас, а убранный — откуда убрали, если тот репозиторий ещё подключён. */
    const home = (c: CertRecord) =>
      this.s.sources.find((x) => c.sources.includes(x.id)) ??
      this.s.sources.find((x) => c.via.how === 'repo' && x.repo === c.via.repo && hostName(x.host) === c.via.host);
    return Object.entries(this.s.certs)
      .filter(([, c]) => !c.hidden)
      .map(([fp, c]) => {
        const from = Date.parse(c.from);
        const to = Date.parse(c.to);
        const daysLeft = Math.floor((to - now) / DAY);
        const past = Math.min(100, Math.max(0, Math.round(((now - from) / (to - from)) * 100)));
        const { limited, decision, via, commit, installedAt, goneAt, kept } = c;
        return {
          fp,
          name: called(c),
          from: c.from,
          to: c.to,
          daysLeft,
          past,
          soon: daysLeft <= SOON,
          limited,
          decision,
          proof: this.proof(fp),
          doubt: c.doubt,
          via,
          group: via.how === 'repo' ? `repo ${via.name}` : via.how,
          source: home(c)?.id,
          commit,
          installedAt,
          goneAt,
          kept,
        };
      })
      .sort((a, b) => rank(a) - rank(b) || group(a).localeCompare(group(b), 'en') || b.from.localeCompare(a.from));
  }
  /** Что сказать про инструмент, с которым Yakor не справится сам. */
  private trouble(x: Seen, yes: string[]): ToolView['trouble'] {
    const owed = this.owed(x);
    const t = x.look.trouble;
    if (owed.length) {
      const certs = owed.map((fp) => called(this.s.certs[fp]!));
      if (x.inst.id === KEYCHAIN)
        return {
          kind: 'left',
          title: say('trouble.torn'),
          text: say('trouble.tornText', { certs }),
          fp: owed[0],
          certs,
        };
      return {
        kind: 'left',
        title: say('trouble.left'),
        text: say(this.shut(x) ? 'trouble.leftAdmin' : 'trouble.leftText', { certs }),
        command: this.shut(x) ? x.target.removal?.(x.inst, owed) : undefined,
      };
    }
    if (t && (!yes.length || yes.some((fp) => !x.look.has.includes(fp)))) return t;
    const site = this.siteTrouble.get(x.inst.id);
    if (!site) return undefined;
    const host = new URL(site.url).host;
    return {
      kind: 'site',
      title: say('trouble.site'),
      text: say(site.bad === 'cert' ? 'trouble.siteCert' : 'trouble.siteTrust', { host }),
    };
  }
  /** Язык, на котором Yakor говорит сейчас: выбор человека или язык macOS. */
  get lang(): Lang {
    return this.s.settings.lang === 'auto' ? this.d.lang : this.s.settings.lang;
  }
  snapshot(): Snapshot {
    const certs = this.views();
    const yes = Object.keys(this.s.certs).filter((fp) => this.yes(fp));
    const tools = this.seen.map((x): ToolView => {
      const { id, kind, name, detail, who, where, versions } = x.inst;
      const pairs = Object.fromEntries(certs.map((c) => [c.fp, this.pair(x, c.fp)]));
      const trouble = this.trouble(x, yes);
      const accepted = !!this.s.accepted[id] && this.s.accepted[id] === this.stuck(x);
      return { id, kind, name, detail, who, where, versions, ...x.target.words(x.inst), trouble, accepted, pairs };
    });
    const at = Object.entries(this.s.broken).sort((a, b) => a[1].localeCompare(b[1]))[0];
    const last = this.seen.find((x) => x.inst.id === at?.[0]);
    const sites = this.s.sites.map((url): SiteView => {
      const root = this.roots.get(url) ?? 'wait';
      const c = this.s.certs[root];
      return { url, root, name: c && called(c) };
    });
    return {
      ready: this.ready,
      first: !this.s.sources.length && !certs.length && !this.s.events.length,
      damaged: this.store.damaged,
      checkedAt: this.checkedAt,
      system: this.d.system,
      tools,
      certs,
      sources: this.s.sources.map((x) => ({
        id: x.id,
        name: this.label(x),
        host: hostName(x.host),
        repo: short(x.repo),
        branch: short(x.branch),
        folder: short(x.folder),
        // Один сертификат может лежать в двух репозиториях, а в списке он показан один раз.
        certs: certs.filter((c) => c.source === x.id || this.s.certs[c.fp]!.sources.includes(x.id)).length,
        commit: x.commit,
        checkedAt: x.checkedAt,
        problem: x.problem && { code: x.problem.code, since: x.problem.since, told: !!x.problem.told },
        skipped: (x.skipped ?? []).slice(0, 5).map((f) => ({ name: called(f), why: why(f.why) })),
        skippedAll: x.skipped?.length ?? 0,
      })),
      events: this.s.events.slice(0, 200).map((e) => ({
        id: e.id,
        at: e.at,
        icon: e.icon,
        title: e.title,
        text: e.text,
        undone: e.undone,
        back: e.undo ? (e.undo.do === 'remove' || e.undo.do === 'wipe' ? 'return' : 'undo') : undefined,
      })),
      sites,
      settings: this.s.settings,
      lang: this.lang,
      macLang: this.d.lang,
      // Удалённые инструменты не в счёт: убирать в них нечего.
      mine: this.seen.some((x) => this.s.owned[x.inst.id]?.length),
      fresh: this.seen
        .filter((x) => x.target.needs?.(x.inst).some((n) => this.unseen.has(n.name)))
        .filter((x) => {
          const l = yes.map((fp) => this.pair(x, fp));
          return l.includes('ok') && l.every((p) => p === 'ok' || p === 'none');
        })
        .map((x) => x.inst.id),
      wiped: certs.length || this.s.sources.length ? undefined : this.wiped,
      busy: this.busy,
      broken: last && at ? { tool: last.inst.name, at: at[1] } : undefined,
      failed: this.failed,
    };
  }
}
