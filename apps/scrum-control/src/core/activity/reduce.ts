/**
 * One session log reduced to what the statistics need: when the session was at work, how many
 * prompts it got and how many tokens it wrote, per day. Pure - the lines come in as text, so all
 * of it is tested without a file.
 *
 * The reduction is incremental: a transcript only ever grows, so the state remembers how far it
 * was read (`offset`) and the next read continues there. Nothing of a record's text is kept.
 *
 * **At work** is a set of intervals. A record within `IDLE_GAP_MS` of the one before extends the
 * current interval, and a tool call may take `TOOL_GAP_MS` to answer; a longer silence ends it.
 * Claude Code also writes how long each turn took (`turn_duration`), which covers the stretches
 * a session log is silent in while a subagent or a long command runs.
 */

import {
  isPromptRecord,
  modelOf,
  recordTime,
  stopReason,
  toolUseBlocks,
  type TranscriptRecord,
} from '../adapters/claude/records.ts';
import { toWindowsPath } from '../hosts/paths.ts';
import type { HostId } from '../model/types.ts';

/** A silence longer than this ends an interval of work. */
export const IDLE_GAP_MS = 5 * 60_000;
/** ...unless a tool call is waiting for its result: a build or a subagent takes longer. */
export const TOOL_GAP_MS = 30 * 60_000;
/** A turn longer than this is not believed. */
const MAX_TURN_MS = 12 * 60 * 60_000;

/** The counts of one session on one local day. */
export interface DayCounts {
  prompts: number;
  /** Output tokens by model. */
  out: Record<string, number>;
}

/** The assistant message counted last: its records repeat the usage, so a repeat only tops it up. */
export interface PendingMessage {
  id: string;
  day: string;
  model: string;
  out: number;
}

/** One transcript, as far as it was read. Plain data: it is the cache entry too. */
export interface SessionActivity {
  /** The transcript, as Node reads it. */
  path: string;
  host: HostId;
  /** Size and mtime at the last read: a transcript with the same two is not read again. */
  size: number;
  mtimeMs: number;
  /** Bytes consumed: the end of the last complete line. */
  offset: number;
  /** The folder the session started in, in its Windows spelling; null until a record names one. */
  cwd: string | null;
  firstAt: number | null;
  lastAt: number | null;
  /** `[start, end, start, end, ...]`: ascending, never overlapping. */
  intervals: number[];
  /** By local day, `YYYY-MM-DD`. */
  days: Record<string, DayCounts>;
  pending: PendingMessage | null;
  /** The last record was a tool call that still waits for its result. */
  toolOpen: boolean;
}

export function createSessionActivity(path: string, host: HostId): SessionActivity {
  return {
    path,
    host,
    size: 0,
    mtimeMs: 0,
    offset: 0,
    cwd: null,
    firstAt: null,
    lastAt: null,
    intervals: [],
    days: {},
    pending: null,
    toolOpen: false,
  };
}

/** A copy that shares nothing with the original: a read that fails halfway leaves the original as it was. */
export function cloneSessionActivity(state: SessionActivity): SessionActivity {
  const days: Record<string, DayCounts> = {};
  for (const [day, counts] of Object.entries(state.days)) days[day] = { prompts: counts.prompts, out: { ...counts.out } };
  return { ...state, intervals: [...state.intervals], days, pending: state.pending === null ? null : { ...state.pending } };
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** The local date of a moment, `YYYY-MM-DD`. */
export function localDay(at: number | Date): string {
  const date = typeof at === 'number' ? new Date(at) : at;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Adds `[start, end]` to a sorted list of disjoint intervals, merging what it touches. */
export function addInterval(list: number[], start: number, end: number): void {
  if (!(end >= start)) return;
  // New intervals land at or near the end, so the scan starts there.
  let first = list.length;
  while (first >= 2 && list[first - 1]! >= start) first -= 2;
  let from = start;
  let to = end;
  let after = first;
  while (after < list.length && list[after]! <= to) {
    from = Math.min(from, list[after]!);
    to = Math.max(to, list[after + 1]!);
    after += 2;
  }
  list.splice(first, after - first, from, to);
}

/** A record at `at`: extends the current interval when it follows closely, else starts one. */
function touch(state: SessionActivity, at: number): void {
  const list = state.intervals;
  const count = list.length;
  if (count >= 2) {
    const end = list[count - 1]!;
    if (at >= list[count - 2]! && at <= end) return;
    if (at > end && at - end <= (state.toolOpen ? TOOL_GAP_MS : IDLE_GAP_MS)) {
      list[count - 1] = at;
      return;
    }
  }
  addInterval(list, at, at);
}

function stamp(state: SessionActivity, at: number): void {
  if (state.firstAt === null || at < state.firstAt) state.firstAt = at;
  if (state.lastAt === null || at > state.lastAt) state.lastAt = at;
}

function dayOf(state: SessionActivity, day: string): DayCounts {
  let counts = state.days[day];
  if (counts === undefined) {
    counts = { prompts: 0, out: {} };
    state.days[day] = counts;
  }
  return counts;
}

function addTokens(state: SessionActivity, day: string, model: string, tokens: number): void {
  const out = dayOf(state, day).out;
  out[model] = (out[model] ?? 0) + tokens;
}

/**
 * One answer of the model is written as several records (one per content block), each repeating
 * the message's usage. It is counted once: a repeat of the message counted last only adds what
 * its number grew by.
 */
function countTokens(state: SessionActivity, id: string | null, day: string, model: string, tokens: number): void {
  const pending = state.pending;
  if (id !== null && pending !== null && pending.id === id) {
    if (tokens > pending.out) {
      addTokens(state, pending.day, pending.model, tokens - pending.out);
      pending.out = tokens;
    }
    return;
  }
  addTokens(state, day, model, tokens);
  state.pending = id === null ? null : { id, day, model, out: tokens };
}

/** Applies one record. Only `user`, `assistant` and `turn_duration` records with a time count. */
export function applyRecord(state: SessionActivity, record: TranscriptRecord): void {
  const type = record.type;
  if (type !== 'user' && type !== 'assistant' && type !== 'system') return;
  const at = recordTime(record);
  if (at === null) return;

  if (type === 'system') {
    if (record.subtype !== 'turn_duration') return;
    const duration = record.durationMs;
    if (typeof duration === 'number' && duration > 0 && duration <= MAX_TURN_MS) {
      addInterval(state.intervals, at - duration, at);
      stamp(state, at);
    }
    state.toolOpen = false;
    return;
  }

  if (state.cwd === null && typeof record.cwd === 'string' && record.cwd !== '') {
    state.cwd = toWindowsPath(record.cwd, state.host);
  }
  touch(state, at);
  stamp(state, at);

  if (type === 'assistant') {
    const model = modelOf(record);
    const tokens = record.message?.usage?.output_tokens;
    if (model !== null && typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0) {
      const id = (record.message as { id?: unknown } | undefined)?.id;
      countTokens(state, typeof id === 'string' && id !== '' ? id : null, localDay(at), model, tokens);
    }
    state.toolOpen = stopReason(record) === 'tool_use' || toolUseBlocks(record).length > 0;
    return;
  }

  // A subagent's task is a `user` record too, but nobody typed it.
  if (record.isSidechain !== true && isPromptRecord(record)) dayOf(state, localDay(at)).prompts += 1;
  state.toolOpen = false;
}

const MARKERS = ['"type":"user"', '"type":"assistant"', '"subtype":"turn_duration"'] as const;

/**
 * Whether a line can hold a record that counts, told without parsing it: most lines of a
 * transcript are bookkeeping, and some are megabytes long. Works on the raw bytes as well.
 */
export function isRelevantLine(line: string | Buffer): boolean {
  if (!line.includes('"timestamp":"')) return false;
  return MARKERS.some((marker) => line.includes(marker));
}

/** Applies one line of a transcript; a line that is not JSON (a torn write) is skipped. */
export function applyLine(state: SessionActivity, line: string): void {
  if (!isRelevantLine(line)) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return;
  }
  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) applyRecord(state, parsed as TranscriptRecord);
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A cache entry read back from disk; null when it is not one (an older or damaged file). */
export function reviveSession(raw: unknown): SessionActivity | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.path !== 'string' || typeof r.host !== 'string') return null;
  if (!isNumber(r.size) || !isNumber(r.mtimeMs) || !isNumber(r.offset)) return null;
  if (!Array.isArray(r.intervals) || r.intervals.length % 2 !== 0 || !r.intervals.every(isNumber)) return null;
  if (r.days === null || typeof r.days !== 'object') return null;

  const days: Record<string, DayCounts> = {};
  for (const [day, value] of Object.entries(r.days as Record<string, unknown>)) {
    if (value === null || typeof value !== 'object') return null;
    const counts = value as { prompts?: unknown; out?: unknown };
    if (!isNumber(counts.prompts) || counts.out === null || typeof counts.out !== 'object') return null;
    const out: Record<string, number> = {};
    for (const [model, tokens] of Object.entries(counts.out as Record<string, unknown>)) {
      if (isNumber(tokens)) out[model] = tokens;
    }
    days[day] = { prompts: counts.prompts, out };
  }

  const p = r.pending as Record<string, unknown> | null | undefined;
  const pending =
    p !== null && typeof p === 'object' && typeof p.id === 'string' && typeof p.day === 'string' && typeof p.model === 'string' && isNumber(p.out)
      ? { id: p.id, day: p.day, model: p.model, out: p.out }
      : null;

  return {
    path: r.path,
    host: r.host as HostId,
    size: r.size,
    mtimeMs: r.mtimeMs,
    offset: r.offset,
    cwd: typeof r.cwd === 'string' ? r.cwd : null,
    firstAt: isNumber(r.firstAt) ? r.firstAt : null,
    lastAt: isNumber(r.lastAt) ? r.lastAt : null,
    intervals: [...(r.intervals as number[])],
    days,
    pending,
    toolOpen: r.toolOpen === true,
  };
}
