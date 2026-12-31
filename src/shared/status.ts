import type { Label } from '../i18n/say.ts';
import type { CertView, Snapshot, SourceView, ToolView } from './model.ts';

export const yes = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'yes');
export const waits = (s: Snapshot): CertView[] => s.certs.filter((c) => c.decision === 'wait');
export const gone = (s: Snapshot): CertView | undefined => yes(s).find((c) => c.goneAt && !c.kept);
export const count = (t: ToolView, what: string): number => Object.values(t.pairs).filter((p) => p === what).length;

/** Одно дело: что не так и о чём именно. */
export type Matter =
  | { is: 'damaged' }
  /** Mac доверяет сертификату, на который согласия нет. */
  | { is: 'torn'; tool: ToolView; fp: string; certs: Label[] }
  | { is: 'gone'; cert: CertView }
  | { is: 'lost'; tools: ToolView[] }
  | { is: 'wait'; certs: CertView[] }
  /** Человек сертификат убрал, а здесь он остался. */
  | { is: 'left'; tools: ToolView[] }
  /** Своя настройка, команда или администратор. */
  | { is: 'help'; tools: ToolView[] }
  | { is: 'site'; tools: ToolView[] }
  | { is: 'deaf'; sources: SourceView[] }
  | { is: 'off'; tools: ToolView[] }
  | { is: 'fresh'; tools: ToolView[] };

/**
 * Все дела по порядку, от самого важного. Обзор берёт первое, окошко — все, значок и подсказка — первое.
 * Пустой список — единственный случай, когда можно сказать «Всё на месте».
 */
export function matters(s: Snapshot): Matter[] {
  if (s.damaged) return [{ is: 'damaged' }];
  if (!s.ready) return [];
  const out: Matter[] = [];
  const have = yes(s).length > 0;
  const tools = (f: (t: ToolView) => unknown) => s.tools.filter(f);
  const add = (is: 'lost' | 'left' | 'help' | 'site' | 'off' | 'fresh', l: ToolView[]) =>
    l.length && out.push({ is, tools: l });
  for (const tool of s.tools)
    if (tool.trouble?.kind === 'left' && tool.trouble.fp)
      out.push({ is: 'torn', tool, fp: tool.trouble.fp, certs: tool.trouble.certs ?? [] });
  const old = gone(s);
  if (old) out.push({ is: 'gone', cert: old });
  add(
    'lost',
    tools((t) => count(t, 'lost')),
  );
  const wait = waits(s);
  if (wait.length) out.push({ is: 'wait', certs: wait });
  add(
    'left',
    tools((t) => t.trouble?.kind === 'left' && !t.trouble.fp),
  );
  if (have) {
    add(
      'help',
      tools((t) => !t.accepted && (t.trouble?.kind === 'own' || t.trouble?.kind === 'admin')),
    );
    add(
      'site',
      tools((t) => t.trouble?.kind === 'site'),
    );
  }
  // Случайный сбой ещё пройдёт сам: о нём говорит только страница репозитория.
  const deaf = s.sources.filter((r) => r.problem?.told);
  if (deaf.length) out.push({ is: 'deaf', sources: deaf });
  if (have) {
    add(
      'off',
      tools((t) => count(t, 'off')),
    );
    add(
      'fresh',
      tools((t) => s.fresh.includes(t.id)),
    );
  }
  return out;
}

/** Инструменты, о которых молчим, но и «доверяют все» сказать нельзя. */
export const except = (s: Snapshot): ToolView[] =>
  s.tools.filter((t) => count(t, 'sealed') || count(t, 'unsure') || (t.accepted && t.trouble));

/** Замена узнаётся по имени без номера и года: «Root CA 2012» и «Root CA 2027». Сертификаты без имени не сравниваем. */
const stem = (n: Label): string | null =>
  typeof n === 'string'
    ? n.replace(/\bG?\d+\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase() || null // prettier-ignore
    : null;
const near = (a: CertView, b: CertView) => a.group === b.group || (!!a.source && a.source === b.source);
export function replacement(certs: CertView[], c: CertView): CertView | undefined {
  const name = stem(c.name);
  const all = certs.filter((x) => name && x.fp !== c.fp && near(x, c) && stem(x.name) === name && x.to > c.to);
  const rank = (x: CertView) => ['yes', 'wait', 'no'].indexOf(x.decision);
  return all.sort((a, b) => rank(a) - rank(b))[0];
}
