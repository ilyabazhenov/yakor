import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from 'react';
import { Icon } from './Icon';

interface FieldProps {
  label: string;
  hint?: ReactNode | undefined;
  /** Shown instead of the hint; marks the field invalid. */
  error?: string | undefined;
  /** Renders the control; receives the ids to wire up. */
  children: (ids: { id: string; describedBy?: string | undefined; invalid: boolean; labelId: string }) => ReactNode;
  aside?: ReactNode | undefined;
  /** The control is a group of its own (a segmented choice): the title is not a <label> of nothing but the
   *  group's name — the child gets `labelId` for `aria-labelledby`. */
  group?: boolean | undefined;
}

/** Label above, control, then one line of hint or error. */
export function Field({ label, hint, error, children, aside, group }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;
  return (
    <div className={`hx-field ${error ? 'is-invalid' : ''}`}>
      <div className="hx-field-head">
        {group ? <span className="hx-field-label" id={`${id}-label`}>{label}</span> : <label className="hx-field-label" htmlFor={id}>{label}</label>}
        {aside}
      </div>
      {children({ id, describedBy: note ? noteId : undefined, invalid: !!error, labelId: `${id}-label` })}
      {note && (
        <p className="hx-field-note" id={noteId} role={error ? 'alert' : undefined}>
          {error && <Icon name="alert" size={14} />}
          <span>{note}</span>
        </p>
      )}
    </div>
  );
}

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement> | undefined;
  invalid?: boolean | undefined;
  /** Marks a field is found by, to put the focus there. */
  [data: `data-${string}`]: string | undefined;
};

export function TextInput({ invalid, className, ...rest }: InputProps) {
  return <input className={`hx-input ${className ?? ''}`} aria-invalid={invalid || undefined} spellCheck={false} autoComplete="off" {...rest} />;
}

type SearchProps = InputProps & {
  /** Esc clears the text before the elements around hear it. A listener on `document` in the capture phase still comes first. */
  onClear?: (() => void) | undefined;
  /** A low grey field for a toolbar. */
  quiet?: boolean | undefined;
};

/** `className` goes to the wrapper: it is what a layout gives a width to. */
export function SearchInput({ className, onClear, onKeyDown, quiet, ...rest }: SearchProps) {
  return (
    <span className={['hx-search', quiet && 'is-quiet', className].filter(Boolean).join(' ')}>
      <Icon name="search" size={14} />
      <TextInput
        type="search"
        {...rest}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.key !== 'Escape' || e.defaultPrevented || !onClear || !e.currentTarget.value) return;
          e.preventDefault();
          e.stopPropagation();
          onClear();
        }}
      />
    </span>
  );
}

/** Secret field with a show/hide button. */
export function SecretInput({ invalid, showLabel, hideLabel, className, ...rest }: InputProps & { showLabel: string; hideLabel: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="hx-input-wrap">
      <input className={`hx-input hx-input--secret ${className ?? ''}`} type={shown ? 'text' : 'password'} aria-invalid={invalid || undefined} spellCheck={false} autoComplete="off" {...rest} />
      <button type="button" className="hx-input-btn" aria-label={shown ? hideLabel : showLabel} data-tip={shown ? hideLabel : showLabel} data-tip-align="end" onClick={() => setShown((v) => !v)}>
        <Icon name={shown ? 'eyeOff' : 'eye'} size={14} />
      </button>
    </span>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] };

export function SelectInput({ options, className, style, ...rest }: SelectProps) {
  // Width limits go on the wrapper so the chevron stays inside the field.
  return (
    <span className="hx-input-wrap" style={style}>
      <select className={`hx-input hx-select ${className ?? ''}`} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <Icon name="chevronDown" size={14} className="hx-select-chevron" />
    </span>
  );
}

/** One-line result of a check: working, ok or error. */
export function StatusLine({ tone, children }: { /** `attn` — done, but there is something to look at. */ tone: 'busy' | 'ok' | 'attn' | 'error'; children: ReactNode }) {
  return (
    <p className={`hx-status-line is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {tone === 'busy' ? <span className="hx-spin" aria-hidden="true" /> : <Icon name={tone === 'ok' ? 'check' : 'alert'} size={14} />}
      <span>{children}</span>
    </p>
  );
}
