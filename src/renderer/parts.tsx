import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Button, type ButtonProps } from './kit/Button';
import { Icon, type IconName } from './kit/Icon';
import { Spinner } from './kit/Spinner';
import { t } from '../i18n/index.ts';
import type { ToolKind } from '../shared/model.ts';
import type { Go } from '../shared/bridge.ts';
import type { Send, Toast } from './store.ts';

/** Общее для всех экранов: куда перейти и о чём попросить. */
export interface Ctx {
  send: Send;
  go: (screen: Go, focus?: string) => void;
  say: (t: Omit<Toast, 'id'>) => void;
  addRepo: () => void;
  addFile: () => void;
  /** Окно «Найти корневой сертификат». С адресом начинает искать сразу. */
  findRoot: (url?: string) => void;
}

/** Значок действия: на всех экранах он один. В истории значок показывает, чем кончилось, и может быть другим. */
export const SIGN = {
  connect: 'branch',
  add: 'plus',
  file: 'doc',
  /** Сверить отпечаток. */
  verify: 'task',
  /** Поставить сертификат на место: и в первый раз, и после поломки. */
  install: 'shield',
  /** Посмотреть, как дела сейчас, или попробовать ещё раз. */
  check: 'refresh',
  search: 'search',
  write: 'mail',
  site: 'globe',
  back: 'chevronLeft',
  redo: 'repeat',
  restart: 'repeat',
  undo: 'undo',
  /** Согласиться с тем, что есть. */
  keep: 'check',
  remove: 'trash',
  /** Отказаться: не доверять, отключить, забыть адрес. С Mac ничего не удаляется, поэтому не корзина. */
  refuse: 'x',
  edit: 'pencil',
  copy: 'copy',
  load: 'download',
  more: 'chevronDown',
  /** Эти два стоят справа: кнопка ничего не меняет, а ведёт в другое место приложения или в браузер. */
  go: 'chevronRight',
  web: 'external',
} as const satisfies Record<string, IconName>;

/** Без значка только отказ от действия: «Закрыть», «Позже», «Отмена». Это надо сказать прямо: `icon={null}`. */
type Signed = { icon: IconName | null } | { icon?: never; iconRight: IconName };

/** Кнопка, которая не пропадает из обхода с клавиатуры, пока недоступна. */
export function Act({
  dis,
  busy,
  big,
  icon,
  onClick,
  ...rest
}: Omit<ButtonProps, 'size' | 'icon' | 'iconRight'> &
  Signed & { dis?: boolean | undefined; big?: boolean | undefined }) {
  const off = dis || busy;
  return (
    <Button
      size={big ? 'md' : 'sm'}
      busy={busy}
      icon={icon ?? undefined}
      aria-disabled={off || undefined}
      onClick={off ? undefined : onClick}
      {...rest}
    />
  );
}

export function State({ kind, children }: { kind: 'busy' | 'attn' | 'bad'; children: ReactNode }) {
  return (
    <span className={`yk-state is-${kind}`}>
      {kind === 'busy' ? <Spinner /> : <Icon name="alert" />}
      {children}
    </span>
  );
}
export function Ok({ text = t('ui.trusts') }: { text?: string }) {
  return (
    <span className="yk-state is-ok" title={text}>
      <Icon name="check" />
      <span className="sr-only">{text}</span>
    </span>
  );
}
export const Quiet = ({ children }: { children: ReactNode }) => <span className="yk-quiet">{children}</span>;
export const Tile = ({ icon, attn }: { icon: IconName; attn?: boolean }) => (
  <span className={`yk-tile${attn ? ' is-attn' : ''}`}>
    <Icon name={icon} />
  </span>
);
export const TOOL_ICON: Record<ToolKind, IconName> = {
  keychain: 'key',
  node: 'node',
  java: 'java',
  python: 'python',
  uv: 'bolt',
  brew: 'brew',
};

/** Пути, файлы и переменные внутри фразы набираем моноширинным. */
export function Rich({ children }: { children: string }) {
  return children
    .split(
      /((?:~|\/)[\w.@+-]*\/[\w./@+-]*[\w@+-]|~\/\.\w+|\bcacerts\b|\bcert\.pem\b|\b[A-Z]+(?:_[A-Z]+)+\b|\bgit clone\b|xcode-select --install|ssh-add --apple-use-keychain)/,
    )
    .map((x, i) => (i % 2 ? <code key={i}>{x}</code> : x));
}

/** Название раздела. Заголовком страницы оно служит, только если на ней нет своего. */
export const Bar = ({ title, own, children }: { title: string; own?: boolean; children?: ReactNode }) => (
  <header className="yk-bar">
    {own ? (
      <div className="yk-title">{title}</div>
    ) : (
      <h1 className="yk-title" tabIndex={-1}>
        {title}
      </h1>
    )}
    <span className="grow" />
    {children}
  </header>
);
export function Page({
  title,
  own,
  tools,
  children,
}: {
  title: string;
  /** На странице есть свой заголовок. */
  own?: boolean;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="yk-main">
      <Bar title={title} own={!!own}>
        {tools}
      </Bar>
      <div className="yk-body">
        <div className="yk-col">{children}</div>
      </div>
    </main>
  );
}
export const Kv = ({ rows }: { rows: (readonly [string, ReactNode] | null | false | undefined | '')[] }) =>
  rows.some(Boolean) && (
    <dl className="yk-kv">
      {rows.map((r) => (r ? [<dt key={r[0]}>{r[0]}</dt>, <dd key={`${r[0]}.`}>{r[1]}</dd>] : null))}
    </dl>
  );
export const Empty = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <div className="yk-empty">
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
  </div>
);
export const Hex = ({ fp }: { fp: string }) => (
  <code className="yk-hex">
    {fp.match(/.{4}/g)!.map((g, i) => (
      <span key={i}>{g}</span>
    ))}
  </code>
);
export const Bar100 = ({ value, label }: { value: number; label: string }) => (
  <div
    className="yk-progress"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(value)}
  >
    <i style={{ width: `${value}%` }} />
  </div>
);

/** Окно поверх экрана: фокус не выходит наружу, Esc закрывает, Enter в поле ввода — то же, что главная кнопка. */
export function dialogKeys(box: RefObject<HTMLElement | null>, onClose: () => void, onEnter?: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Enter' && (e.target as HTMLElement).matches('input') && onEnter) {
      e.preventDefault();
      onEnter();
    } else if (e.key === 'Tab') {
      const all = [...box.current!.querySelectorAll<HTMLElement>('button, input, select')].filter(
        (x) => x.offsetParent && x.tabIndex >= 0,
      );
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? i <= 0 : i === all.length - 1) {
        e.preventDefault();
        all.at(e.shiftKey ? -1 : 0)?.focus();
      }
    }
  };
}

/** Кнопка, с которой открыли первое окно. В очереди окна сменяют друг друга, а вернуться надо к ней. */
let opener: HTMLElement | null = null;
const MODAL = '[aria-modal]';
/** Запоминает, откуда открыли окно, и возвращает туда фокус, когда закроется последнее. */
export function useReturn(): void {
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (from && from !== document.body && !from.closest(MODAL)) opener = from;
    return () => {
      setTimeout(() => {
        // На месте этого окна уже следующее.
        if (document.querySelector(MODAL)) return;
        // Кнопки, с которой открыли, могло уже не стать.
        (opener?.isConnected
          ? opener
          : document.querySelector<HTMLElement>('.yk-main h1, .hx-nav-row.is-active')
        )?.focus({ preventScroll: true });
        opener = null;
      });
    };
  }, []);
}

interface SheetProps {
  title: string;
  lead: string;
  children: ReactNode;
  foot: ReactNode;
  /** Строка над заголовком. */
  above?: ReactNode;
  note?: ReactNode;
  /** Тревога: фокус встаёт на заголовок, чтобы Enter сразу после вставки ничего не решил. */
  alarm?: boolean;
  onClose: () => void;
  onEnter?: () => void;
}
export function Sheet({ title, lead, children, foot, above, note, alarm = false, onClose, onEnter }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useReturn();
  useEffect(() => {
    if (alarm) return head.current?.focus();
    const input = box.current?.querySelector('input');
    (input ?? box.current)?.focus({ preventScroll: true });
    input?.select();
  }, [alarm]);
  return (
    <div className="hx-dialog-layer" onKeyDown={dialogKeys(box, onClose, onEnter)}>
      <div className="hx-dialog-scrim" onClick={onClose} />
      <div
        className="hx-dialog yk-dlg"
        role={alarm ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="dlg-t"
        aria-describedby={alarm ? 'dlg-l' : undefined}
        tabIndex={-1}
        ref={box}
      >
        <div className="yk-dlg-in">
          <header className="yk-dlg-head">
            {above}
            <h2 id="dlg-t" tabIndex={-1} ref={head}>
              {title}
            </h2>
            <p className="yk-lead" id="dlg-l">
              {lead}
            </p>
          </header>
          {children}
        </div>
        {note && (
          <div className="yk-dlg-note" aria-live="polite">
            {note}
          </div>
        )}
        <footer className="yk-dlg-foot">{foot}</footer>
      </div>
    </div>
  );
}
