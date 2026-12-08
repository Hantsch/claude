/**
 * The reduction of a session log to what the statistics keep: when the session was at work, how
 * many prompts it got and how many tokens it wrote. Pure, so the lines are written here.
 */

import { describe, expect, it } from 'vitest';
import {
  IDLE_GAP_MS,
  TOOL_GAP_MS,
  addInterval,
  applyLine,
  createSessionActivity,
  isRelevantLine,
  localDay,
  reviveSession,
  type SessionActivity,
} from '../../src/core/activity/reduce.ts';

/** A local moment on 3 Nov 2026, so the day keys do not depend on the machine's time zone. */
const at = (hour: number, minute = 0, second = 0, day = 3): number => new Date(2026, 10, day, hour, minute, second).getTime();
const iso = (ms: number): string => new Date(ms).toISOString();

const prompt = (ms: number, extra: object = {}): string =>
  JSON.stringify({ type: 'user', timestamp: iso(ms), cwd: 'C:\\dev\\alpha', message: { role: 'user', content: 'do it' }, ...extra });

const answer = (ms: number, id: string, tokens: number, extra: { tool?: boolean; model?: string } = {}): string =>
  JSON.stringify({
    type: 'assistant',
    timestamp: iso(ms),
    cwd: 'C:\\dev\\alpha',
    message: {
      id,
      role: 'assistant',
      model: extra.model ?? 'claude-opus-5-5',
      stop_reason: extra.tool === true ? 'tool_use' : 'end_turn',
      content: extra.tool === true ? [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }] : [{ type: 'text', text: 'done' }],
      usage: { output_tokens: tokens },
    },
  });

const toolResult = (ms: number): string =>
  JSON.stringify({
    type: 'user',
    timestamp: iso(ms),
    cwd: 'C:\\dev\\alpha',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
  });

const turnDuration = (ms: number, durationMs: number): string =>
  JSON.stringify({ type: 'system', subtype: 'turn_duration', timestamp: iso(ms), durationMs });

function reduce(lines: string[], state = createSessionActivity('C:\\logs\\s1.jsonl', 'windows')): SessionActivity {
  for (const line of lines) applyLine(state, line);
  return state;
}

describe('addInterval', () => {
  it('keeps the list sorted and merges what touches', () => {
    const list: number[] = [];
    addInterval(list, 10, 20);
    addInterval(list, 40, 50);
    addInterval(list, 30, 35);
    expect(list).toEqual([10, 20, 30, 35, 40, 50]);
    addInterval(list, 18, 32);
    expect(list).toEqual([10, 35, 40, 50]);
    addInterval(list, 0, 100);
    expect(list).toEqual([0, 100]);
  });

  it('ignores an interval that ends before it starts', () => {
    const list = [10, 20];
    addInterval(list, 30, 25);
    expect(list).toEqual([10, 20]);
  });
});

describe('the intervals of a session', () => {
  it('joins records that follow closely and starts a new interval after a silence', () => {
    const state = reduce([
      prompt(at(10, 0)),
      answer(at(10, 2), 'm1', 100),
      prompt(at(10, 2) + IDLE_GAP_MS),
      answer(at(10, 9), 'm2', 100),
      prompt(at(11, 0)),
    ]);
    expect(state.intervals).toEqual([at(10, 0), at(10, 9), at(11, 0), at(11, 0)]);
    expect(state.firstAt).toBe(at(10, 0));
    expect(state.lastAt).toBe(at(11, 0));
  });

  it('waits longer for the result of a tool call than for the next prompt', () => {
    const waiting = reduce([prompt(at(10, 0)), answer(at(10, 1), 'm1', 50, { tool: true }), toolResult(at(10, 1) + TOOL_GAP_MS)]);
    expect(waiting.intervals).toEqual([at(10, 0), at(10, 1) + TOOL_GAP_MS]);

    const tooLong = reduce([prompt(at(10, 0)), answer(at(10, 1), 'm1', 50, { tool: true }), toolResult(at(10, 1) + TOOL_GAP_MS + 1)]);
    expect(tooLong.intervals).toHaveLength(4);

    // After the result the short gap applies again.
    const after = reduce([
      prompt(at(10, 0)),
      answer(at(10, 1), 'm1', 50, { tool: true }),
      toolResult(at(10, 2)),
      prompt(at(10, 2) + IDLE_GAP_MS + 1),
    ]);
    expect(after.intervals).toHaveLength(4);
  });

  it('covers the whole turn a turn_duration record reports, however silent the log was', () => {
    const state = reduce([prompt(at(10, 0)), turnDuration(at(10, 40), 40 * 60_000)]);
    expect(state.intervals).toEqual([at(10, 0), at(10, 40)]);
    expect(state.lastAt).toBe(at(10, 40));
  });

  it('does not believe a turn of more than twelve hours', () => {
    const state = reduce([prompt(at(10, 0)), turnDuration(at(23, 0), 13 * 60 * 60_000)]);
    expect(state.intervals).toEqual([at(10, 0), at(10, 0)]);
  });

  it('takes the folder from the first record that names one, in its Windows spelling', () => {
    const linux = JSON.stringify({ type: 'user', timestamp: iso(at(9)), cwd: '/home/me/proj', message: { role: 'user', content: 'x' } });
    expect(reduce([linux], createSessionActivity('x', 'wsl:Ubuntu')).cwd).toBe('\\\\wsl.localhost\\Ubuntu\\home\\me\\proj');
    const mounted = JSON.stringify({ type: 'user', timestamp: iso(at(9)), cwd: '/mnt/c/dev/alpha', message: { role: 'user', content: 'x' } });
    expect(reduce([mounted], createSessionActivity('x', 'wsl:Ubuntu')).cwd).toBe('C:\\dev\\alpha');
    expect(reduce([prompt(at(9)), prompt(at(9, 1), { cwd: 'C:\\dev\\other' })]).cwd).toBe('C:\\dev\\alpha');
  });
});

describe('the counts of a session', () => {
  it('counts prompts, but not tool results, subagent tasks or records nobody typed', () => {
    const state = reduce([
      prompt(at(10, 0)),
      toolResult(at(10, 1)),
      prompt(at(10, 2), { isSidechain: true }),
      prompt(at(10, 3), { isMeta: true }),
      prompt(at(10, 4)),
    ]);
    expect(state.days[localDay(at(10))]?.prompts).toBe(2);
  });

  it('counts an answer written as several records once, at its final size', () => {
    const state = reduce([
      prompt(at(10, 0)),
      answer(at(10, 1), 'm1', 40),
      answer(at(10, 1, 5), 'm1', 40),
      answer(at(10, 1, 9), 'm1', 120),
      answer(at(10, 2), 'm2', 30, { model: 'claude-haiku-5-5' }),
    ]);
    expect(state.days[localDay(at(10))]?.out).toEqual({ 'claude-opus-5-5': 120, 'claude-haiku-5-5': 30 });
  });

  it('books tokens and prompts on the local day of their record', () => {
    const state = reduce([prompt(at(23, 58)), answer(at(23, 59), 'm1', 10), prompt(at(0, 1, 0, 4)), answer(at(0, 2, 0, 4), 'm2', 20)]);
    expect(Object.keys(state.days).sort()).toEqual(['2026-11-03', '2026-11-04']);
    expect(state.days['2026-11-03']).toEqual({ prompts: 1, out: { 'claude-opus-5-5': 10 } });
    expect(state.days['2026-11-04']).toEqual({ prompts: 1, out: { 'claude-opus-5-5': 20 } });
  });

  it('ignores synthetic answers and records without a time', () => {
    const synthetic = JSON.stringify({
      type: 'assistant',
      timestamp: iso(at(10)),
      message: { id: 'x', model: '<synthetic>', content: [], usage: { output_tokens: 99 } },
    });
    const state = reduce([synthetic, JSON.stringify({ type: 'user', message: { content: 'no time' } })]);
    expect(state.days).toEqual({});
    expect(state.intervals).toEqual([at(10), at(10)]);
  });
});

describe('reading on from where it stopped', () => {
  it('gives the same result in one go and in two', () => {
    const lines = [
      prompt(at(10, 0)),
      answer(at(10, 1), 'm1', 40, { tool: true }),
      answer(at(10, 1, 30), 'm1', 90, { tool: true }),
      toolResult(at(10, 20)),
      answer(at(10, 21), 'm2', 10),
      turnDuration(at(10, 21), 21 * 60_000),
    ];
    const whole = reduce(lines);
    for (let cut = 1; cut < lines.length; cut += 1) {
      const first = reduce(lines.slice(0, cut));
      // What the cache holds between two reads.
      const revived = reviveSession(JSON.parse(JSON.stringify(first)));
      expect(revived).not.toBeNull();
      expect(reduce(lines.slice(cut), revived!), `cut at ${cut}`).toEqual(whole);
    }
  });

  it('rejects a cache entry that is not one', () => {
    expect(reviveSession(null)).toBeNull();
    expect(reviveSession({ path: 'x' })).toBeNull();
    expect(reviveSession({ ...createSessionActivity('x', 'windows'), intervals: [1] })).toBeNull();
    expect(reviveSession({ ...createSessionActivity('x', 'windows'), days: { d: { prompts: 'many', out: {} } } })).toBeNull();
    expect(reviveSession(createSessionActivity('x', 'windows'))).toEqual(createSessionActivity('x', 'windows'));
  });
});

describe('isRelevantLine', () => {
  it('lets the records through that count and drops the bookkeeping unparsed', () => {
    expect(isRelevantLine(prompt(at(10)))).toBe(true);
    expect(isRelevantLine(Buffer.from(answer(at(10), 'm', 1)))).toBe(true);
    expect(isRelevantLine(turnDuration(at(10), 1000))).toBe(true);
    expect(isRelevantLine(JSON.stringify({ type: 'file-history-snapshot', timestamp: iso(at(10)) }))).toBe(false);
    expect(isRelevantLine(JSON.stringify({ type: 'system', subtype: 'compact_boundary', timestamp: iso(at(10)) }))).toBe(false);
    expect(isRelevantLine(JSON.stringify({ type: 'user' }))).toBe(false);
  });

  it('a line that is not JSON changes nothing', () => {
    const state = createSessionActivity('x', 'windows');
    applyLine(state, `${prompt(at(10)).slice(0, -5)}`);
    expect(state).toEqual(createSessionActivity('x', 'windows'));
  });
});
