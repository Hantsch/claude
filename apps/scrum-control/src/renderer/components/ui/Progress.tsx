/** A thin progress bar. `value` and `max` are counts; the bar never overshoots. */

export function Progress({
  value,
  max,
  tone,
  title,
}: {
  value: number;
  max: number;
  tone?: 'ok' | 'warn' | 'bad';
  title?: string;
}): React.JSX.Element {
  const percent = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      className={`progress${tone === undefined ? '' : ` ${tone}`}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      title={title}
    >
      <span className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}
