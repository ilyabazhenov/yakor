import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { MAX_FILE, pem, readCerts, refuse, rootsIn, split, type Refusal, type Root } from '../core/cert.ts';
import { certsN, cleanFp, isFp, plural, visible } from '../core/text.ts';
import { writeAtomic } from '../platform/files.ts';
import type { Places } from '../platform/places.ts';
import {
  Cancelled,
  Changed,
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
import type {
  Busy,
  CertView,
  Outcome,
  Pair,
  Preview,
  Settings,
  SiteView,
  Snapshot,
  ToolView,
} from '../shared/model.ts';
import { openWith, siteRoot, siteUrl } from './sites.ts';
import { Store, type CertRecord, type EventRecord, type Skipped, type SourceRecord, type Undo } from './store.ts';

const DAY = 86_400_000;
export const SOON = 30;
export const WHY: Record<Refusal, string> = {
  broken: 'файл повреждён',
  'not-ca': 'это сертификат сайта, а не корневой',
  'not-root': 'это промежуточный сертификат, его присылает сам сайт',
  'bad-signature': 'подпись не сошлась',
  'weak-key': 'слишком короткий ключ',
  expired: 'срок закончился',
  'not-yet': 'ещё не начал действовать',
};
const SKIP: Record<Skipped['why'], string> = { ...WHY, secret: 'в файле может быть закрытый ключ' };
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
  title: string;
  text: string;
}
export interface Deps {
  store: Store;
  keychain: Keys;
  /** Все остальные инструменты, по порядку на экране. */
  tools: Target[];
  env: Env;
  git: GitSource;
  run: Run;
  places: Places;
  system: string;
  changed?: () => void;
  notify?: (n: Note) => void;
  /** Проверять сайты самими инструментами. В тестах выключено там, где это не нужно. */
  open?: boolean;
}

const UNSURE: Look = {
  has: [],
  trouble: {
    kind: 'unsure',
    title: 'Не проверен',
    text: 'Yakor не смог посмотреть, чему доверяет этот инструмент. Он попробует снова при следующей проверке.',
  },
};
/** Сертификаты, которые Yakor поставил раньше, а запись о них потерялась. */
const FOUND = 'На этом Mac';
/** Свои ошибки уже написаны для человека, а в словах системы бывают пути и имена. */
const reason = (e: unknown): string =>
  e instanceof Changed
    ? 'файл менялся в то же время'
    : e instanceof Error && !('code' in e)
      ? e.message
      : 'файл не удалось изменить';
/** Как назвать инструмент, которого сейчас на Mac нет. */
const KIND: Record<string, string> = { node: 'Node.js', java: 'Java', python: 'Python', uv: 'uv', brew: 'Homebrew' };
/** Что вышло из просьбы убрать. */
interface Taken {
  fps: string[];
  tools: string[];
  /** Своё, которое убрать не удалось. */
  left: string[];
  /** Доверяют и дальше: сертификат там поставил не Yakor. */
  foreign: string[];
  /** Инструменты, которых сейчас на Mac нет. */
  away: string[];
  /** Согласие дали не на всё. */
  part: boolean;
}
const no = (code: string, text: string): Outcome => ({ ok: false, code, text });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export class Engine {
  private readonly d: Deps;
  private readonly store: Store;
  private seen: Seen[] = [];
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
  /** Что изменилось в источниках за эту проверку. Уведомление одно на всё, а не на каждый сертификат. */
  private news = { fresh: new Set<string>(), gone: new Map<string, string>() };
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
    const go = () => (this.closing ? Promise.reject(new Error('closing')) : work());
    const next = this.queue.then(go, go);
    this.queue = next.catch(() => {});
    return next;
  }
  /** Приложение закрывают: окно с паролем снимаем, начатое изменение дописываем, остального не ждём. */
  async close(): Promise<void> {
    this.closing = true;
    this.cancelInstall();
    if (this.working && this.busy?.what !== 'connect') await this.queue;
  }
  get working(): boolean {
    return this.busy !== null && this.busy.what !== 'check';
  }
  private say(busy: Busy | null): void {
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
    if (!this.lies(fp)) delete this.s.certs[fp];
    else {
      c.hidden = true;
      c.sources = [];
      // Источник его больше не предлагает: вернуть старым «Вернуть» без нового согласия нельзя.
      c.goneAt ??= new Date().toISOString();
    }
  }
  private event(icon: string, title: string, text: string, undo?: Undo): EventRecord {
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
      if (target === this.d.keychain) this.seen = seen.slice();
    }
    this.seen = seen;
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
    this.marks();
  }
  /** Чему доверяет связка ключей. Нужно инструментам, которые смотрят в неё. */
  inKeychain = (): Set<string> | null => {
    const look = this.seen.find((x) => x.inst.id === KEYCHAIN)?.look;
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
      if (!n && this.failed?.tool === x.inst.name) this.failed = undefined;
      if (!n || this.s.broken[x.inst.id]) continue;
      this.s.broken[x.inst.id] = new Date().toISOString();
      const had = this.s.owned[x.inst.id]?.length;
      const title = had
        ? `${x.inst.name}: ${plural(n, 'пропал', 'пропали', 'пропало')} ${certsN(n)}`
        : `${x.inst.name} ещё не доверяет сертификатам компании`;
      this.event(
        'alert',
        title,
        x.inst.kind === 'java'
          ? 'Список сертификатов Java сбросился или Java новая'
          : 'Настройка изменилась не в Yakor',
      );
      this.d.notify?.({ title, text: 'Откройте Yakor, чтобы исправить' });
    }
  }

  /** Полная проверка: источники, инструменты, сайты. */
  check(o: { sources?: boolean; sites?: boolean } = {}): Promise<Outcome> {
    return this.one(async () => {
      this.say({ what: 'check' });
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
            ? `Проверено. ${broken.inst.name} не доверяет сертификатам`
            : src
              ? `Проверено. К «${src.name}» нет доступа`
              : 'Проверено, новых поломок нет',
        };
      } finally {
        this.say(null);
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
    const soon = this.views().filter((c) => c.decision === 'yes' && c.soon);
    for (const c of soon) {
      const title = c.daysLeft >= 0 ? `${c.name} скоро истечёт` : `${c.name} истёк`;
      const now = c.daysLeft >= 0 ? 'soon' : 'over';
      const rec = this.s.certs[c.fp]!;
      if (rec.warned === now) continue;
      rec.warned = now;
      this.event(
        'clock',
        title,
        c.daysLeft >= 0
          ? `Осталось ${c.daysLeft} ${plural(c.daysLeft, 'день', 'дня', 'дней')}`
          : 'Инструменты больше ему не верят',
      );
      this.d.notify?.({ title, text: 'Спросите команду безопасности о замене' });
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
    try {
      await this.d.env.sync(needs.filter((n) => !n.file || existsSync(n.file)));
    } catch {
      this.d.env.forget();
    }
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
    return this.store.damaged ? no('damaged', 'Данные Yakor не прочитались. Сначала решите, что с ними делать') : null;
  }

  /** Согласие человека. Окно лишь передаёт введённое, сравнивает движок. */
  approve(fp: string, typed: string): Promise<Outcome> {
    const ask = (this.asking = { off: false });
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (!rec || rec.decision === 'yes') return no('gone', 'Этого сертификата уже нет в очереди');
      const got = cleanFp(typed);
      if (!isFp(got) || got !== fp) return no('mismatch', 'Отпечатки разные');
      const bad = this.unfit(fp);
      if (bad) return bad;
      this.say({ what: 'install', human: true });
      try {
        return await this.install(fp, rec, ask);
      } finally {
        this.say(null);
      }
    });
  }
  private unfit(fp: string): Outcome | null {
    const x = split(this.cert(fp).der)[0];
    const why = x ? refuse(x, new Date()) : 'broken';
    return why ? no('refused', `Сертификат не подходит: ${WHY[why]}`) : null;
  }
  private async install(fp: string, rec: CertRecord, ask: { off: boolean }): Promise<Outcome> {
    await this.look();
    const want = [this.cert(fp)];
    const key = this.seen[0]!;
    const has = async (x: Seen) => (await x.target.inspect(x.inst, want).catch(() => UNSURE)).has.includes(fp);
    const done: string[] = [];
    const ready = await has(key);
    // Окна с паролем может и не быть: корень уже поставил MDM. Отмена действует и тогда.
    if (ask.off) return no('cancelled', 'Вы отменили установку. Ничего не изменилось');
    if (!ready) {
      try {
        await this.change(key, [fp], []);
        done.push(key.inst.id);
      } catch (e) {
        // Отмена разошлась с паролем на мгновение: доверие уже записано, и молчать об этом нельзя.
        if (this.s.owned[KEYCHAIN]?.includes(fp))
          return no(
            'late',
            `Mac уже доверяет ${rec.name}: отмена опоздала. Уберите его в обзоре, в строке «Связка ключей»`,
          );
        if (e instanceof Cancelled) return no('cancelled', 'Вы не подтвердили установку в macOS. Ничего не изменилось');
        return no('failed', capital(reason(e)));
      }
    }
    rec.decision = 'yes';
    rec.installedAt = new Date().toISOString();
    delete rec.goneAt;
    delete rec.kept;
    delete rec.hidden;
    delete rec.warned;
    const whole = (id: string) => this.seen.some((x) => x.inst.id === id && x.target.whole);
    for (const k of Object.keys(this.s.off)) if (!whole(k)) this.s.off[k] = this.s.off[k]!.filter((f) => f !== fp);
    this.store.save();
    this.say({ what: 'install' });
    const bad: string[] = [];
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
    const e = this.event(
      'shield',
      `${rec.name} установлен`,
      `В связку ключей${n ? ` и ${n} ${plural(n, 'инструмент', 'инструмента', 'инструментов')}` : ''}`,
      { do: 'install', fp, tools: done },
    );
    await this.syncEnv();
    await this.after();
    return { ok: true, text: bad.length ? `${e.title}, но не везде: ${bad.join(', ')}` : e.title, event: e.id };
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
        this.say(null);
      }
    });
  }
  private async mend(work: (readonly [Seen, string[]])[], kind: 'fix' | 'redo'): Promise<Outcome> {
    this.failed = undefined;
    if (!work.length) return { ok: true, text: 'Исправлять нечего' };
    const tried: [Seen, string][] = [];
    /** Записано без ошибок. Подтвердил ли это сам инструмент, покажет осмотр. */
    const put = new Set<Seen>();
    let refused = false;
    let bad: { x: Seen; text: string } | undefined;
    for (const [x, lost] of work) {
      const show = (n: number) =>
        this.say({ what: 'fix', tool: x.inst.name, step: n, of: lost.length, human: x.inst.id === KEYCHAIN });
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
        const text =
          e instanceof Changed
            ? 'Файл менялся в то же время, поэтому Yakor остановился и ничего не изменил. Дождитесь конца обновления и повторите.'
            : `${capital(reason(e))}. Прежний файл на месте.`;
        bad = { x, text };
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
    const names = [...new Set(done.map(([x]) => x.inst.name))];
    const title = !all
      ? `Настроено, но не подтверждено: ${names.join(', ')}`
      : names.length === 1
        ? `${names[0]} снова доверяет сертификатам`
        : `Исправлено: ${names.join(', ')}`;
    let id: string | undefined;
    if (done.length)
      id = this.event(
        'check',
        title,
        !all
          ? 'Yakor посмотрит снова при следующей проверке'
          : names.length === 1
            ? `Добавлено ${certsN(done.length)}`
            : 'Сертификаты компании добавлены',
        { do: kind, pairs: done.map(([x, fp]) => [x.inst.id, fp]) },
      ).id;
    const still = tried.find(([x, fp]) => now(x.inst.id, fp) === 'lost');
    if (still && !refused)
      bad ??= {
        x: still[0],
        text: 'Yakor всё настроил, но инструмент настройку не видит. Проверьте, не меняет ли её ваш ~/.zshrc или другая программа.',
      };
    // В обзоре причина нужна, только пока инструмент и правда сломан.
    if (bad && this.s.broken[bad.x.inst.id]) this.failed = { tool: bad.x.inst.name, text: bad.text };
    this.store.save();
    if (refused)
      return done.length
        ? no('cancelled', `${title}. На остальное вы не дали согласия в macOS`)
        : no('cancelled', 'Вы не подтвердили изменение в macOS. Ничего не изменилось');
    if (bad) return no('failed', `${bad.x.inst.name}: не удалось исправить`);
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
        this.say(null);
      }
    });
  }

  decline(fp: string): Outcome | Promise<Outcome> {
    const rec = this.s.certs[fp];
    if (!rec || rec.decision !== 'wait') return no('gone', 'Этого сертификата уже нет в очереди');
    // После обрыва сертификат мог остаться в связке без согласия. Тогда отказ значит «убрать».
    if (this.lies(fp)) return this.remove(fp);
    rec.decision = 'no';
    const e = this.event('x', `${rec.name} отклонён`, 'Решение можно изменить в разделе «Сертификаты»', {
      do: 'decline',
      fp,
    });
    this.store.save();
    this.d.changed?.();
    return { ok: true, text: e.title, event: e.id };
  }
  keep(fp: string): Outcome {
    const rec = this.s.certs[fp];
    if (!rec?.goneAt) return no('gone', 'Этот сертификат есть в источнике');
    rec.kept = true;
    const e = this.event('check', `${rec.name} оставлен`, 'Yakor больше не напомнит', { do: 'keep', fp });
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
    const left: string[] = [];
    let part = false;
    const ours = (x: Seen) => (this.s.owned[x.inst.id] ?? []).filter((fp) => fps.includes(fp));
    let said = false;
    const say = () => {
      if (said) return;
      said = true;
      agreed(fps);
      this.store.save();
    };
    for (const x of this.seen) {
      if (x.inst.id !== KEYCHAIN) say();
      const mine = ours(x);
      if (!mine.length || (only && !only.includes(x.inst.id))) continue;
      const key = x.inst.id === KEYCHAIN;
      if (this.shut(x)) {
        left.push(x.inst.name);
        continue;
      }
      this.say({ what: 'remove', tool: x.inst.name, human: key });
      try {
        await this.twice(x, [], mine);
        tools.push(x.inst.id);
      } catch (e) {
        if (!key) {
          left.push(x.inst.name);
          continue;
        }
        const still = ours(x);
        if (still.length === mine.length)
          return e instanceof Cancelled
            ? no('cancelled', 'Вы не подтвердили изменение в macOS. Ничего не изменилось')
            : no('failed', capital(reason(e)));
        // Часть сертификатов человек убрать разрешил: с ними доводим до конца, остальные не трогаем.
        part = still.length > 0;
        fps = fps.filter((fp) => !still.includes(fp));
        tools.push(x.inst.id);
      }
    }
    say();
    // Проверяем делом: кто всё ещё доверяет.
    const want = fps.map((fp) => this.cert(fp));
    const foreign: string[] = [];
    if (!only)
      for (const x of this.seen) {
        if (x.target.whole || left.includes(x.inst.name)) continue;
        const look = await x.target.inspect(x.inst, want).catch(() => UNSURE);
        if (look.has.length && !ours(x).length) foreign.push(x.inst.name);
      }
    const away = Object.keys(this.s.owned).filter(
      (id) => !this.seen.some((x) => x.inst.id === id) && this.s.owned[id]!.some((fp) => fps.includes(fp)),
    );
    return { fps, tools, left, foreign, part, away: [...new Set(away.map((id) => KIND[id.split(':')[0]!] ?? id))] };
  }
  private rest(r: Taken): string {
    const out = [
      r.left.length ? `Ещё остался: ${r.left.join(', ')}. Что делать, написано в обзоре` : '',
      r.foreign.length ? `Остался там, где его поставил не Yakor: ${r.foreign.join(', ')}` : '',
    ].filter(Boolean);
    if (!out.length) out.push(`Из ${this.many(r.tools)}`);
    if (r.away.length)
      out.push(`Сейчас нет на Mac: ${r.away.join(', ')}. Если вернётся, откройте Yakor: он уберёт сертификат и оттуда`);
    return out.join('. ') + this.bye(r.tools);
  }
  /** Программы, запущенные раньше, помнят переменные с файлами, которых уже нет. */
  private bye(tools: string[]): string {
    const env = this.seen.some(
      ({ inst, target }) => tools.includes(inst.id) && target.needs?.(inst).length && !this.s.owned[inst.id]?.length,
    );
    return env ? `. ${this.d.env.goodbye()}` : '';
  }

  remove(fp: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (!rec || (rec.decision !== 'yes' && !this.lies(fp))) return no('gone', 'Этот сертификат не установлен');
      try {
        // Без согласия его никто не ставил, поэтому и вернуть можно только через согласие.
        const gone = !!rec.goneAt || rec.decision !== 'yes';
        const r = await this.takeOut([fp], () => {
          rec.decision = 'no';
          delete rec.installedAt;
          if (!rec.sources.length) rec.hidden = true;
        });
        if ('ok' in r) return r;
        const e = this.event(
          'trash',
          r.left.length || r.foreign.length
            ? `${rec.name} убран, но не везде`
            : r.away.length
              ? `${rec.name} убран, но ${r.away.join(', ')} сейчас нет на Mac`
              : `${rec.name} убран отовсюду`,
          this.rest(r),
          { do: 'remove', fp, gone },
        );
        await this.syncEnv();
        await this.after();
        return { ok: true, text: e.title, event: e.id };
      } finally {
        this.say(null);
      }
    });
  }
  private many(tools: string[]): string {
    const n = tools.filter((t) => t !== KEYCHAIN).length;
    const a = tools.includes(KEYCHAIN) ? 'связки ключей' : '';
    const b = n ? `${n} ${plural(n, 'инструмента', 'инструментов', 'инструментов')}` : '';
    return [a, b].filter(Boolean).join(' и ') || 'списка';
  }

  wipe(): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      try {
        const have = this.wanted().length;
        const was = new Set(
          Object.keys(this.s.certs).filter((fp) => this.s.certs[fp]!.decision !== 'no' || this.lies(fp)),
        );
        const r = await this.takeOut(Object.keys(this.s.certs), (fps) => {
          for (const fp of fps) {
            this.s.certs[fp]!.decision = 'no';
            delete this.s.certs[fp]!.installedAt;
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
          this.s.broken = {};
        }
        const n = this.wanted().length;
        const e = this.event(
          'trash',
          r.part
            ? `Убраны не все сертификаты: ${have - n} из ${have}`
            : r.left.length
              ? 'Yakor убрал своё, но не везде'
              : 'Yakor убрал всё, что добавлял',
          this.rest(r),
          undo,
        );
        await this.syncEnv();
        if (!r.part) rmSync(this.d.places.yakor, { recursive: true, force: true });
        await this.after();
        return r.part
          ? no('cancelled', `${e.title}. На остальные вы не дали согласия в macOS`)
          : { ok: true, text: e.title, event: e.id };
      } finally {
        this.say(null);
      }
    });
  }

  /** Отменяет только своё действие и не трогает то, что сделали позже. */
  undo(id: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const e = this.s.events.find((x) => x.id === id);
      if (!e?.undo || e.undone) return no('gone', 'Это действие уже отменено');
      try {
        const r = await this.back(e, e.undo);
        await this.syncEnv();
        if (!r.ok) return r;
        e.undone = true;
        await this.after();
        return r;
      } finally {
        this.say(null);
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
      if (!u.pairs.some(([t]) => at(t))) return no('gone', 'Этого инструмента больше нет');
      const pairs = u.pairs.filter(([t, fp]) => at(t) && this.s.owned[t]?.includes(fp) && !this.later(e, t, fp));
      if (!pairs.length) return no('gone', 'Отменять уже нечего: эту настройку потом меняли ещё раз');
      const tools = [...new Set(pairs.map(([t]) => t))];
      for (const tool of tools) {
        // Переключатель один на все сертификаты: выключаем целиком.
        const whole = at(tool)!.target.whole;
        const fps = whole ? this.s.owned[tool]! : pairs.filter(([t]) => t === tool).map(([, fp]) => fp);
        const r = await this.takeOut(fps, () => {}, [tool]);
        if ('ok' in r) return r;
        if (r.left.length) return no('failed', `${r.left[0]}: файл не удалось изменить`);
        const off = whole ? this.wanted().map((c) => c.fp) : r.fps;
        this.s.off[tool] = [...new Set([...(this.s.off[tool] ?? []), ...off])];
        this.store.save();
      }
      return { ok: true, text: `Настройка отменена${this.bye(tools)}` };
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
      return { ok: true, text: 'Источники вернулись. Подтвердите сертификаты снова' };
    }
    const rec = this.s.certs[u.fp];
    if (!rec) return no('gone', 'Этого сертификата больше нет');
    if (u.do === 'keep') {
      delete rec.kept;
      return { ok: true, text: `${rec.name}: решение отменено` };
    }
    if (u.do === 'decline') {
      if (rec.decision === 'no') rec.decision = 'wait';
      return { ok: true, text: `${rec.name} снова ждёт решения` };
    }
    if (u.do === 'install') {
      if (rec.decision !== 'yes') return no('gone', 'Этот сертификат уже не установлен');
      if (this.later(e, '*', u.fp))
        return no('gone', 'Этот сертификат потом установили ещё раз. Отмените последнюю установку');
      const r = await this.takeOut([u.fp], () => {
        rec.decision = 'wait';
        delete rec.installedAt;
      });
      if ('ok' in r) return r;
      e.text = `Установка отменена. ${this.rest(r)}`;
      const all = !r.left.length && !r.foreign.length;
      return { ok: true, text: `${rec.name}: установка отменена${all ? this.bye(r.tools) : `. ${this.rest(r)}`}` };
    }
    if (rec.decision === 'yes') return no('gone', 'Этот сертификат уже установлен');
    delete rec.hidden;
    // Компания убрала его из репозитория: вернуть можно только через новое согласие.
    if (u.gone || rec.goneAt) {
      rec.decision = 'wait';
      return { ok: true, text: `${rec.name} ждёт вашего решения` };
    }
    const bad = this.unfit(u.fp);
    if (bad) return bad;
    this.say({ what: 'install', human: true });
    const r = await this.install(u.fp, rec, (this.asking = { off: false }));
    return r.ok ? { ok: true, text: `${rec.name} возвращён` } : r;
  }

  // ---------- Источники ----------

  private async get(url: string): Promise<{ got: Fetched } | { code: SourceError['code'] }> {
    const a = parseAddress(url);
    if (!a) return { code: 'wrong' };
    const had = this.fetched.get(a.url + a.rest + a.branch + a.folder);
    if (had && Date.now() - had.at < 120_000) return { got: had.got };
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
      branch: got.branch,
      folder: got.folder,
      certs: got.roots.map((c) => ({ fp: c.fp, name: c.name, to: c.to })),
      secrets: got.secrets,
      refused: got.refused.map((x) => ({ name: x.name, why: WHY[x.why] })),
    };
  }
  connect(url: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const a = parseAddress(url);
      if (!a) return no('wrong', 'Это не похоже на адрес репозитория');
      this.say({ what: 'connect' });
      try {
        const r = await this.get(url);
        if ('code' in r) return no(r.code, 'Не удалось прочитать репозиторий');
        if (!r.got.roots.length) return no('empty', 'В репозитории нет подходящих сертификатов');
        const same = this.s.sources.find(
          (x) =>
            x.host === a.host &&
            x.repo.toLowerCase() === a.repo.toLowerCase() &&
            x.branch === r.got.branch &&
            x.folder === r.got.folder,
        );
        if (same) return no('same', 'Этот репозиторий уже подключён');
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
        const e = this.event('branch', `Подключён репозиторий «${src.name}»`, `Найдено ${certsN(r.got.roots.length)}`);
        await this.after();
        return { ok: true, text: n ? 'Репозиторий подключён. Подтвердите сертификаты' : e.title };
      } finally {
        this.say(null);
      }
    });
  }
  disconnect(id: string): Promise<Outcome> {
    return this.one(() => {
      const src = this.s.sources.find((x) => x.id === id);
      if (!src) return Promise.resolve(no('gone', 'Этот источник уже отключён'));
      this.s.sources = this.s.sources.filter((x) => x !== src);
      for (const [fp, c] of Object.entries(this.s.certs)) {
        c.sources = c.sources.filter((x) => x !== id);
        // Установленные остаются: отключить источник не значит перестать доверять.
        if (!c.sources.length && !c.file && c.decision !== 'yes') this.drop(fp);
      }
      this.event('branch', `Отключён репозиторий «${src.name}»`, 'Установленные сертификаты остались на месте');
      this.store.save();
      this.d.changed?.();
      return Promise.resolve<Outcome>({ ok: true, text: `«${src.name}» отключён. Установленные сертификаты остались` });
    });
  }
  retrySource(id: string): Promise<Outcome> {
    return this.one(async () => {
      const src = this.s.sources.find((x) => x.id === id);
      if (!src) return no('gone', 'Этот источник уже отключён');
      this.say({ what: 'check' });
      try {
        await this.pull(src);
        // Человек сам увидел отказ: записываем сразу, а уведомлять уже не о чем.
        if (src.problem && !PASSING.has(src.problem.code)) this.lostSource(src, true);
        this.announce(false);
        return src.problem ? no(src.problem.code, 'Доступа всё ещё нет') : { ok: true, text: 'Доступ есть' };
      } finally {
        this.say(null);
      }
    });
  }
  /** `tell` — проверка идёт сама. В ответ на действие человека уведомления не нужны: он и так смотрит в окно. */
  private async pullAll(tell: boolean): Promise<void> {
    for (const src of [...this.s.sources]) await this.pull(src);
    this.announce(tell);
  }
  /** Одно уведомление на каждый вид новостей. Говорим после всех источников: сертификат мог переехать из одного в другой. */
  private announce(tell: boolean): void {
    const fresh = [...this.news.fresh].filter((fp) => this.s.certs[fp]?.decision === 'wait');
    const gone = [...this.news.gone].filter(([fp]) => this.s.certs[fp]?.goneAt);
    this.news = { fresh: new Set(), gone: new Map() };
    for (const [fp, text] of gone) this.event('shield', `${this.s.certs[fp]!.name} убран из источника`, text);
    const deaf = this.s.sources.filter((src) => this.lostSource(src));
    // Сначала запоминаем, что сказали: выход посреди проверки не должен повторить уведомление.
    this.store.save();
    if (!tell) return;
    const n = fresh.length;
    if (n === 1)
      this.d.notify?.({ title: 'Новый сертификат', text: `${this.s.certs[fresh[0]!]!.name} ждёт вашего решения` });
    if (n > 1)
      this.d.notify?.({
        title: 'Новые сертификаты',
        text: `${certsN(n)} ${plural(n, 'ждёт', 'ждут', 'ждут')} вашего решения`,
      });
    const m = gone.length;
    if (m === 1)
      this.d.notify?.({
        title: 'Сертификат убран из источника',
        text: `${this.s.certs[gone[0]![0]]!.name} больше не нужен компании`,
      });
    if (m > 1)
      this.d.notify?.({
        title: 'Сертификаты убраны из источника',
        text: `Компании больше не ${plural(m, 'нужен', 'нужны', 'нужны')} ${certsN(m)}`,
      });
    if (deaf.length === 1)
      this.d.notify?.({ title: this.unread(deaf[0]!), text: 'Новых сертификатов из него Yakor не увидит' });
    if (deaf.length > 1)
      this.d.notify?.({
        title: `Не читаются репозитории: ${deaf.length}`,
        text: deaf.map((x) => this.label(x)).join(', '),
      });
  }
  /** Имя источника — это владелец. У двух репозиториев одной компании оно общее, тогда показываем полный путь. */
  private label(src: SourceRecord): string {
    return this.s.sources.some((x) => x !== src && x.name === src.name) ? src.repo : src.name;
  }
  private unread(src: SourceRecord): string {
    const name = this.label(src);
    return src.problem?.code === 'denied' ? `Нет доступа к репозиторию «${name}»` : `Репозиторий «${name}» не читается`;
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
    this.event(
      'alert',
      this.unread(src),
      'Yakor не увидит в нём новых сертификатов. Что делать, написано в «Источниках»',
    );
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
    const more = fresh.length - 3;
    const name = this.label(src);
    this.event(
      'branch',
      fresh.length === 1 ? `${one.name} не подошёл` : `В «${name}» не подошли новые файлы: ${fresh.length}`,
      fresh.length === 1
        ? `«${name}»: ${SKIP[one.why]}`
        : fresh
            .slice(0, 3)
            .map((x) => `${x.name} (${SKIP[x.why]})`)
            .join(', ') + (more > 0 ? ` и ещё ${more}` : ''),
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
        this.event(
          'branch',
          `Репозиторий «${this.label(src)}» снова читается`,
          'Yakor опять следит за его сертификатами',
        );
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
    let fresh = 0;
    for (const r of got.roots) {
      const c = this.s.certs[r.fp];
      if (c) {
        if (c.group === FOUND)
          Object.assign(c, { group: src.name, origin: `${src.repo} в ${hostName(src.host)}`, file: undefined });
        if (!c.sources.includes(src.id)) c.sources.push(src.id);
        delete c.goneAt;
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
        ...this.record(r, src.name, `${src.repo} в ${hostName(src.host)}`),
        sources: [src.id],
        commit: got.commit,
      };
      if (!tell) continue;
      this.event(
        'shield',
        `Появился ${r.name}`,
        got.commit.author ? `Автор в коммите: ${got.commit.author}` : 'Ждёт вашего решения',
      );
      this.news.fresh.add(r.fp);
    }
    for (const [fp, c] of Object.entries(this.s.certs)) {
      if (!c.sources.includes(src.id) || got.roots.some((r) => r.fp === fp)) continue;
      // Файл на месте, просто срок вышел: компания его не убирала.
      if (got.refused.some((r) => r.fp === fp && r.why === 'expired')) continue;
      c.sources = c.sources.filter((x) => x !== src.id);
      if (c.sources.length || c.file) continue;
      if (c.decision !== 'yes') {
        this.drop(fp);
        continue;
      }
      c.goneAt = new Date().toISOString();
      this.news.gone.set(fp, got.commit.author ? `Автор в коммите: ${got.commit.author}` : src.name);
    }
    return fresh;
  }
  private record(r: Root, group: string, origin: string): CertRecord {
    return {
      der: r.der.toString('base64'),
      name: r.name,
      from: r.from,
      to: r.to,
      limited: r.limited,
      decision: 'wait',
      sources: [],
      group,
      origin,
      addedAt: new Date().toISOString(),
    };
  }

  /** Файл выбирает человек в окне системы; путь приходит от main, а не от страницы. */
  addFile(path: string): Promise<Outcome & { fp?: string }> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      let body: Buffer;
      try {
        if (statSync(path).size > MAX_FILE) return no('big', 'Файл слишком большой для сертификата');
        body = readFileSync(path);
      } catch {
        return no('read', 'Файл не читается');
      }
      const file = visible(basename(path));
      const r = readCerts(path, body);
      if (r.secret) return no('secret', 'В этом файле может быть закрытый ключ. Нужен только сертификат');
      if (!r.roots.length)
        return no(
          'refused',
          r.refused[0] ? `Файл не подходит: ${WHY[r.refused[0].why]}` : 'В этом файле нет сертификатов',
        );
      let first = '';
      for (const root of r.roots) {
        const c = this.s.certs[root.fp];
        if (c && !c.hidden) {
          if (c.decision !== 'yes') first ||= root.fp;
          continue;
        }
        this.s.certs[root.fp] = { ...this.record(root, 'Из файла', `Файл ${file} на этом Mac`), file };
        first ||= root.fp;
      }
      this.store.save();
      this.d.changed?.();
      return Promise.resolve(first ? { ok: true, fp: first } : no('same', 'Этот сертификат уже установлен'));
    });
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
    if (!url) return Promise.resolve(no('wrong', 'Нужен адрес сайта, который начинается с https://'));
    if (this.s.sites.includes(url)) return Promise.resolve(no('same', 'Этот адрес уже в списке'));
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
        ...this.record(c, FOUND, 'Найден на этом Mac, поставил Yakor'),
        file: FOUND,
        ...(has.includes(c.fp)
          ? { decision: 'yes', installedAt: new Date().toISOString() }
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
    return Object.entries(this.s.certs)
      .filter(([, c]) => !c.hidden)
      .map(([fp, c]) => {
        const from = Date.parse(c.from);
        const to = Date.parse(c.to);
        const daysLeft = Math.floor((to - now) / DAY);
        const past = Math.min(100, Math.max(0, Math.round(((now - from) / (to - from)) * 100)));
        const { name, limited, decision, group, origin, commit, installedAt, goneAt, kept } = c;
        return {
          fp,
          name,
          from: c.from,
          to: c.to,
          daysLeft,
          past,
          soon: daysLeft <= SOON,
          limited,
          decision,
          group,
          origin,
          commit,
          installedAt,
          goneAt,
          kept,
        };
      })
      .sort((a, b) => a.group.localeCompare(b.group, 'ru') || b.from.localeCompare(a.from));
  }
  /** Что сказать про инструмент, с которым Yakor не справится сам. */
  private trouble(x: Seen, yes: string[]): ToolView['trouble'] {
    const owed = this.owed(x);
    const t = x.look.trouble;
    if (owed.length) {
      const names = owed.map((fp) => this.s.certs[fp]!.name).join(', ');
      if (x.inst.id === KEYCHAIN)
        return {
          kind: 'left',
          title: 'Доверяет без согласия',
          text: `macOS доверяет ${names}, хотя вашего согласия на это нет: установка или удаление оборвались. Уберите его, macOS спросит пароль.`,
          fp: owed[0],
        };
      return {
        kind: 'left',
        title: 'Сертификат остался',
        text: this.shut(x)
          ? `Вы убрали ${names}, но менять этот инструмент может только администратор. Выполните эту команду в терминале, она спросит пароль администратора.`
          : `Вы убрали ${names}, но изменить файл не удалось. Yakor попробует снова при следующей проверке.`,
        command: this.shut(x) ? x.target.removal?.(x.inst, owed) : undefined,
      };
    }
    if (t && (!yes.length || yes.some((fp) => !x.look.has.includes(fp)))) return t;
    const site = this.siteTrouble.get(x.inst.id);
    if (!site) return undefined;
    const host = new URL(site.url).host;
    return {
      kind: 'site',
      title: 'Сайт с ошибкой',
      text:
        site.bad === 'cert'
          ? `С инструментом всё в порядке: он доверяет сертификатам компании, но у самого ${host} сертификат с ошибкой. Yakor это не исправит, напишите владельцу сайта.`
          : `Сертификаты на месте, но ${host} не открылся: сайт не прислал всю цепочку сертификатов. Напишите владельцу сайта.`,
    };
  }
  snapshot(): Snapshot {
    const certs = this.views();
    const yes = Object.keys(this.s.certs).filter((fp) => this.yes(fp));
    const tools = this.seen.map((x): ToolView => {
      const { id, kind, name, detail, who, where, versions } = x.inst;
      const pairs = Object.fromEntries(certs.map((c) => [c.fp, this.pair(x, c.fp)]));
      const trouble = this.trouble(x, yes);
      return { id, kind, name, detail, who, where, versions, ...x.target.words(x.inst), trouble, pairs };
    });
    const at = Object.entries(this.s.broken).sort((a, b) => a[1].localeCompare(b[1]))[0];
    const last = this.seen.find((x) => x.inst.id === at?.[0]);
    const sites = this.s.sites.map((url): SiteView => {
      const root = this.roots.get(url) ?? 'wait';
      return { url, root, name: this.s.certs[root]?.name };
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
        repo: x.repo,
        branch: x.branch,
        folder: x.folder,
        certs: certs.filter((c) => this.s.certs[c.fp]!.sources.includes(x.id)).length,
        commit: x.commit,
        checkedAt: x.checkedAt,
        problem: x.problem && { code: x.problem.code, since: x.problem.since, told: !!x.problem.told },
        skipped: (x.skipped ?? []).slice(0, 5).map((f) => ({ name: f.name, why: SKIP[f.why] ?? '' })),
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
      // Удалённые инструменты не в счёт: убирать в них нечего.
      mine: this.seen.some((x) => this.s.owned[x.inst.id]?.length),
      busy: this.busy,
      broken: last && at ? { tool: last.inst.name, at: at[1] } : undefined,
      failed: this.failed,
    };
  }
}
