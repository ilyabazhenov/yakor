import { ICON_PATHS, type IconName } from './icon-paths';

export type { IconName };

export interface IconProps {
  name: IconName;
  size?: number | undefined;
  /** Accessible name; without it the icon is decorative. */
  label?: string | undefined;
  className?: string | undefined;
  /** Paints the stroke; without it the icon takes the text's colour. */
  color?: string | undefined;
}

export function Icon({ name, size = 16, label, className, color }: IconProps) {
  // The grid shrinks with the icon, the stroke on the screen stays as thick as its neighbours'.
  const stroke = ((size <= 12 ? 1.25 : 1.5) * 16) / size;
  const dotted = name === 'more' || name === 'grip';
  // «Stop» is the one filled sign: an outlined square reads as an empty checkbox.
  const filled = name === 'stop';
  return (
    <svg
      className={className ? `hx-icon ${className}` : 'hx-icon'}
      style={color ? { color } : undefined}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={dotted ? stroke * 1.5 : stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
