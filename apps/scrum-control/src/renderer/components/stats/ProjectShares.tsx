/**
 * How the work divides over the projects: a ring of the largest five and "Other", and beside it
 * every project as a ranked row with its value and share. The rows are the table of the ring -
 * a project's name and number never depend on its colour - and pointing at either one marks the
 * same project in both. A row opens the project's page when the app knows the project.
 */

import { useState } from 'react';
import { formatMetric, formatShare, type ShareRow, type Shares, type StatsMetric } from '../../lib/activityModel.ts';

/** The colour of a series slot; a project inside "Other" has none of its own. */
export const seriesColor = (slot: number | null): string => (slot === null ? 'var(--series-other)' : `var(--series-${slot})`);

const SIZE = 200;
const CENTER = SIZE / 2;
const OUTER = 94;
const INNER = 62;

/** A point on a circle around the centre; the angle runs clockwise from twelve o'clock. */
const point = (radius: number, angle: number): string =>
  `${(CENTER + radius * Math.sin(angle)).toFixed(2)} ${(CENTER - radius * Math.cos(angle)).toFixed(2)}`;

/** The slice of the ring between two angles. */
function slice(from: number, to: number): string {
  const large = to - from > Math.PI ? 1 : 0;
  return `M${point(OUTER, from)}A${OUTER} ${OUTER} 0 ${large} 1 ${point(OUTER, to)}L${point(INNER, to)}A${INNER} ${INNER} 0 ${large} 0 ${point(INNER, from)}Z`;
}

/** How many rows the list shows before "Show all". */
const ROWS_SHOWN = 8;

export function ProjectShares({
  shares,
  metric,
  noun,
  hovered,
  onHover,
  isKnown,
  onOpen,
}: {
  shares: Shares;
  metric: StatsMetric;
  /** What the numbers count, for the middle of the ring: `active time`. */
  noun: string;
  /** The id of the segment pointed at (a project key, or `other`); shared with the other charts. */
  hovered: string | null;
  onHover: (id: string | null) => void;
  /** Whether the app has a page for a project key. */
  isKnown: (key: string) => boolean;
  onOpen: (key: string) => void;
}): React.JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const { segments, rows, total } = shares;
  const focus = segments.find((segment) => segment.id === hovered) ?? null;
  const rowId = (row: ShareRow): string => (row.slot === null ? 'other' : row.key);
  const listed = showAll ? rows : rows.slice(0, ROWS_SHOWN);
  const top = rows[0]?.value ?? 0;

  let angle = 0;
  const arcs = segments.map((segment) => {
    const from = angle;
    angle += segment.share * Math.PI * 2;
    return { segment, from, to: angle };
  });

  return (
    <div className="sx-shares">
      <div className="sx-ring">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          width={SIZE}
          height={SIZE}
          role="img"
          aria-label={`Share of ${noun} by project: ${segments.map((s) => `${s.name} ${formatShare(s.share)}`).join(', ')}`}
          onMouseLeave={() => onHover(null)}
        >
          {arcs.length === 1 ? (
            <circle
              cx={CENTER}
              cy={CENTER}
              r={(OUTER + INNER) / 2}
              fill="none"
              stroke={seriesColor(arcs[0]!.segment.slot)}
              strokeWidth={OUTER - INNER}
              onMouseEnter={() => onHover(arcs[0]!.segment.id)}
            />
          ) : (
            arcs.map(({ segment, from, to }) => (
              <path
                key={segment.id}
                className={`sx-slice${hovered !== null && hovered !== segment.id ? ' sx-dim' : ''}`}
                d={slice(from, to)}
                fill={seriesColor(segment.slot)}
                onMouseEnter={() => onHover(segment.id)}
              />
            ))
          )}
        </svg>
        <div className="sx-ring-mid" aria-hidden="true">
          <span className="sx-ring-value tabular">{formatMetric(focus?.value ?? total, metric)}</span>
          <span className="sx-ring-label ellipsis">{focus === null ? noun : focus.name}</span>
          {focus !== null && <span className="sx-ring-share tabular">{formatShare(focus.share)}</span>}
        </div>
      </div>

      <div className="sx-rank">
        <ol className="sx-rank-list" onMouseLeave={() => onHover(null)}>
          {listed.map((row) => {
            const known = isKnown(row.key);
            const body = (
              <>
                <span className="sx-swatch" style={{ background: seriesColor(row.slot) }} aria-hidden="true" />
                <span className="sx-rank-name ellipsis">{row.name}</span>
                <span className="sx-rank-bar" aria-hidden="true">
                  <span style={{ width: `${top > 0 ? (row.value / top) * 100 : 0}%`, background: seriesColor(row.slot) }} />
                </span>
                <span className="sx-rank-value tabular">{formatMetric(row.value, metric)}</span>
                <span className="sx-rank-share tabular">{formatShare(row.share)}</span>
              </>
            );
            return (
              <li key={row.key} className={hovered !== null && hovered !== rowId(row) ? 'sx-dim' : ''} onMouseEnter={() => onHover(rowId(row))}>
                {known ? (
                  <button type="button" className="sx-rank-row" title={`Open ${row.name}`} onClick={() => onOpen(row.key)}>
                    {body}
                  </button>
                ) : (
                  <span className="sx-rank-row" title={row.key}>
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {rows.length > ROWS_SHOWN && (
          <button type="button" className="btn ghost small sx-more" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${rows.length} projects`}
          </button>
        )}
      </div>
    </div>
  );
}
