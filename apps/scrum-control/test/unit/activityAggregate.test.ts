/** The report built from the reduced sessions: who a session's time belongs to, and on which day. */

import { describe, expect, it } from 'vitest';
import { buildReport, type KnownProject } from '../../src/core/activity/aggregate.ts';
import { createSessionActivity, type SessionActivity } from '../../src/core/activity/reduce.ts';

const at = (day: number, hour: number, minute = 0): number => new Date(2026, 10, day, hour, minute).getTime();
const MIN = 60_000;

const PROGRESS = { indexing: false, filesDone: 0, filesTotal: 0, scannedAt: 1 };

function session(cwd: string, intervals: number[], extra: Partial<SessionActivity> = {}): SessionActivity {
  return {
    ...createSessionActivity(`${cwd}\\${intervals[0] ?? 0}.jsonl`, 'windows'),
    cwd,
    intervals,
    firstAt: intervals[0] ?? null,
    lastAt: intervals[intervals.length - 1] ?? null,
    ...extra,
  };
}

const known = (path: string, name: string): KnownProject => ({ key: path.replace(/\\/g, '/').toLowerCase(), path, name });

describe('buildReport', () => {
  it('books a session on the known project its folder lies in, the deepest one first', () => {
    const report = buildReport(
      [
        session('C:\\dev\\repo\\apps\\tool', [at(3, 10), at(3, 11)]),
        session('C:\\dev\\repo\\plugins\\x', [at(3, 12), at(3, 12, 30)]),
        session('C:\\Dev\\Repo', [at(3, 13), at(3, 13, 30)]),
      ],
      [known('C:\\dev\\repo', 'repo'), known('C:\\dev\\repo\\apps\\tool', 'tool')],
      PROGRESS,
    );
    const day = report.days[0]!;
    expect(Object.keys(day.projects).sort()).toEqual(['c:/dev/repo', 'c:/dev/repo/apps/tool']);
    expect(day.projects['c:/dev/repo/apps/tool']?.activeMs).toBe(60 * MIN);
    expect(day.projects['c:/dev/repo']?.activeMs).toBe(60 * MIN);
    expect(report.projects.map((project) => project.name)).toEqual(['repo', 'tool']);
  });

  it('makes a session outside every known project a project of its own folder', () => {
    const report = buildReport([session('D:\\scratch\\Idea\\', [at(3, 10), at(3, 10, 5)])], [known('C:\\dev\\repo', 'repo')], PROGRESS);
    expect(report.projects).toEqual([{ key: 'd:/scratch/idea', name: 'Idea', path: 'D:\\scratch\\Idea', lastActivityAt: at(3, 10, 5) }]);
  });

  it('does not take a sibling folder that only starts with the same letters', () => {
    const report = buildReport([session('C:\\dev\\repo-two', [at(3, 10), at(3, 10, 5)])], [known('C:\\dev\\repo', 'repo')], PROGRESS);
    expect(report.projects[0]?.key).toBe('c:/dev/repo-two');
  });

  it('counts time once per project when two of its sessions work at the same moment', () => {
    const report = buildReport(
      [
        session('C:\\dev\\a', [at(3, 10), at(3, 11)]),
        session('C:\\dev\\a', [at(3, 10, 30), at(3, 11, 30)]),
        session('C:\\dev\\b', [at(3, 10), at(3, 11)]),
      ],
      [],
      PROGRESS,
    );
    const day = report.days[0]!;
    expect(day.projects['c:/dev/a']?.activeMs).toBe(90 * MIN);
    expect(day.projects['c:/dev/b']?.activeMs).toBe(60 * MIN);
    expect(day.projects['c:/dev/a']?.sessions).toBe(2);
  });

  it('counts the hours of a day on the clock: a moment once, however many projects worked in it', () => {
    const report = buildReport(
      [
        session('C:\\dev\\a', [at(3, 10), at(3, 11)]),
        session('C:\\dev\\b', [at(3, 10, 30), at(3, 11, 30)]),
        session('C:\\dev\\c', [at(3, 10, 15), at(3, 10, 45)]),
      ],
      [],
      PROGRESS,
    );
    const day = report.days[0]!;
    expect(day.hours[10]).toBe(60 * MIN);
    expect(day.hours[11]).toBe(30 * MIN);
    expect(day.hours.reduce((sum, ms) => sum + ms, 0)).toBe(90 * MIN);
    // The projects' own times add up to more than the clock.
    expect(Object.values(day.projects).reduce((sum, cell) => sum + cell.activeMs, 0)).toBe(150 * MIN);
  });

  it('splits an interval at midnight and by hour of the day', () => {
    const report = buildReport([session('C:\\dev\\a', [at(3, 22, 30), at(4, 1, 15)])], [], PROGRESS);
    expect(report.days.map((day) => day.day)).toEqual(['2026-11-03', '2026-11-04']);
    const [first, second] = report.days;
    expect(first!.projects['c:/dev/a']?.activeMs).toBe(90 * MIN);
    expect(second!.projects['c:/dev/a']?.activeMs).toBe(75 * MIN);
    expect(first!.hours[22]).toBe(30 * MIN);
    expect(first!.hours[23]).toBe(60 * MIN);
    expect(second!.hours[0]).toBe(60 * MIN);
    expect(second!.hours[1]).toBe(15 * MIN);
    expect(first!.hours.reduce((sum, ms) => sum + ms, 0) + second!.hours.reduce((sum, ms) => sum + ms, 0)).toBe(165 * MIN);
    // The session counts on the day it started.
    expect(first!.projects['c:/dev/a']?.sessions).toBe(1);
    expect(second!.projects['c:/dev/a']?.sessions).toBe(0);
  });

  it('sums prompts and tokens per day, and the tokens per model', () => {
    const report = buildReport(
      [
        session('C:\\dev\\a', [at(3, 10), at(3, 11)], {
          days: { '2026-11-03': { prompts: 4, out: { opus: 100, haiku: 10 } }, '2026-11-04': { prompts: 1, out: { opus: 5 } } },
        }),
        session('C:\\dev\\b', [at(3, 10), at(3, 11)], { days: { '2026-11-03': { prompts: 2, out: { opus: 50 } } } }),
      ],
      [],
      PROGRESS,
    );
    const [first, second] = report.days;
    expect(first!.projects['c:/dev/a']).toMatchObject({ prompts: 4, tokensOut: 110 });
    expect(first!.projects['c:/dev/b']).toMatchObject({ prompts: 2, tokensOut: 50 });
    expect(first!.models).toEqual({ opus: 150, haiku: 10 });
    expect(second!.projects['c:/dev/a']).toMatchObject({ prompts: 1, tokensOut: 5, activeMs: 0 });
  });

  it('lists the projects by their last activity and passes the progress through', () => {
    const report = buildReport(
      [
        session('C:\\dev\\old', [at(1, 10), at(1, 11)]),
        session('C:\\dev\\new', [at(5, 10), at(5, 11)]),
        session('C:\\dev\\new', [at(2, 10), at(2, 11)]),
      ],
      [],
      { indexing: true, filesDone: 2, filesTotal: 9, scannedAt: null },
    );
    expect(report.projects.map((project) => [project.name, project.lastActivityAt])).toEqual([
      ['new', at(5, 11)],
      ['old', at(1, 11)],
    ]);
    expect(report).toMatchObject({ indexing: true, filesDone: 2, filesTotal: 9, scannedAt: null, sessions: 3 });
  });

  it('leaves out a log that never named a folder or a time', () => {
    const report = buildReport([createSessionActivity('x', 'windows'), session('C:\\dev\\a', [])], [], PROGRESS);
    expect(report).toMatchObject({ sessions: 0, projects: [], days: [] });
  });
});
