/**
 * When in the week the work happens: active time by weekday and hour of the day, one hue from
 * faint to full. The busiest hour is named in words; pointing at a cell reads it out in the
 * card's head, so no number hides behind a shade.
 */

import { WEEKDAYS, formatSpan, heatStep, hourLabel, type HeatCell, type WeekGrid } from '../../lib/activityModel.ts';

const pad = (hour: number): string => String(hour).padStart(2, '0');

export function WeekHeat({
  grid,
  onHover,
}: {
  grid: WeekGrid;
  /** The cell pointed at, or null. */
  onHover: (cell: HeatCell | null) => void;
}): React.JSX.Element {
  return (
    <div className="sx-heat">
      <div className="sx-heat-grid" onMouseLeave={() => onHover(null)} role="img" aria-label="Active time by weekday and hour of the day">
        {grid.rows.map((row, day) => (
          <div key={WEEKDAYS[day]} className="sx-heat-line">
            <span className="sx-heat-day">{WEEKDAYS[day]}</span>
            <span className="sx-heat-row">
              {row.map((value, hour) => (
                <span
                  key={hour}
                  className={`sx-cell s${heatStep(value, grid.max)}`}
                  title={`${hourLabel(day, hour)}: ${value > 0 ? formatSpan(value) : 'nothing'}`}
                  onMouseEnter={() => onHover({ day, hour, value })}
                />
              ))}
            </span>
            <span className="sx-heat-total tabular" title={`${WEEKDAYS[day]}: ${formatSpan(grid.rowTotals[day] ?? 0)}`}>
              {(grid.rowTotals[day] ?? 0) > 0 ? formatSpan(grid.rowTotals[day] ?? 0) : '-'}
            </span>
          </div>
        ))}
        <div className="sx-heat-line" aria-hidden="true">
          <span className="sx-heat-day" />
          <span className="sx-heat-row sx-heat-hours">
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour}>{hour % 3 === 0 ? pad(hour) : ''}</span>
            ))}
          </span>
          <span className="sx-heat-total" />
        </div>
      </div>
      <div className="sx-heat-key" aria-hidden="true">
        <span>Less</span>
        {[1, 2, 3, 4, 5].map((step) => (
          <span key={step} className={`sx-cell s${step}`} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
