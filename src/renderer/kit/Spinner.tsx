export function Spinner({ className }: { className?: string | undefined }) {
  return <span className={['hx-spin', className].filter(Boolean).join(' ')} aria-hidden="true" />;
}
