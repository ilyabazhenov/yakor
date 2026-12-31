import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';

type SwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'type' | 'aria-checked'> & {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** Takes effect at once, unlike a checkbox in a form. Without visible words give it `aria-label` or `aria-labelledby`. */
export function Switch({ checked, onChange, className, children, onClick, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      {...rest}
      role="switch"
      aria-checked={checked}
      className={['hx-switch', checked && 'is-on', className].filter(Boolean).join(' ')}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onChange(!checked);
      }}
    >
      <i aria-hidden="true" />
      {children}
    </button>
  );
}

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
  checked: boolean;
  onChange?: ((checked: boolean) => void) | undefined;
  /** Only a part of the group is chosen. */
  mixed?: boolean | undefined;
};

/** The box alone: wrap it in a <label> with the words, or give it `aria-label`. */
export function Checkbox({ checked, onChange, mixed = false, className, ...rest }: CheckboxProps) {
  const box = useRef<HTMLInputElement>(null);
  // The browser drops `indeterminate` at every click: it is set again after a render, and after a click nobody answered.
  const [clicks, setClicks] = useState(0);
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed, checked, clicks]);
  return <input {...rest} ref={box} type="checkbox" className={['hx-check', className].filter(Boolean).join(' ')} checked={checked} onChange={(e) => {
    setClicks((n) => n + 1);
    onChange?.(e.target.checked);
  }} />;
}

/**
 * Arrows inside a `role="radiogroup"` of `role="radio"` buttons: the next one takes the focus and is chosen.
 * `focusOnly` leaves the choice to Enter or Space, for a choice that costs something.
 */
export function radioKeys(e: KeyboardEvent<HTMLElement>, focusOnly = false) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled, [aria-disabled="true"])')];
  const at = all.findIndex((b) => b === e.target);
  if (at < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const next = all[(at + step + all.length) % all.length]!;
  next.focus();
  if (!focusOnly && next !== e.target) next.click();
}

export interface SegmentOption<T> {
  id: T;
  label: ReactNode;
  tip?: string | undefined;
  /** Stays in place and says why in `tip`, but cannot be chosen. */
  disabled?: boolean | undefined;
}

interface SegmentsProps<T extends string | number> {
  /** The group's name; `labelledBy` — when it is already on the screen. */
  label?: string | undefined;
  labelledBy?: string | undefined;
  describedBy?: string | undefined;
  /** A list, or words by key when the order of keys is the order on the screen. */
  options: readonly SegmentOption<T>[] | Readonly<Record<T, ReactNode>>;
  /** `undefined` — nothing is chosen yet. */
  value: T | undefined;
  onChange: (value: T) => void;
  disabled?: boolean | undefined;
  /** Arrows move the focus, Enter or Space chooses: for a choice that costs something. */
  manual?: boolean | undefined;
  className?: string | undefined;
}

/** One of two to five. One tab stop, arrows inside, as a radio group has. */
export function Segments<T extends string | number>({ label, labelledBy, describedBy, options, value, onChange, disabled, manual, className }: SegmentsProps<T>) {
  const list = Array.isArray(options) ? (options as readonly SegmentOption<T>[]) : (Object.entries(options) as [T, ReactNode][]).map(([id, words]): SegmentOption<T> => ({ id, label: words }));
  const [at, setAt] = useState<T | null>(null);
  const open = list.filter((o) => !o.disabled);
  const wanted = manual && at !== null ? at : value;
  const stop = open.some((o) => o.id === wanted) ? wanted : open[0]?.id;
  return (
    <div
      className={['hx-seg', className].filter(Boolean).join(' ')}
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onKeyDown={(e) => radioKeys(e, manual)}
      onBlur={() => setAt(null)}
    >
      {list.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          aria-disabled={o.disabled || undefined}
          disabled={disabled}
          tabIndex={o.id === stop ? 0 : -1}
          data-tip={o.tip}
          className={o.id === value ? 'is-on' : ''}
          onFocus={manual ? () => setAt(o.id) : undefined}
          onClick={() => {
            if (!o.disabled) onChange(o.id);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
