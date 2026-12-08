/**
 * Statistics: what the Claude Code session logs say about the owner's work - how much on which
 * project, on which days, at which hours, with which models. Only for the owner's own eyes: the
 * numbers come from times and counts in the logs (`core/activity`), nothing leaves the machine.
 *
 * One row of choices on top - the measure and the range - applies to everything below it. A
 * project keeps its colour whatever is chosen. The model (`lib/activityModel.ts`) does the
 * arithmetic; this file lays it out.
 */

import { useMemo, useState } from 'react';
import { useAppData } from '../data.tsx';
import {
  STATS_METRICS,
  STATS_RANGES,
  busiestBucket,
  busiestHour,
  dayKey,
  daysInRange,
  formatDay,
  formatMetric,
  formatShare,
  formatSpan,
  hourLabel,
  kpis,
  modelLabel,
  modelTotals,
  parseDay,
  projectTotals,
  shares as sharesOf,
  timeBuckets,
  weekGrid,
  type HeatCell,
  type StatsMetric,
  type StatsRange,
} from '../lib/activityModel.ts';
import { formatAge, formatTokens } from '../lib/format.ts';
import '../stats.css';
import { ProjectShares } from './stats/ProjectShares.tsx';
import { TimeColumns } from './stats/TimeColumns.tsx';
import { WeekHeat } from './stats/WeekHeat.tsx';
import { EmptyState } from './ui/EmptyState.tsx';
import { StickyHeader } from './ui/StickyHeader.tsx';
import { ViewHeader } from './ui/ViewHeader.tsx';
import { useStoredChoice } from './ui/hooks.ts';

const RANGES: readonly StatsRange[] = STATS_RANGES.map((entry) => entry.id);
const METRICS: readonly StatsMetric[] = STATS_METRICS.map((entry) => entry.id);

/** How many models are listed. */
const MODELS_SHOWN = 6;

const UNIT_WORD = { day: 'day', week: 'week', month: 'month' } as const;

export function StatsView(): React.JSX.Element {
  const { activity, projects, repo, now, navigate } = useAppData();
  const [range, setRange] = useStoredChoice<StatsRange>('scrum-control.statsRange', RANGES, '30');
  const [metric, setMetric] = useStoredChoice<StatsMetric>('scrum-control.statsMetric', METRICS, 'time');
  /** The series pointed at in any chart: a project key, or `other`. */
  const [hovered, setHovered] = useState<string | null>(null);
  const [cell, setCell] = useState<HeatCell | null>(null);

  // The charts change with the day, not with the 5 s beat of the clock.
  const today = parseDay(dayKey(now)).getTime();

  const names = useMemo(() => new Map(activity.projects.map((project) => [project.key, project.name])), [activity.projects]);
  // A project's colour follows its all-time rank by time, so it survives every range and measure.
  const overall = useMemo(() => projectTotals(activity.days, 'time').map((entry) => entry.key), [activity.days]);
  const known = useMemo(
    () => new Set([...repo.projects.map((project) => project.key), ...projects.map((project) => project.key)]),
    [repo.projects, projects],
  );

  const days = useMemo(() => daysInRange(activity.days, range, today), [activity.days, range, today]);
  const figures = useMemo(() => kpis(days, range, today), [days, range, today]);
  const share = useMemo(() => sharesOf(days, metric, names, overall), [days, metric, names, overall]);
  const time = useMemo(() => timeBuckets(days, range, today, metric, share.shown), [days, range, today, metric, share.shown]);
  const grid = useMemo(() => weekGrid(days), [days]);
  const models = useMemo(() => modelTotals(days), [days]);
  const topByTime = useMemo(() => projectTotals(days, 'time')[0] ?? null, [days]);

  const measure = STATS_METRICS.find((entry) => entry.id === metric) ?? STATS_METRICS[0]!;
  const rangeLabel = STATS_RANGES.find((entry) => entry.id === range)?.label ?? '';
  const since = range === 'all' && activity.days[0] !== undefined ? `since ${formatDay(activity.days[0].day, now)}` : `last ${rangeLabel}`;
  const peakHour = busiestHour(grid);
  const peakColumn = busiestBucket(time.buckets);

  const read = activity.indexing
    ? `reading the logs, ${activity.filesDone} of ${activity.filesTotal}`
    : activity.scannedAt === null
      ? ''
      : `read ${formatAge(Math.max(0, now - activity.scannedAt))}`;
  const subtitle = [
    'From your Claude Code session logs',
    activity.sessions > 0 ? `${activity.sessions.toLocaleString('en-US')} sessions` : '',
    read,
  ]
    .filter((part) => part !== '')
    .join(' - ');

  let body: React.JSX.Element;
  if (activity.days.length === 0 && (activity.indexing || activity.scannedAt === null)) {
    body = (
      <div className="empty" role="status">
        Reading your session logs...
        {activity.filesTotal > 0 && ` ${activity.filesDone} of ${activity.filesTotal}`}
      </div>
    );
  } else if (activity.days.length === 0) {
    body = (
      <EmptyState icon="chart" title="No session logs yet">
        The statistics fill up once Claude Code has worked in a project. Only times and counts are read from the
        logs, never what was said.
      </EmptyState>
    );
  } else {
    const perDay = (value: number): string => (figures.activeDays > 0 ? (value / figures.activeDays).toFixed(1) : '0');
    const sideBySide = figures.projectMs > figures.clockMs * 1.01;
    const tiles = [
      {
        label: 'Active time',
        value: formatSpan(figures.clockMs),
        sub: figures.clockMs <= 0 ? 'no work in this range' : sideBySide ? `${formatSpan(figures.projectMs)} across projects` : 'one project at a time',
        title:
          'Time on the clock in which at least one session was at work. "Across projects" adds up each project\'s own time, so projects at work side by side count for each of them.',
      },
      {
        label: 'Active days',
        value: String(figures.activeDays),
        sub: `of ${figures.spanDays} - longest run ${figures.longestStreak}`,
        title: 'Days with any session activity, and the longest run of such days in a row.',
      },
      {
        label: 'Projects',
        value: String(figures.projects),
        sub: topByTime === null ? 'none' : `most: ${names.get(topByTime.key) ?? topByTime.key}`,
        title: 'Projects with any session activity.',
      },
      {
        label: 'Sessions',
        value: figures.sessions.toLocaleString('en-US'),
        sub: `${perDay(figures.sessions)} per active day`,
        title: 'Sessions started.',
      },
      {
        label: 'Prompts',
        value: figures.prompts.toLocaleString('en-US'),
        sub: figures.sessions > 0 ? `${(figures.prompts / figures.sessions).toFixed(1)} per session` : '-',
        title: 'Prompts you sent.',
      },
      {
        label: 'Output tokens',
        value: formatTokens(figures.tokensOut),
        sub: models[0] === undefined ? '-' : `mostly ${modelLabel(models[0].model)}`,
        title: 'Output tokens of the sessions themselves. Subagents write their own logs and are not counted.',
      },
    ];

    const nothing = <p className="sx-quiet">{range === 'all' ? 'Nothing yet.' : `Nothing in the last ${rangeLabel}.`}</p>;
    const topModel = models[0]?.value ?? 0;

    body = (
      <>
        <div className="sx-stats" aria-label="Figures">
          {tiles.map((tile) => (
            <div key={tile.label} className="stat" title={tile.title}>
              <span className="stat-label">{tile.label}</span>
              <span className="stat-value">{tile.value}</span>
              <span className="stat-sub" title={tile.sub}>
                {tile.sub}
              </span>
            </div>
          ))}
        </div>

        <div className="sx-grid">
          <section className="card sx-card sx-projects" aria-label="Projects">
            <div className="card-head">
              <h2 className="card-title">Projects</h2>
              <span className="sx-aside">
                {measure.noun}, {since}
              </span>
            </div>
            <div className="card-body">
              {share.total <= 0 ? (
                nothing
              ) : (
                <ProjectShares
                  shares={share}
                  metric={metric}
                  noun={measure.noun}
                  hovered={hovered}
                  onHover={setHovered}
                  isKnown={(key) => known.has(key)}
                  onOpen={(key) => navigate({ tab: 'projects', projectKey: key })}
                />
              )}
            </div>
          </section>

          <section className="card sx-card sx-over-time" aria-label="Over time">
            <div className="card-head">
              <h2 className="card-title">Over time</h2>
              <span className="sx-aside tabular">
                {measure.noun} per {UNIT_WORD[time.unit]}
                {peakColumn !== null && ` - most on ${peakColumn.title}: ${formatMetric(peakColumn.total, metric)}`}
              </span>
            </div>
            <div className="card-body">
              {share.total <= 0 ? (
                nothing
              ) : (
                <TimeColumns buckets={time.buckets} segments={share.segments} metric={metric} hovered={hovered} onHover={setHovered} />
              )}
            </div>
          </section>

          <section className="card sx-card sx-week" aria-label="When you work">
            <div className="card-head">
              <h2 className="card-title">When you work</h2>
              <span className="sx-aside tabular" role="status">
                {cell !== null
                  ? `${hourLabel(cell.day, cell.hour)}: ${cell.value > 0 ? formatSpan(cell.value) : 'nothing'}`
                  : peakHour === null
                    ? 'active time by weekday and hour'
                    : `active time - busiest hour ${hourLabel(peakHour.day, peakHour.hour)}`}
              </span>
            </div>
            <div className="card-body">{grid.max <= 0 ? nothing : <WeekHeat grid={grid} onHover={setCell} />}</div>
          </section>

          <section className="card sx-card sx-models-card" aria-label="Models">
            <div className="card-head">
              <h2 className="card-title">Models</h2>
              <span className="sx-aside">output tokens, {since}</span>
            </div>
            <div className="card-body">
              {models.length === 0 ? (
                nothing
              ) : (
                <>
                  <ul className="sx-models">
                    {models.slice(0, MODELS_SHOWN).map((entry) => (
                      <li key={entry.model} title={`${entry.model}: ${Math.round(entry.value).toLocaleString('en-US')} output tokens`}>
                        <span className="sx-model-name mono ellipsis">{modelLabel(entry.model)}</span>
                        <span className="sx-model-bar" aria-hidden="true">
                          <span style={{ width: `${topModel > 0 ? (entry.value / topModel) * 100 : 0}%` }} />
                        </span>
                        <span className="tabular">{formatMetric(entry.value, 'tokens')}</span>
                        <span className="sx-rank-share tabular">{formatShare(entry.share)}</span>
                      </li>
                    ))}
                  </ul>
                  {models.length > MODELS_SHOWN && <p className="sx-foot">+ {models.length - MODELS_SHOWN} more</p>}
                </>
              )}
            </div>
          </section>
        </div>

        <p className="sx-note">
          Active time counts the stretches in which a session wrote to its log, with pauses of up to five minutes (thirty while a
          tool runs) bridged: how long Claude Code was at work for you, not hours at the desk. Project time is the same per
          project, so projects at work side by side each count their own.
        </p>
      </>
    );
  }

  return (
    <div className="view sx-view">
      <StickyHeader>
        <ViewHeader title="Statistics" subtitle={subtitle}>
          <div className="seg" role="group" aria-label="Measure">
            {STATS_METRICS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={metric === entry.id ? 'on' : ''}
                aria-pressed={metric === entry.id}
                title={entry.hint}
                onClick={() => setMetric(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Range">
            {STATS_RANGES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={range === entry.id ? 'on' : ''}
                aria-pressed={range === entry.id}
                onClick={() => setRange(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </ViewHeader>
      </StickyHeader>
      {body}
    </div>
  );
}
