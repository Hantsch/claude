/** A small label for a state, kind or version. Tones: ok, warn (amber, "needs you"), bad, info, muted. */

export type ChipTone = 'ok' | 'warn' | 'bad' | 'info' | 'muted';

export function Chip({
  tone,
  title,
  children,
}: {
  tone?: ChipTone;
  title?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <span className={`chip${tone === undefined ? '' : ` ${tone}`}`} title={title}>
      {children}
    </span>
  );
}
