import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { MAX_FILE, pem, readCerts, refuse, split, type Refusal, type Root } from '../core/cert.ts';
import { certsN, cleanFp, isFp, plural, visible } from '../core/text.ts';
import { writeAtomic } from '../platform/files.ts';
import type { Keychain } from '../platform/mac/keychain.ts';
import { KEYCHAIN } from '../platform/mac/keychain.ts';
import type { ShellEnv } from '../platform/mac/shell-env.ts';
import type { Places } from '../platform/places.ts';
import {
  Cancelled,
  Changed,
  type Cert,
  type Installation,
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
import { Store, type CertRecord, type EventRecord, type SourceRecord, type Undo } from './store.ts';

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
  keychain: Keychain;
  /** Все остальные инструменты, по порядку на экране. */
  tools: Target[];
  env: ShellEnv;
  git: GitSource;
  run: Run;
  places: Places;
  system: string;
  changed?: () => void;
  notify?: (n: Note) => void;
  /** Проверять сайты самими инструментами. В тестах выключено там, где это не нужно. */
  open?: boolean;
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
  /** Человек передумал, пока согласие ещё ждало очереди. */
  private changedMind = false;
  private failed: Snapshot['failed'];
  private roots = new Map<string, string>();
  private siteTrouble = new Map<string, { url: string; bad: 'trust' | 'cert' }>();
  private readonly fetched = new Map<string, { at: number; got: Fetched }>();

  constructor(d: Deps) {
    this.d = d;
    this.store = d.store;
  }

  /** Изменения идут строго по одному. */
  private one<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }
  /** Можно ли сейчас закрыть или перезапустить приложение. */
  idle(): Promise<void> {
    return this.queue.then(() => {});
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
  private wanted(): Cert[] {
    return Object.keys(this.s.certs)
      .filter((fp) => this.s.certs[fp]!.decision === 'yes')
      .map((fp) => this.cert(fp));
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
          look: await target.inspect(inst, want).catch((): Look => ({ has: [] })),
        })),
      );
      seen.push(...looks);
      if (target === this.d.keychain) this.seen = seen.slice();
    }
    this.seen = seen;
    this.marks();
  }
  /** Чему доверяет связка ключей. Нужно инструментам, которые смотрят в неё. */
  inKeychain = (): Set<string> => new Set(this.seen.find((x) => x.inst.id === KEYCHAIN)?.look.has ?? []);

  private pair(x: Seen, fp: string): Pair {
    if (this.s.certs[fp]?.decision !== 'yes') return 'none';
    if (x.look.has.includes(fp)) return 'ok';
    if (this.s.off[x.inst.id]?.includes(fp)) return 'off';
    if (x.look.trouble) return x.look.trouble.kind;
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
        if (o.sources !== false) for (const src of [...this.s.sources]) await this.pull(src);
        await this.look();
        await this.refresh();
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
  private async refresh(): Promise<void> {
    if (this.store.damaged) return;
    for (const x of this.seen) {
      const t = x.target as { refresh?: () => Promise<void> };
      if (t.refresh && this.s.owned[x.inst.id]?.length) await t.refresh().catch(() => {});
    }
  }
  private expiry(): void {
    const soon = this.views().filter((c) => c.decision === 'yes' && c.soon);
    for (const c of soon) {
      const title = c.daysLeft >= 0 ? `${c.name} скоро истечёт` : `${c.name} истёк`;
      if (this.s.events.some((e) => e.title === title)) continue;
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
    const id = x.inst.id;
    this.store.begin({ tool: id, add, remove });
    try {
      await x.target.apply(
        x.inst,
        add.map((fp) => this.cert(fp)),
        remove.map((fp) => this.cert(fp)),
        step,
      );
      const mine = new Set(this.s.owned[id] ?? []);
      for (const fp of add) mine.add(fp);
      for (const fp of remove) mine.delete(fp);
      if (mine.size) this.s.owned[id] = [...mine];
      else delete this.s.owned[id];
      this.store.save();
    } finally {
      this.store.end();
    }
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
  private async syncEnv(): Promise<void> {
    const needs = this.seen
      .filter((x) => this.s.owned[x.inst.id]?.length)
      .flatMap((x) => x.target.needs?.(x.inst) ?? []);
    await this.d.env.sync(needs.filter((n) => !n.file || existsSync(n.file)));
    this.certFiles();
  }
  /** Отдельные файлы для команды, которую человек выполняет с паролем администратора. */
  private certFiles(): void {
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
    return !x.look.trouble || (x.look.trouble.kind === 'own' && !!x.look.trouble.command);
  }

  private guard(): Outcome | null {
    return this.store.damaged ? no('damaged', 'Данные Yakor не прочитались. Сначала решите, что с ними делать') : null;
  }

  /** Согласие человека. Окно лишь передаёт введённое, сравнивает движок. */
  approve(fp: string, typed: string): Promise<Outcome> {
    this.changedMind = false;
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (!rec || rec.decision === 'yes') return no('gone', 'Этого сертификата уже нет в очереди');
      const got = cleanFp(typed);
      if (!isFp(got) || got !== fp) return no('mismatch', 'Отпечатки разные');
      const x = split(this.cert(fp).der)[0];
      const why = x ? refuse(x, new Date()) : 'broken';
      if (why) return no('refused', `Сертификат не подходит: ${WHY[why]}`);
      this.say({ what: 'install', human: true });
      try {
        return await this.install(fp, rec);
      } finally {
        this.say(null);
      }
    });
  }
  private async install(fp: string, rec: CertRecord): Promise<Outcome> {
    await this.look();
    const want = [this.cert(fp)];
    const key = this.seen[0]!;
    const has = async (x: Seen) => (await x.target.inspect(x.inst, want)).has.includes(fp);
    const done: string[] = [];
    if (!(await has(key))) {
      try {
        if (this.changedMind) throw new Cancelled();
        await this.change(key, [fp], []);
        done.push(key.inst.id);
      } catch (e) {
        if (e instanceof Cancelled) return no('cancelled', 'Вы не подтвердили установку в macOS. Ничего не изменилось');
        return no('failed', (e as Error).message);
      }
    }
    rec.decision = 'yes';
    rec.installedAt = new Date().toISOString();
    delete rec.goneAt;
    delete rec.kept;
    delete rec.hidden;
    for (const k of Object.keys(this.s.off)) this.s.off[k] = this.s.off[k]!.filter((f) => f !== fp);
    this.store.save();
    this.say({ what: 'install' });
    const bad: string[] = [];
    for (const x of this.seen.slice(1)) {
      if (!this.open(x) || (await has(x))) continue;
      try {
        await this.twice(x, [fp], []);
        done.push(x.inst.id);
      } catch {
        bad.push(x.inst.name);
      }
    }
    await this.syncEnv();
    const n = done.filter((id) => id !== KEYCHAIN).length;
    const e = this.event(
      'shield',
      `${rec.name} установлен`,
      `В связку ключей${n ? ` и ${n} ${plural(n, 'инструмент', 'инструмента', 'инструментов')}` : ''}`,
      { do: 'install', fp, tools: done },
    );
    await this.after();
    return { ok: true, text: bad.length ? `${e.title}, но не везде: ${bad.join(', ')}` : e.title, event: e.id };
  }
  cancelInstall(): Outcome {
    this.changedMind = true;
    this.d.keychain.cancel();
    return { ok: true };
  }
  private async after(): Promise<void> {
    await this.look();
    await this.visit();
    this.checkedAt = new Date().toISOString();
    this.store.save();
  }

  fix(): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      this.failed = undefined;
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
    if (!work.length) return { ok: true, text: 'Исправлять нечего' };
    const pairs: [string, string][] = [];
    const names: string[] = [];
    let total = 0;
    for (const [x, lost] of work) {
      const show = (n: number) =>
        this.say({ what: 'fix', tool: x.inst.name, step: n, of: lost.length, human: x.inst.id === KEYCHAIN });
      show(1);
      try {
        await this.twice(x, lost, [], show);
      } catch (e) {
        if (e instanceof Cancelled) {
          if (!pairs.length) return no('cancelled', 'Вы не подтвердили изменение в macOS. Ничего не изменилось');
          break;
        }
        const text =
          e instanceof Changed
            ? 'Файл менялся в то же время, поэтому Yakor остановился и ничего не изменил. Дождитесь конца обновления и повторите.'
            : `${(e as Error).message}. Yakor ничего не изменил.`;
        this.failed = { tool: x.inst.name, text };
        continue;
      }
      pairs.push(...lost.map((fp): [string, string] => [x.inst.id, fp]));
      names.push(x.inst.name);
      total += lost.length;
    }
    await this.syncEnv();
    let id: string | undefined;
    if (pairs.length) {
      const title = names.length === 1 ? `${names[0]} снова доверяет сертификатам` : `Исправлено: ${names.join(', ')}`;
      id = this.event(
        'check',
        title,
        names.length === 1 ? `Добавлено ${certsN(total)}` : 'Сертификаты компании добавлены',
        { do: kind, pairs },
      ).id;
      await this.after();
      if (!this.failed) return { ok: true, text: title, event: id };
    }
    this.store.save();
    return no('failed', this.failed ? `${this.failed.tool}: не удалось исправить` : 'Не удалось исправить');
  }
  /** «Настроить снова» после отмены. */
  redo(tool: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      try {
        for (const id of tool === '*' ? Object.keys(this.s.off) : [tool]) delete this.s.off[id];
        await this.look();
        return await this.mend(
          this.seen
            .filter((x) => tool === '*' || x.inst.id === tool)
            .map((x) => [x, this.lostIn(x)] as const)
            .filter(([, l]) => l.length),
          'redo',
        );
      } finally {
        this.say(null);
      }
    });
  }

  decline(fp: string): Outcome {
    const rec = this.s.certs[fp];
    if (!rec || rec.decision !== 'wait') return no('gone', 'Этого сертификата уже нет в очереди');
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

  /** Убирает своё из всех инструментов. Чужое, например от MDM, остаётся. */
  private async takeOut(fps: string[], only?: string[]): Promise<{ tools: string[]; foreign: boolean } | Outcome> {
    await this.look();
    const tools: string[] = [];
    let n = 0;
    for (const x of this.seen) {
      const mine = (this.s.owned[x.inst.id] ?? []).filter((fp) => fps.includes(fp));
      if (!mine.length || (only && !only.includes(x.inst.id))) continue;
      this.say({ what: 'remove', tool: x.inst.name, human: x.inst.id === KEYCHAIN });
      try {
        await this.twice(x, [], mine, () => ++n);
        tools.push(x.inst.id);
      } catch (e) {
        await this.syncEnv();
        this.store.save();
        if (e instanceof Cancelled) return no('cancelled', 'Вы не подтвердили изменение в macOS. Ничего не изменилось');
        return no('failed', `${x.inst.name}: ${(e as Error).message || 'файл менялся в то же время, повторите позже'}`);
      }
    }
    // Инструмента уже нет на диске, значит, и убирать нечего.
    for (const id of Object.keys(this.s.owned))
      if (!only && !this.seen.some((x) => x.inst.id === id)) delete this.s.owned[id];
    await this.syncEnv();
    const want = fps.map((fp) => this.cert(fp));
    const key = this.seen[0]!;
    return { tools, foreign: (await key.target.inspect(key.inst, want)).has.length > 0 };
  }

  remove(fp: string): Promise<Outcome> {
    return this.one(async () => {
      const stop = this.guard();
      if (stop) return stop;
      const rec = this.s.certs[fp];
      if (rec?.decision !== 'yes') return no('gone', 'Этот сертификат не установлен');
      try {
        const r = await this.takeOut([fp]);
        if ('ok' in r) return r;
        const gone = !!rec.goneAt;
        rec.decision = 'no';
        delete rec.installedAt;
        if (!rec.sources.length) rec.hidden = true;
        const e = this.event(
          'trash',
          `${rec.name} убран отовсюду`,
          r.foreign ? 'В связке ключей остался: его поставил не Yakor' : `Из ${this.many(r.tools)}`,
          { do: 'remove', fp, tools: r.tools, gone },
        );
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
        const all = Object.keys(this.s.certs).filter(
          (fp) => Object.values(this.s.owned).some((l) => l.includes(fp)) || this.s.certs[fp]!.decision !== 'no',
        );
        const r = await this.takeOut(Object.keys(this.s.certs));
        if ('ok' in r) return r;
        const undo: Undo = { do: 'wipe', certs: all, sources: this.s.sources, off: this.s.off };
        for (const c of Object.values(this.s.certs)) {
          c.decision = 'no';
          c.hidden = true;
          c.sources = [];
          delete c.installedAt;
        }
        this.s.sources = [];
        this.s.off = {};
        this.s.broken = {};
        this.s.owned = {};
        const e = this.event('trash', 'Yakor убрал всё, что добавлял', 'Сертификаты и настройки инструментов', undo);
        rmSync(this.d.places.yakor, { recursive: true, force: true });
        await this.after();
        return { ok: true, text: e.title, event: e.id };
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
        const r = await this.back(e.undo);
        if (!r.ok) return r;
        e.undone = true;
        await this.after();
        return r;
      } finally {
        this.say(null);
      }
    });
  }
  private async back(u: Undo): Promise<Outcome> {
    if (u.do === 'fix' || u.do === 'redo') {
      for (const [tool] of u.pairs)
        if (!this.seen.some((x) => x.inst.id === tool)) return no('gone', 'Этого инструмента больше нет');
      for (const tool of new Set(u.pairs.map(([t]) => t))) {
        const fps = u.pairs.filter(([t, fp]) => t === tool && this.s.owned[tool]?.includes(fp)).map(([, fp]) => fp);
        const r = fps.length ? await this.takeOut(fps, [tool]) : null;
        if (r && 'ok' in r) return r;
        this.s.off[tool] = [...new Set([...(this.s.off[tool] ?? []), ...fps])];
      }
      return { ok: true, text: 'Настройка отменена' };
    }
    if (u.do === 'wipe') {
      this.s.sources = [...this.s.sources, ...u.sources.filter((x) => !this.s.sources.some((y) => y.id === x.id))];
      for (const fp of u.certs) {
        const c = this.s.certs[fp];
        if (!c || c.decision === 'yes') continue;
        c.decision = 'wait';
        delete c.hidden;
      }
      for (const src of [...this.s.sources]) await this.pull(src);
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
      const r = await this.takeOut([u.fp]);
      if ('ok' in r) return r;
      rec.decision = 'wait';
      delete rec.installedAt;
      return { ok: true, text: `${rec.name}: установка отменена` };
    }
    if (rec.decision === 'yes') return no('gone', 'Этот сертификат уже установлен');
    delete rec.hidden;
    // Компания убрала его из репозитория: вернуть можно только через новое согласие.
    if (u.gone || rec.goneAt) {
      rec.decision = 'wait';
      return { ok: true, text: `${rec.name} ждёт вашего решения` };
    }
    this.say({ what: 'install', human: true });
    const r = await this.install(u.fp, rec);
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
        if (!c.sources.length && !c.file && c.decision !== 'yes') delete this.s.certs[fp];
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
        this.store.save();
        return src.problem ? no(src.problem.code, 'Доступа всё ещё нет') : { ok: true, text: 'Доступ есть' };
      } finally {
        this.say(null);
      }
    });
  }
  private async pull(src: SourceRecord): Promise<void> {
    const a = parseAddress(src.url);
    if (!a) return;
    try {
      const got = await this.d.git.fetch(a, { branch: src.wantBranch, folder: src.wantFolder });
      src.branch = got.branch;
      src.checkedAt = new Date().toISOString();
      delete src.problem;
      this.merge(src, got, true);
    } catch (e) {
      // Недоступный источник ничего не удаляет.
      const code = e instanceof SourceError ? e.code : 'failed';
      src.problem = { code, since: src.problem?.since ?? new Date().toISOString() };
    }
  }
  /** Сводит источник с тем, что уже известно. Возвращает число новых сертификатов. */
  private merge(src: SourceRecord, got: Fetched, tell: boolean): number {
    src.commit = got.commit;
    src.checkedAt = new Date().toISOString();
    let fresh = 0;
    for (const r of got.roots) {
      const c = this.s.certs[r.fp];
      if (c) {
        if (!c.sources.includes(src.id)) c.sources.push(src.id);
        delete c.goneAt;
        delete c.kept;
        if (c.hidden) delete c.hidden;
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
      this.d.notify?.({ title: 'Новый сертификат', text: `${r.name} ждёт вашего решения` });
    }
    for (const [fp, c] of Object.entries(this.s.certs)) {
      if (!c.sources.includes(src.id) || got.roots.some((r) => r.fp === fp)) continue;
      c.sources = c.sources.filter((x) => x !== src.id);
      if (c.sources.length || c.file) continue;
      if (c.decision !== 'yes') {
        delete this.s.certs[fp];
        continue;
      }
      c.goneAt = new Date().toISOString();
      this.event(
        'shield',
        `${c.name} убран из источника`,
        got.commit.author ? `Автор в коммите: ${got.commit.author}` : src.name,
      );
      this.d.notify?.({ title: 'Сертификат убран из источника', text: `${c.name} больше не нужен компании` });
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
    this.store.damaged = false;
    this.store.save();
    await this.check();
    return { ok: true };
  }

  /** Старт: сверяем начатое в прошлый раз с тем, что есть. Окно с паролем само не появляется. */
  async start(): Promise<void> {
    await this.one(async () => {
      const p = this.store.pending();
      await this.look();
      if (p) {
        const x = this.seen.find((y) => y.inst.id === p.tool);
        const sweep = (x?.target as { sweep?: (i: Installation) => void } | undefined)?.sweep;
        if (x) sweep?.call(x.target, x.inst);
        if (x) {
          // Изменение могло успеть случиться до обрыва: тогда запись о владельце нужно дописать.
          const known = [...p.add, ...p.remove].filter((fp) => this.s.certs[fp]);
          const has = (
            await x.target.inspect(
              x.inst,
              known.map((fp) => this.cert(fp)),
            )
          ).has;
          const mine = new Set(this.s.owned[p.tool] ?? []);
          for (const fp of p.add) if (has.includes(fp)) mine.add(fp);
          for (const fp of p.remove) if (!has.includes(fp)) mine.delete(fp);
          if (mine.size) this.s.owned[p.tool] = [...mine];
          else delete this.s.owned[p.tool];
          // Сертификат успел встать, а согласие не записалось: спрашиваем заново, но помним, что он наш.
        }
        this.store.end();
      }
      if (!this.store.damaged) await this.syncEnv();
      this.ready = true;
      if (!this.store.damaged) this.store.save();
    });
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
  snapshot(): Snapshot {
    const certs = this.views();
    const tools = this.seen.map((x): ToolView => {
      const { id, kind, name, detail, who, where, versions } = x.inst;
      const pairs = Object.fromEntries(certs.map((c) => [c.fp, this.pair(x, c.fp)]));
      const site = this.siteTrouble.get(id);
      const t = x.look.trouble;
      const host = site ? new URL(site.url).host : '';
      const trouble = t
        ? { title: t.title, text: t.text, command: t.command }
        : site
          ? {
              title: 'Сайт с ошибкой',
              text:
                site.bad === 'cert'
                  ? `С инструментом всё в порядке: он доверяет сертификатам компании, но у самого ${host} сертификат с ошибкой. Yakor это не исправит, напишите владельцу сайта.`
                  : `Сертификаты на месте, но ${host} не открылся: сайт не прислал всю цепочку сертификатов. Напишите владельцу сайта.`,
            }
          : undefined;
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
        name: x.name,
        host: hostName(x.host),
        repo: x.repo,
        branch: x.branch,
        folder: x.folder,
        certs: certs.filter((c) => this.s.certs[c.fp]!.sources.includes(x.id)).length,
        commit: x.commit,
        checkedAt: x.checkedAt,
        problem: x.problem,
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
      busy: this.busy,
      broken: last && at ? { tool: last.inst.name, at: at[1] } : undefined,
      failed: this.failed,
    };
  }
}
