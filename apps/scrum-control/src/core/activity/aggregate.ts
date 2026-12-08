/**
 * The sessions' activity turned into the report the UI shows: per day and project how long was
 * worked, how many sessions started, how many prompts were sent and how many tokens were written.
 * Pure: the sessions, the known projects and the progress come in as arguments.
 *
 * A session counts for the known project its folder lies in (the longest match), so a session
 * started in `repo/apps/tool` is work on `repo`; a session in no known project is a project of its
 * own. Time is counted once per project: two sessions of one project at work at the same moment
 * are one stretch of work, two projects at the same moment are two. The hours of a day are time
 * on the clock instead: a moment counts once, however many projects were at work in it.
 */

import { normalizePathKey } from '../adapters/claude/paths.ts';
import { localDay, type SessionActivity } from './reduce.ts';
import type { ActivityCell, ActivityDay, ActivityProject, ActivityReport } from './types.ts';

/** A project the app knows: one of a repository folder, or an active one. */
export interface KnownProject {
  key: string;
  path: string;
  name: string;
}

export interface ReportProgress {
  indexing: boolean;
  filesDone: number;
  filesTotal: number;
  scannedAt: number | null;
}

interface Owner {
  key: string;
  name: string;
  path: string;
}

const folderName = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;

/** Which project a session folder belongs to: the known project that contains it, else itself. */
function ownerLookup(known: readonly KnownProject[]): (cwd: string) => Owner {
  const longestFirst = [...known].sort((a, b) => b.key.length - a.key.length);
  const cache = new Map<string, Owner>();
  return (cwd) => {
    const key = normalizePathKey(cwd);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const inside = longestFirst.find((project) => key === project.key || key.startsWith(`${project.key}/`));
    const owner: Owner =
      inside !== undefined
        ? { key: inside.key, name: inside.name, path: inside.path }
        : { key, name: folderName(cwd), path: cwd.replace(/[\\/]+$/, '') };
    cache.set(key, owner);
    return owner;
  };
}

/** Sorted, merged copy of `[start, end, ...]` pairs that may overlap. */
function mergePairs(pairs: readonly number[]): number[] {
  const spans: [number, number][] = [];
  for (let i = 0; i + 1 < pairs.length; i += 2) spans.push([pairs[i]!, pairs[i + 1]!]);
  spans.sort((a, b) => a[0] - b[0]);
  const merged: number[] = [];
  for (const [start, end] of spans) {
    const last = merged.length - 1;
    if (last >= 1 && start <= merged[last]!) merged[last] = Math.max(merged[last]!, end);
    else merged.push(start, end);
  }
  return merged;
}

/** Walks an interval hour by local hour: the day, the hour of the day and the ms inside it. */
function eachHour(start: number, end: number, visit: (day: string, hour: number, ms: number) => void): void {
  let cursor = start;
  while (cursor < end) {
    const date = new Date(cursor);
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours() + 1).getTime();
    const stop = Math.min(end, next > cursor ? next : cursor + 3_600_000);
    visit(localDay(date), date.getHours(), stop - cursor);
    cursor = stop;
  }
}

export function buildReport(
  sessions: Iterable<SessionActivity>,
  known: readonly KnownProject[],
  progress: ReportProgress,
): ActivityReport {
  const ownerOf = ownerLookup(known);
  const days = new Map<string, ActivityDay>();
  const projects = new Map<string, ActivityProject>();
  const spans = new Map<string, number[]>();
  const everything: number[] = [];
  let counted = 0;

  const dayOf = (day: string): ActivityDay => {
    let entry = days.get(day);
    if (entry === undefined) {
      entry = { day, projects: {}, hours: new Array<number>(24).fill(0), models: {} };
      days.set(day, entry);
    }
    return entry;
  };
  const cellOf = (day: string, key: string): ActivityCell => {
    const entry = dayOf(day);
    let cell = entry.projects[key];
    if (cell === undefined) {
      cell = { activeMs: 0, sessions: 0, prompts: 0, tokensOut: 0 };
      entry.projects[key] = cell;
    }
    return cell;
  };

  for (const session of sessions) {
    if (session.cwd === null || session.firstAt === null) continue;
    counted += 1;
    const owner = ownerOf(session.cwd);

    const project = projects.get(owner.key);
    if (project === undefined) projects.set(owner.key, { ...owner, lastActivityAt: session.lastAt });
    else if (session.lastAt !== null && (project.lastActivityAt === null || session.lastAt > project.lastActivityAt)) {
      project.lastActivityAt = session.lastAt;
    }

    let pairs = spans.get(owner.key);
    if (pairs === undefined) {
      pairs = [];
      spans.set(owner.key, pairs);
    }
    for (const value of session.intervals) {
      pairs.push(value);
      everything.push(value);
    }

    cellOf(localDay(session.firstAt), owner.key).sessions += 1;
    for (const [day, counts] of Object.entries(session.days)) {
      const cell = cellOf(day, owner.key);
      cell.prompts += counts.prompts;
      const models = dayOf(day).models;
      for (const [model, tokens] of Object.entries(counts.out)) {
        cell.tokensOut += tokens;
        models[model] = (models[model] ?? 0) + tokens;
      }
    }
  }

  for (const [key, pairs] of spans) {
    const merged = mergePairs(pairs);
    for (let i = 0; i + 1 < merged.length; i += 2) {
      eachHour(merged[i]!, merged[i + 1]!, (day, _hour, ms) => {
        cellOf(day, key).activeMs += ms;
      });
    }
  }

  const clock = mergePairs(everything);
  for (let i = 0; i + 1 < clock.length; i += 2) {
    eachHour(clock[i]!, clock[i + 1]!, (day, hour, ms) => {
      dayOf(day).hours[hour]! += ms;
    });
  }

  return {
    ...progress,
    sessions: counted,
    projects: [...projects.values()].sort(
      (a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0) || a.name.localeCompare(b.name),
    ),
    days: [...days.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
  };
}
