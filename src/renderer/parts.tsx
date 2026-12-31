import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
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
}

/** Кнопка, которая не пропадает из обхода с клавиатуры, пока недоступна. */
export function Act({
  dis,
  busy,
  big,
  onClick,
  ...rest
}: Omit<ButtonProps, 'size'> & { dis?: boolean | undefined; big?: boolean | undefined }) {
  const off = dis || busy;
  return (
    <Button
      size={big ? 'md' : 'sm'}
      busy={busy}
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

export const Bar = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="yk-bar">
    <h2>{title}</h2>
    <span className="grow" />
    {children}
  </header>
);
export function Page({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <main className="yk-main">
      <Bar title={title}>{tools}</Bar>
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
    <h3>{title}</h3>
    <p>{text}</p>
    {children}
  </div>
);
export const Hex = ({ fp, mark }: { fp: string; mark?: (group: string, i: number) => string }) => (
  <code className="yk-hex">
    {fp.match(/.{4}/g)!.map((g, i) => (
      <span key={i} className={mark?.(g, i)}>
        {g}
      </span>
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

interface SheetProps {
  title: string;
  lead: string;
  children: ReactNode;
  foot: ReactNode;
  note?: ReactNode;
  onClose: () => void;
  /** Enter в поле ввода — то же, что главная кнопка. */
  onEnter?: () => void;
}
/** Окно поверх экрана: фокус не выходит наружу, Esc закрывает, потом фокус возвращается. */
export function Sheet({ title, lead, children, foot, note, onClose, onEnter }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    (box.current?.querySelector('input') ?? box.current)?.focus({ preventScroll: true });
    return () => {
      // Кнопки, с которой открыли, могло уже не стать.
      setTimeout(() =>
        (from?.isConnected && from !== document.body
          ? from
          : document.querySelector<HTMLElement>('.yk-main h1, .hx-nav-row.is-active')
        )?.focus({ preventScroll: true }),
      );
    };
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) {
      e.preventDefault();
      onEnter?.();
    } else if (e.key === 'Tab') {
      const all = [...box.current!.querySelectorAll<HTMLElement>('button, input')];
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? i <= 0 : i === all.length - 1) {
        e.preventDefault();
        all.at(e.shiftKey ? -1 : 0)?.focus();
      }
    }
  };
  return (
    <div className="hx-dialog-layer" onKeyDown={keys}>
      <div className="hx-dialog-scrim" onClick={onClose} />
      <div className="hx-dialog yk-dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t" tabIndex={-1} ref={box}>
        <div className="yk-dlg-in">
          <h2 id="dlg-t">{title}</h2>
          <p className="yk-lead">{lead}</p>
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
