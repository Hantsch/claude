/** The Statistics view as data: ranges, shares, colours that follow the project, columns, the week grid, the figures. */

import { describe, expect, it } from 'vitest';
import type { ActivityCell, ActivityDay } from '../../src/core/activity/types.ts';
import {
  MAX_SEGMENTS,
  assignSlots,
  axisTicks,
  bucketUnit,
  busiestBucket,
  busiestHour,
  dayKey,
  daysInRange,
  formatDay,
  formatMetric,
  formatShare,
  formatSpan,
  formatTick,
  heatStep,
  hourLabel,
  kpis,
  lastActivityByProject,
  modelLabel,
  modelTotals,
  projectTotals,
  rangeStart,
  shares,
  timeBuckets,
  weekGrid,
} from '../../src/renderer/lib/activityModel.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Thursday 3 Dec 2026, mid-afternoon. */
const NOW = new Date(2026, 11, 3, 15, 30).getTime();

const cell = (activeMs: number, extra: Partial<ActivityCell> = {}): ActivityCell => ({ activeMs, sessions: 1, prompts: 1, tokensOut: 0, ...extra });

function day(key: string, projects: Record<string, ActivityCell>, extra: Partial<ActivityDay> = {}): ActivityDay {
  return { day: key, projects, hours: new Array<number>(24).fill(0), models: {}, ...extra };
}

describe('ranges', () => {
  it('a range ends today and starts that many days back, today included', () => {
    expect(rangeStart('7', NOW)).toBe('2026-11-27');
    expect(rangeStart('30', NOW)).toBe('2026-11-04');
    expect(rangeStart('all', NOW)).toBeNull();
    expect(dayKey(NOW)).toBe('2026-12-03');
  });

  it('keeps the days inside the range', () => {
    const days = [day('2026-10-01', {}), day('2026-11-26', {}), day('2026-11-27', {}), day('2026-12-03', {}), day('2026-12-04', {})];
    expect(daysInRange(days, '7', NOW).map((d) => d.day)).toEqual(['2026-11-27', '2026-12-03']);
    expect(daysInRange(days, 'all', NOW).map((d) => d.day)).toEqual(['2026-10-01', '2026-11-26', '2026-11-27', '2026-12-03']);
  });
});

describe('shares', () => {
  const days = [
    day('2026-12-01', { a: cell(3 * HOUR, { prompts: 2 }), b: cell(HOUR, { prompts: 30 }) }),
    day('2026-12-02', { a: cell(HOUR), c: cell(30 * MIN) }),
  ];
  const names = new Map([['a', 'Alpha'], ['b', 'Beta']]);

  it('ranks the projects by the chosen measure and gives each its share', () => {
    expect(projectTotals(days, 'time')).toEqual([
      { key: 'a', value: 4 * HOUR },
      { key: 'b', value: HOUR },
      { key: 'c', value: 30 * MIN },
    ]);
    expect(projectTotals(days, 'prompts').map((entry) => entry.key)).toEqual(['b', 'a', 'c']);

    const result = shares(days, 'time', names, ['a', 'b', 'c']);
    expect(result.total).toBe(5.5 * HOUR);
    expect(result.rows.map((row) => [row.name, row.slot])).toEqual([['Alpha', 1], ['Beta', 2], ['c', 3]]);
    expect(result.rows[0]?.share).toBeCloseTo(4 / 5.5);
    expect(result.segments.map((segment) => segment.id)).toEqual(['a', 'b', 'c']);
    expect(result.shown).toEqual(['a', 'b', 'c']);
  });

  it('folds everything beyond the largest five into "Other"', () => {
    const many = [day('2026-12-01', Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, cell((9 - i) * HOUR)])))];
    const result = shares(many, 'time', new Map(), many[0] ? Object.keys(many[0].projects) : []);
    expect(result.segments).toHaveLength(MAX_SEGMENTS);
    expect(result.segments.at(-1)).toMatchObject({ id: 'other', key: null, name: 'Other (4 projects)', slot: null, value: (4 + 3 + 2 + 1) * HOUR });
    expect(result.rows).toHaveLength(9);
    expect(result.rows.filter((row) => row.slot === null).map((row) => row.key)).toEqual(['p5', 'p6', 'p7', 'p8']);
    expect(result.segments.reduce((sum, segment) => sum + segment.share, 0)).toBeCloseTo(1);
  });

  it('is empty without activity', () => {
    expect(shares([], 'time', names, [])).toEqual({ total: 0, rows: [], segments: [], shown: [] });
  });
});

describe('assignSlots', () => {
  const overall = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];

  it('gives a project the slot of its all-time rank, whatever else is shown', () => {
    expect([...assignSlots(overall, ['a', 'b', 'c'])]).toEqual([['a', 1], ['b', 2], ['c', 3]]);
    // The range changed and only two of them are left: they keep their colours.
    expect([...assignSlots(overall, ['c', 'a'])]).toEqual([['c', 3], ['a', 1]]);
  });

  it('gives a project beyond the first seven a slot nothing on screen uses, the eighth first', () => {
    const slots = assignSlots(overall, ['a', 'h', 'i', 'b']);
    expect(slots.get('a')).toBe(1);
    expect(slots.get('b')).toBe(2);
    expect(slots.get('h')).toBe(8);
    expect(slots.get('i')).toBe(7);
    expect(new Set(slots.values()).size).toBe(4);
  });

  it('never hands out a slot twice', () => {
    const slots = assignSlots(overall, ['i', 'h', 'g', 'f', 'e', 'd']);
    expect(new Set(slots.values()).size).toBe(6);
    for (const slot of slots.values()) expect(slot).toBeGreaterThanOrEqual(1);
    for (const slot of slots.values()) expect(slot).toBeLessThanOrEqual(8);
  });
});

describe('timeBuckets', () => {
  it('draws one column per day of the range, the empty ones too', () => {
    const days = [day('2026-11-29', { a: cell(HOUR), z: cell(20 * MIN) }), day('2026-12-03', { a: cell(2 * HOUR) })];
    const { unit, buckets } = timeBuckets(days, '7', NOW, 'time', ['a']);
    expect(unit).toBe('day');
    expect(buckets.map((bucket) => bucket.id)).toEqual([
      '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03',
    ]);
    expect(buckets[2]).toMatchObject({ label: 'Nov 29', title: 'Sun, Nov 29', values: { a: HOUR }, other: 20 * MIN, total: 80 * MIN });
    expect(buckets[0]).toMatchObject({ values: {}, other: 0, total: 0 });
    expect(buckets[6]?.total).toBe(2 * HOUR);
  });

  it('switches to weeks and months as the span grows', () => {
    expect(bucketUnit(92)).toBe('day');
    expect(bucketUnit(93)).toBe('week');
    expect(bucketUnit(735)).toBe('week');
    expect(bucketUnit(736)).toBe('month');

    const days = [day('2026-06-10', { a: cell(HOUR) }), day('2026-06-12', { a: cell(HOUR) }), day('2026-12-03', { a: cell(HOUR) })];
    const { unit, buckets } = timeBuckets(days, 'all', NOW, 'time', ['a']);
    expect(unit).toBe('week');
    // 10 June 2026 is a Wednesday: its week starts on Monday the 8th.
    expect(buckets[0]).toMatchObject({ id: '2026-06-08', title: 'Week of Jun 8', total: 2 * HOUR });
    expect(buckets.at(-1)).toMatchObject({ id: '2026-11-30', total: HOUR });
    expect(buckets.reduce((sum, bucket) => sum + bucket.total, 0)).toBe(3 * HOUR);
  });

  it('covers only today when there is nothing at all', () => {
    expect(timeBuckets([], 'all', NOW, 'time', []).buckets.map((bucket) => bucket.id)).toEqual(['2026-12-03']);
  });

  it('finds the column with the most in it', () => {
    const days = [day('2026-11-29', { a: cell(HOUR), z: cell(3 * HOUR) }), day('2026-12-03', { a: cell(2 * HOUR) })];
    expect(busiestBucket(timeBuckets(days, '7', NOW, 'time', ['a']).buckets)).toMatchObject({ id: '2026-11-29', total: 4 * HOUR });
    expect(busiestBucket(timeBuckets([], '7', NOW, 'time', []).buckets)).toBeNull();
  });
});

describe('the week grid', () => {
  it('sums the hours by weekday, Monday first', () => {
    const hours = (entries: Record<number, number>): number[] => {
      const list = new Array<number>(24).fill(0);
      for (const [hour, ms] of Object.entries(entries)) list[Number(hour)] = ms;
      return list;
    };
    // 30 Nov 2026 is a Monday, 3 Dec a Thursday, 6 Dec a Sunday.
    const grid = weekGrid([
      day('2026-11-30', {}, { hours: hours({ 9: HOUR, 14: 30 * MIN }) }),
      day('2026-12-03', {}, { hours: hours({ 14: 2 * HOUR }) }),
      day('2026-12-06', {}, { hours: hours({ 23: 10 * MIN }) }),
      day('2026-12-07', {}, { hours: hours({ 9: HOUR }) }),
    ]);
    expect(grid.rows[0]?.[9]).toBe(2 * HOUR);
    expect(grid.rows[3]?.[14]).toBe(2 * HOUR);
    expect(grid.rows[6]?.[23]).toBe(10 * MIN);
    expect(grid.max).toBe(2 * HOUR);
    expect(grid.rowTotals).toEqual([2.5 * HOUR, 0, 0, 2 * HOUR, 0, 0, 10 * MIN]);
    expect(busiestHour(grid)).toEqual({ day: 0, hour: 9, value: 2 * HOUR });
    expect(hourLabel(3, 14)).toBe('Thu 14:00-15:00');
    expect(hourLabel(6, 23)).toBe('Sun 23:00-00:00');
  });

  it('has no busiest hour when nothing was worked', () => {
    expect(busiestHour(weekGrid([]))).toBeNull();
  });

  it('puts a value on one of five steps, and nothing on none', () => {
    expect(heatStep(0, 100)).toBe(0);
    expect(heatStep(1, 100)).toBe(1);
    expect(heatStep(20, 100)).toBe(1);
    expect(heatStep(21, 100)).toBe(2);
    expect(heatStep(100, 100)).toBe(5);
    expect(heatStep(5, 0)).toBe(0);
  });
});

describe('models', () => {
  it('sums the output tokens per model, the largest first', () => {
    const totals = modelTotals([
      day('2026-12-01', {}, { models: { 'claude-opus-5-5': 300, 'claude-haiku-5-5-20261001': 100 } }),
      day('2026-12-02', {}, { models: { 'claude-haiku-5-5-20261001': 400 } }),
    ]);
    expect(totals.map((entry) => [entry.model, entry.value])).toEqual([['claude-haiku-5-5-20261001', 500], ['claude-opus-5-5', 300]]);
    expect(totals[0]?.share).toBeCloseTo(500 / 800);
    expect(modelLabel('claude-haiku-5-5-20261001')).toBe('haiku-5-5');
    expect(modelLabel('claude-opus-5-5')).toBe('opus-5-5');
  });
});

describe('kpis', () => {
  it('adds up the range, on the clock and per project, and finds the longest run of days', () => {
    const clock = (ms: number): number[] => [ms, ...new Array<number>(23).fill(0)];
    const days = [
      day('2026-11-27', { a: cell(HOUR, { sessions: 2, prompts: 5, tokensOut: 100 }) }, { hours: clock(HOUR) }),
      // Two projects side by side: five hours of project time in three and a half on the clock.
      day('2026-11-28', { a: cell(2 * HOUR), b: cell(3 * HOUR, { tokensOut: 50 }) }, { hours: clock(3.5 * HOUR) }),
      day('2026-11-29', { b: cell(30 * MIN) }),
      day('2026-12-02', { a: cell(HOUR) }),
      // A day that only carries a continuation's tokens is not a day of work.
      day('2026-12-03', { a: { activeMs: 0, sessions: 0, prompts: 0, tokensOut: 7 } }),
    ];
    expect(kpis(days, '7', NOW)).toEqual({
      clockMs: 4.5 * HOUR,
      projectMs: 7.5 * HOUR,
      sessions: 6,
      prompts: 9,
      tokensOut: 157,
      projects: 2,
      activeDays: 4,
      spanDays: 7,
      longestStreak: 3,
    });
  });

  it('spans from the first day with activity for "all time", and is zero without any', () => {
    expect(kpis([day('2026-11-24', { a: cell(HOUR) })], 'all', NOW).spanDays).toBe(10);
    expect(kpis([], 'all', NOW)).toMatchObject({ clockMs: 0, projectMs: 0, activeDays: 0, spanDays: 0, longestStreak: 0 });
  });
});

describe('words and numbers', () => {
  it('writes a span of work in minutes and hours', () => {
    expect(formatSpan(0)).toBe('0m');
    expect(formatSpan(20_000)).toBe('<1m');
    expect(formatSpan(45 * MIN)).toBe('45m');
    expect(formatSpan(3 * HOUR)).toBe('3h');
    expect(formatSpan(3 * HOUR + 20 * MIN)).toBe('3h 20m');
    expect(formatSpan(127.6 * HOUR)).toBe('128h');
  });

  it('writes a value in its measure and a share in percent', () => {
    expect(formatMetric(90 * MIN, 'time')).toBe('1h 30m');
    expect(formatMetric(1234, 'sessions')).toBe('1,234');
    expect(formatMetric(1_500_000, 'tokens')).toBe('1.50M');
    expect(formatShare(0.004)).toBe('<1%');
    expect(formatShare(0.126)).toBe('13%');
    expect(formatShare(0)).toBe('0%');
  });

  it('names a day, with its year when it is not this one', () => {
    expect(formatDay('2026-12-03', NOW)).toBe('Dec 3');
    expect(formatDay('2025-03-09', NOW)).toBe('Mar 9, 2025');
  });

  it('picks round steps for the value axis that reach the maximum', () => {
    expect(axisTicks(0, 'time')).toEqual([0]);
    expect(axisTicks(50 * MIN, 'time')).toEqual([0, 15 * MIN, 30 * MIN, 45 * MIN, 60 * MIN]);
    expect(axisTicks(7.5 * HOUR, 'time')).toEqual([0, 2 * HOUR, 4 * HOUR, 6 * HOUR, 8 * HOUR]);
    expect(axisTicks(7, 'sessions')).toEqual([0, 2, 4, 6, 8]);
    expect(axisTicks(3, 'prompts')).toEqual([0, 1, 2, 3]);
    expect(axisTicks(180_000, 'tokens')).toEqual([0, 50_000, 100_000, 150_000, 200_000]);
    for (const [max, metric] of [[13 * HOUR, 'time'], [999, 'prompts'], [1, 'sessions'], [40 * 24 * HOUR, 'time']] as const) {
      const ticks = axisTicks(max, metric);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
    expect(formatTick(0, 'time')).toBe('0');
    expect(formatTick(30 * MIN, 'time')).toBe('30m');
    expect(formatTick(2 * HOUR, 'time')).toBe('2h');
    expect(formatTick(90 * MIN, 'time')).toBe('1h 30m');
    expect(formatTick(50_000, 'tokens')).toBe('50k');
    expect(formatTick(2_000_000, 'tokens')).toBe('2M');
    expect(formatTick(8, 'sessions')).toBe('8');
  });
});

describe('lastActivityByProject', () => {
  it('maps each project to when it was last worked on', () => {
    const map = lastActivityByProject({
      projects: [
        { key: 'a', name: 'a', path: 'a', lastActivityAt: 5 },
        { key: 'b', name: 'b', path: 'b', lastActivityAt: null },
      ],
    });
    expect([...map]).toEqual([['a', 5]]);
  });
});
