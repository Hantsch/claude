/**
 * The work over time: one column per day, week or month, stacked by project in the colours the
 * ring uses. The value axis starts at zero; pointing at a column names its day and what each
 * project put into it.
 */

import { useState } from 'react';
import {
  axisTicks,
  formatMetric,
  formatTick,
  type ShareSegment,
  type StatsMetric,
  type TimeBucket,
} from '../../lib/activityModel.ts';
import { seriesColor } from './ProjectShares.tsx';

/** About this many columns get a label under them. */
const LABELS = 7;

export function TimeColumns({
  buckets,
  segments,
  metric,
  hovered,
  onHover,
}: {
  buckets: readonly TimeBucket[];
  /** The series, bottom of the stack first; the one without a key is "Other". */
  segments: readonly ShareSegment[];
  metric: StatsMetric;
  /** The id of the series pointed at anywhere in the view; the others step back. */
  hovered: string | null;
  onHover: (id: string | null) => void;
}): React.JSX.Element {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(0, ...buckets.map((bucket) => bucket.total));
  const ticks = axisTicks(peak, metric);
  const top = ticks[ticks.length - 1] ?? 0;
  const every = Math.max(1, Math.ceil(buckets.length / LABELS));
  const valueOf = (bucket: TimeBucket, segment: ShareSegment): number =>
    segment.key === null ? bucket.other : (bucket.values[segment.key] ?? 0);

  const shown = active === null ? null : (buckets[active] ?? null);
  const at = active === null ? 0 : (active + 0.5) / buckets.length;

  return (
    <div className="sx-time">
      {segments.length > 1 && (
        <ul className="sx-legend" onMouseLeave={() => onHover(null)}>
          {segments.map((segment) => (
            <li key={segment.id} className={hovered !== null && hovered !== segment.id ? 'sx-dim' : ''} onMouseEnter={() => onHover(segment.id)}>
              <span className="sx-swatch" style={{ background: seriesColor(segment.slot) }} aria-hidden="true" />
              <span className="ellipsis" title={segment.name}>
                {segment.name}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="sx-chart">
        <div className="sx-yaxis" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${top > 0 ? (tick / top) * 100 : 0}%` }}>
              {formatTick(tick, metric)}
            </span>
          ))}
        </div>

        <div className="sx-plot" onMouseLeave={() => setActive(null)}>
          {ticks.map((tick) => (
            <span key={tick} className="sx-gridline" style={{ bottom: `${top > 0 ? (tick / top) * 100 : 0}%` }} aria-hidden="true" />
          ))}
          <div className="sx-bars" role="img" aria-label={`${buckets.length} columns, the highest ${formatMetric(peak, metric)}`}>
            {buckets.map((bucket, index) => (
              <div
                key={bucket.id}
                className={`sx-slot${active === index ? ' on' : ''}${buckets.length > 45 ? ' dense' : ''}`}
                onMouseEnter={() => setActive(index)}
              >
                {bucket.total > 0 && (
                  <div className="sx-bar" style={{ height: `${top > 0 ? (bucket.total / top) * 100 : 0}%` }}>
                    {segments.map((segment) => {
                      const value = valueOf(bucket, segment);
                      return value <= 0 ? null : (
                        <span
                          key={segment.id}
                          className={hovered !== null && hovered !== segment.id ? 'sx-dim' : ''}
                          style={{ flexGrow: value, background: seriesColor(segment.slot) }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          {shown !== null && (
            <div className={`sx-tip ${at < 0.25 ? 'start' : at > 0.75 ? 'end' : 'mid'}`} style={{ left: `${at * 100}%` }} role="status">
              <span className="sx-tip-title">{shown.title}</span>
              <span className="sx-tip-total tabular">{shown.total > 0 ? formatMetric(shown.total, metric) : 'Nothing'}</span>
              {segments.map((segment) => {
                const value = valueOf(shown, segment);
                return value <= 0 ? null : (
                  <span key={segment.id} className="sx-tip-row">
                    <span className="sx-swatch" style={{ background: seriesColor(segment.slot) }} aria-hidden="true" />
                    <span className="ellipsis">{segment.name}</span>
                    <span className="tabular">{formatMetric(value, metric)}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <span aria-hidden="true" />
        <div className="sx-xaxis" aria-hidden="true">
          {buckets.map((bucket, index) => (
            <span key={bucket.id}>{(buckets.length - 1 - index) % every === 0 && <span>{bucket.label}</span>}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
