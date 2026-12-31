import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ButtonVariant | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  icon?: IconName | undefined;
  iconRight?: IconName | undefined;
  /** Required for icon-only buttons: becomes the accessible name and the tooltip. */
  label?: string | undefined;
  /** Tooltip text for buttons that have a visible label too (e.g. a shortcut hint). */
  tip?: string | undefined;
  tipAlign?: 'start' | 'end' | undefined;
  tipSide?: 'top' | undefined;
  /** Work goes on: the spinner stands in place of the icon, not next to it. */
  busy?: boolean | undefined;
  children?: ReactNode | undefined;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconRight, label, tip, tipAlign, tipSide, busy, className, children, type = 'button', ...rest },
  ref,
) {
  const iconOnly = !children && !!icon;
  const iconSize = size === 'lg' ? 18 : size === 'sm' ? 14 : 16;
  // tip="" opts out when a wrapper shows the tooltip instead (e.g. around a disabled button).
  const tooltip = (tip ?? (iconOnly ? label : undefined)) || undefined;
  const cls = ['hx-btn', `hx-btn--${variant}`, `hx-btn--${size}`, iconOnly && 'hx-btn--icon', className].filter(Boolean).join(' ');
  return (
    <button
      ref={ref}
      type={type}
      className={cls}
      aria-label={iconOnly ? label : rest['aria-label']}
      data-tip={tooltip}
      data-tip-align={tooltip ? tipAlign : undefined}
      data-tip-side={tooltip ? tipSide : undefined}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <Spinner className="hx-btn-spin" /> : icon && <Icon name={icon} size={iconSize} />}
      {children && <span className="hx-btn-label">{children}</span>}
      {iconRight && <Icon name={iconRight} size={iconSize} />}
    </button>
  );
});
