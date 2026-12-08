/**
 * The Statistics view as data: the report of the session logs (`core/activity`) cut to a range,
 * read by one measure and turned into what the charts draw - the shares per project, the columns
 * over time, the week grid, the models and the figures. Pure: the report and the clock come in
 * as arguments, so all of it is tested without a window.
 */

import type { ActivityCell, ActivityDay, ActivityReport } from '../../core/activity/types.ts';
import { formatTokens } from './format.ts';

// --- Range and measure ---

export type StatsRange = '7' | '30' | '90' | 'all';

export const STATS_RANGES: readonly { id: StatsRange; label: string; days: number | null }[] = [
  { id: '7', label: '7 days', days: 7 },
  { id: '30', label: '30 days', days: 30 },
  { id: '90', label: '90 days', days: 90 },
  { id: 'all', label: 'All time', days: null },
];

export type StatsMetric = 'time' | 'sessions' | 'prompts' | 'tokens';

export const STATS_METRICS: readonly { id: StatsMetric; label: string; noun: string; hint: string }[] = [
  {
    id: 'time',
    label: 'Time',
    noun: 'project time',
    hint: 'How long sessions of a project were at work. Two projects at work at the same moment both count it.',
  },
  { id: 'sessions', label: 'Sessions', noun: 'sessions', hint: 'Sessions started' },
  { id: 'prompts', label: 'Prompts', noun: 'prompts', hint: 'Prompts you sent' },
  { id: 'tokens', label: 'Tokens', noun: 'output tokens', hint: 'Output tokens of the sessions; subagents write their own logs and are not counted' },
];

export const metricOf = (cell: ActivityCell, metric: StatsMetric): number =>
  metric === 'time' ? cell.activeMs : metric === 'sessions' ? cell.sessions : metric === 'prompts' ? cell.prompts : cell.tokensOut;

// --- Days ---

const pad = (value: number): string => String(value).padStart(2, '0');

/** The local date of a moment, `YYYY-MM-DD`: the key the report's days carry. */
export function dayKey(at: number | Date): string {
  const date = typeof at === 'number' ? new Date(at) : at;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of a day key. */
export function parseDay(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

const addDays = (date: Date, days: number): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** The first day of a range that ends today; null for "all time". */
export function rangeStart(range: StatsRange, now: number): string | null {
  const days = STATS_RANGES.find((entry) => entry.id === range)?.days ?? null;
  return days === null ? null : dayKey(addDays(new Date(now), 1 - days));
}

export function daysInRange(days: readonly ActivityDay[], range: StatsRange, now: number): ActivityDay[] {
  const start = rangeStart(range, now);
  const today = dayKey(now);
  return days.filter((day) => (start === null || day.day >= start) && day.day <= today);
}

// --- Shares per project ---

export interface ProjectTotal {
  key: string;
  value: number;
}

/** Every project with a value above zero in these days, the largest first. */
export function projectTotals(days: readonly ActivityDay[], metric: StatsMetric): ProjectTotal[] {
  const totals = new Map<string, number>();
  for (const day of days) {
    for (const [key, cell] of Object.entries(day.projects)) {
      const value = metricOf(cell, metric);
      if (value > 0) totals.set(key, (totals.get(key) ?? 0) + value);
    }
  }
  return [...totals].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
}

/** How many colours tell projects apart; the palette has eight and is never cycled. */
export const SERIES_SLOTS = 8;
/** A chart names at most this many projects; the rest are "Other". */
export const MAX_SEGMENTS = 6;

/**
 * The colour slot (1..8) of each shown project. A colour belongs to a project, not to its rank:
 * the seven projects with the most time overall keep their slot whatever range or measure is
 * shown, and a project outside them takes a slot nothing on screen uses.
 */
export function assignSlots(overallOrder: readonly string[], shown: readonly string[]): Map<string, number> {
  const fixed = new Map(overallOrder.slice(0, SERIES_SLOTS - 1).map((key, index) => [key, index + 1]));
  const slots = new Map<string, number>();
  const used = new Set<number>();
  for (const key of shown) {
    const slot = fixed.get(key);
    if (slot === undefined) continue;
    slots.set(key, slot);
    used.add(slot);
  }
  // Free slots: the ones no project owns first (the eighth), then those of projects not on screen.
  const owned = new Set(fixed.values());
  const free: number[] = [];
  for (let slot = SERIES_SLOTS; slot >= 1; slot -= 1) if (!owned.has(slot)) free.push(slot);
  for (let slot = SERIES_SLOTS; slot >= 1; slot -= 1) if (owned.has(slot) && !used.has(slot)) free.push(slot);
  for (const key of shown) {
    if (slots.has(key)) continue;
    const slot = free.shift();
    if (slot === undefined) break;
    slots.set(key, slot);
  }
  return slots;
}

export interface ShareRow {
  key: string;
  name: string;
  value: number;
  /** 0..1 of the total. */
  share: number;
  /** The colour slot, null for a project that is part of "Other". */
  slot: number | null;
}

export interface ShareSegment {
  /** Stable id for React and hover: the project key, or `other`. */
  id: string;
  /** Null for "Other". */
  key: string | null;
  name: string;
  value: number;
  share: number;
  slot: number | null;
}

export interface Shares {
  total: number;
  /** Every project, the largest first. */
  rows: ShareRow[];
  /** What the charts draw: the largest projects and, when there are more, "Other". */
  segments: ShareSegment[];
  /** The keys of the projects that have a colour, in the order of `segments`. */
  shown: string[];
}

export function shares(
  days: readonly ActivityDay[],
  metric: StatsMetric,
  names: ReadonlyMap<string, string>,
  overallOrder: readonly string[],
): Shares {
  const totals = projectTotals(days, metric);
  const total = totals.reduce((sum, entry) => sum + entry.value, 0);
  const top = totals.length <= MAX_SEGMENTS ? totals : totals.slice(0, MAX_SEGMENTS - 1);
  const shown = top.map((entry) => entry.key);
  const slots = assignSlots(overallOrder, shown);
  const nameOf = (key: string): string => names.get(key) ?? key.split('/').pop() ?? key;
  const share = (value: number): number => (total > 0 ? value / total : 0);

  const rows = totals.map((entry) => ({
    key: entry.key,
    name: nameOf(entry.key),
    value: entry.value,
    share: share(entry.value),
    slot: slots.get(entry.key) ?? null,
  }));
  const segments: ShareSegment[] = top.map((entry) => ({
    id: entry.key,
    key: entry.key,
    name: nameOf(entry.key),
    value: entry.value,
    share: share(entry.value),
    slot: slots.get(entry.key) ?? null,
  }));
  const rest = totals.slice(top.length);
  if (rest.length > 0) {
    const value = rest.reduce((sum, entry) => sum + entry.value, 0);
    segments.push({ id: 'other', key: null, name: `Other (${rest.length} projects)`, value, share: share(value), slot: null });
  }
  return { total, rows, segments, shown };
}

// --- Over time ---

export type BucketUnit = 'day' | 'week' | 'month';

export interface TimeBucket {
  /** The first day of the bucket. */
  id: string;
  /** Short, for the axis: `Dec 8`, `Dec 2026`. */
  label: string;
  /** Long, for the tooltip: `Mon, Dec 8`, `Week of Dec 2`, `December 2026`. */
  title: string;
  /** By shown project key. */
  values: Record<string, number>;
  /** Everything that is not a shown project. */
  other: number;
  total: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Monday-first index of a date's weekday, 0..6. */
const weekdayOf = (date: Date): number => (date.getDay() + 6) % 7;

const shortDate = (date: Date): string => `${MONTHS[date.getMonth()]} ${date.getDate()}`;

/** `Dec 8`, with the year when it is not this one. */
export function formatDay(key: string, now: number): string {
  const date = parseDay(key);
  return date.getFullYear() === new Date(now).getFullYear() ? shortDate(date) : `${shortDate(date)}, ${date.getFullYear()}`;
}

/** Days up to a quarter are drawn one by one, up to two years by week, beyond that by month. */
export function bucketUnit(spanDays: number): BucketUnit {
  return spanDays <= 92 ? 'day' : spanDays <= 735 ? 'week' : 'month';
}

/**
 * The columns of the range: one per day, week or month of the calendar from the range's start
 * (the first day with activity for "all time") to today, empty ones included.
 */
export function timeBuckets(
  days: readonly ActivityDay[],
  range: StatsRange,
  now: number,
  metric: StatsMetric,
  shown: readonly string[],
): { unit: BucketUnit; buckets: TimeBucket[] } {
  const today = new Date(now);
  const startKey = rangeStart(range, now) ?? days[0]?.day ?? dayKey(today);
  const start = parseDay(startKey);
  const spanDays = Math.round((parseDay(dayKey(today)).getTime() - start.getTime()) / 86_400_000) + 1;
  const unit = bucketUnit(spanDays);

  const bucketStart = (date: Date): Date =>
    unit === 'day' ? date : unit === 'week' ? addDays(date, -weekdayOf(date)) : new Date(date.getFullYear(), date.getMonth(), 1);
  const next = (date: Date): Date =>
    unit === 'day' ? addDays(date, 1) : unit === 'week' ? addDays(date, 7) : new Date(date.getFullYear(), date.getMonth() + 1, 1);

  const buckets: TimeBucket[] = [];
  const byId = new Map<string, TimeBucket>();
  for (let cursor = bucketStart(start); cursor.getTime() <= today.getTime(); cursor = next(cursor)) {
    const id = dayKey(cursor);
    const bucket: TimeBucket = {
      id,
      label: unit === 'month' ? `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}` : shortDate(cursor),
      title:
        unit === 'day'
          ? `${WEEKDAYS[weekdayOf(cursor)]}, ${shortDate(cursor)}`
          : unit === 'week'
            ? `Week of ${shortDate(cursor)}`
            : `${MONTHS_LONG[cursor.getMonth()]} ${cursor.getFullYear()}`,
      values: {},
      other: 0,
      total: 0,
    };
    buckets.push(bucket);
    byId.set(id, bucket);
  }

  const colored = new Set(shown);
  for (const day of days) {
    if (day.day < startKey) continue;
    const bucket = byId.get(dayKey(bucketStart(parseDay(day.day))));
    if (bucket === undefined) continue;
    for (const [key, cell] of Object.entries(day.projects)) {
      const value = metricOf(cell, metric);
      if (value <= 0) continue;
      bucket.total += value;
      if (colored.has(key)) bucket.values[key] = (bucket.values[key] ?? 0) + value;
      else bucket.other += value;
    }
  }
  return { unit, buckets };
}

/** The column with the highest total; null when every column is empty. */
export function busiestBucket(buckets: readonly TimeBucket[]): TimeBucket | null {
  let best: TimeBucket | null = null;
  for (const bucket of buckets) {
    if (bucket.total > 0 && (best === null || bucket.total > best.total)) best = bucket;
  }
  return best;
}

// --- The week grid ---

export interface WeekGrid {
  /** Seven rows, Monday first, each 24 hours: active ms. */
  rows: number[][];
  max: number;
  /** Active ms per weekday. */
  rowTotals: number[];
}

/** When in the week the work happened: time on the clock by weekday and hour of the day. */
export function weekGrid(days: readonly ActivityDay[]): WeekGrid {
  const rows = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const day of days) {
    const row = rows[weekdayOf(parseDay(day.day))]!;
    for (let hour = 0; hour < 24; hour += 1) row[hour]! += day.hours[hour] ?? 0;
  }
  return {
    rows,
    max: Math.max(0, ...rows.flat()),
    rowTotals: rows.map((row) => row.reduce((sum, value) => sum + value, 0)),
  };
}

/** One hour of one weekday (0 = Monday). */
export interface HeatCell {
  day: number;
  hour: number;
  value: number;
}

/** The hour of the week with the most time; null when the grid is empty. */
export function busiestHour(grid: WeekGrid): HeatCell | null {
  if (grid.max <= 0) return null;
  for (let day = 0; day < grid.rows.length; day += 1) {
    const hour = grid.rows[day]!.indexOf(grid.max);
    if (hour !== -1) return { day, hour, value: grid.max };
  }
  return null;
}

/** `Tue 14:00-15:00`. */
export function hourLabel(day: number, hour: number): string {
  return `${WEEKDAYS[day] ?? ''} ${pad(hour)}:00-${pad((hour + 1) % 24)}:00`;
}

/** The step of the week grid's ramp a value falls on: 0 for nothing, 1..`steps` otherwise. */
export function heatStep(value: number, max: number, steps = 5): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(steps, Math.max(1, Math.ceil((value / max) * steps)));
}

// --- Models ---

export interface ModelTotal {
  model: string;
  value: number;
  share: number;
}

/** Output tokens by model, the largest first. */
export function modelTotals(days: readonly ActivityDay[]): ModelTotal[] {
  const totals = new Map<string, number>();
  for (const day of days) {
    for (const [model, tokens] of Object.entries(day.models)) totals.set(model, (totals.get(model) ?? 0) + tokens);
  }
  const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
  return [...totals]
    .map(([model, value]) => ({ model, value, share: total > 0 ? value / total : 0 }))
    .sort((a, b) => b.value - a.value || a.model.localeCompare(b.model));
}

/** `claude-opus-5-5-20261101` as `opus-5-5`: the vendor prefix and a date stamp say nothing here. */
export function modelLabel(model: string): string {
  return model.replace(/^claude-/, '').replace(/-\d{8}$/, '');
}

// --- Figures ---

export interface Kpis {
  /** Time on the clock in which at least one session was at work. */
  clockMs: number;
  /** The same per project and added up: more than `clockMs` when projects were at work side by side. */
  projectMs: number;
  sessions: number;
  prompts: number;
  tokensOut: number;
  /** Projects with any activity. */
  projects: number;
  /** Days with any work, and the days of the calendar the range spans. */
  activeDays: number;
  spanDays: number;
  /** The longest run of days in a row with work. */
  longestStreak: number;
}

export function kpis(days: readonly ActivityDay[], range: StatsRange, now: number): Kpis {
  const result: Kpis = {
    clockMs: 0,
    projectMs: 0,
    sessions: 0,
    prompts: 0,
    tokensOut: 0,
    projects: 0,
    activeDays: 0,
    spanDays: 0,
    longestStreak: 0,
  };
  const projects = new Set<string>();
  let streak = 0;
  let previous: string | null = null;
  for (const day of days) {
    let any = false;
    for (const ms of day.hours) result.clockMs += ms;
    for (const [key, cell] of Object.entries(day.projects)) {
      result.projectMs += cell.activeMs;
      result.sessions += cell.sessions;
      result.prompts += cell.prompts;
      result.tokensOut += cell.tokensOut;
      if (cell.activeMs > 0 || cell.sessions > 0 || cell.prompts > 0) {
        projects.add(key);
        any = true;
      }
    }
    if (!any) continue;
    result.activeDays += 1;
    streak = previous !== null && dayKey(addDays(parseDay(previous), 1)) === day.day ? streak + 1 : 1;
    previous = day.day;
    if (streak > result.longestStreak) result.longestStreak = streak;
  }
  result.projects = projects.size;
  const first = rangeStart(range, now) ?? days[0]?.day ?? null;
  result.spanDays =
    first === null ? 0 : Math.round((parseDay(dayKey(now)).getTime() - parseDay(first).getTime()) / 86_400_000) + 1;
  return result;
}

// --- Words and numbers ---

/** `45m`, `3h 20m`, `128h`: a span of work. */
export function formatSpan(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes <= 0) return ms > 0 ? '<1m' : '0m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 100) return `${Math.round(minutes / 60)}h`;
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function formatMetric(value: number, metric: StatsMetric): string {
  if (metric === 'time') return formatSpan(value);
  if (metric === 'tokens') return formatTokens(Math.round(value));
  return Math.round(value).toLocaleString('en-US');
}

/** `12%`, `<1%`, `0%`. */
export function formatShare(share: number): string {
  const percent = share * 100;
  if (percent > 0 && percent < 1) return '<1%';
  return `${Math.round(percent)}%`;
}

const SPAN_STEPS_MIN = [1, 2, 5, 10, 15, 30, 60, 120, 240, 360, 480, 720, 1440, 2880, 5760, 10080];

/**
 * Round values for a value axis that reaches `max`: at most `count` steps above zero. Time steps
 * in minutes and hours people read (15m, 1h, 4h), counts in 1-2-5.
 */
export function axisTicks(max: number, metric: StatsMetric, count = 4): number[] {
  if (max <= 0) return [0];
  let step: number;
  if (metric === 'time') {
    const minutes = max / 60_000;
    const fit = SPAN_STEPS_MIN.find((candidate) => minutes / candidate <= count);
    step = (fit ?? Math.ceil(minutes / count / 1440) * 1440) * 60_000;
  } else {
    const raw = max / count;
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
    step = ([1, 2, 5, 10].find((factor) => factor * magnitude >= raw) ?? 10) * magnitude;
    if (step < 1) step = 1;
  }
  const ticks: number[] = [];
  for (let value = 0; value < max + step; value += step) ticks.push(value);
  return ticks;
}

/** The label of an axis value: `2h`, `30m`, `1.5k`. */
export function formatTick(value: number, metric: StatsMetric): string {
  if (value === 0) return '0';
  if (metric !== 'time') return value >= 1_000_000 ? `${value / 1_000_000}M` : value >= 1_000 ? `${value / 1_000}k` : String(value);
  const minutes = Math.round(value / 60_000);
  return minutes % 60 === 0 ? `${minutes / 60}h` : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

// --- The Projects view ---

/** When each project was last worked on, by project key. */
export function lastActivityByProject(report: Pick<ActivityReport, 'projects'>): Map<string, number> {
  const map = new Map<string, number>();
  for (const project of report.projects) {
    if (project.lastActivityAt !== null) map.set(project.key, project.lastActivityAt);
  }
  return map;
}
