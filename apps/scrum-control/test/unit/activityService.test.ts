/**
 * `ActivityService` against real session logs in a temp dir: what a pass reads, what the next
 * one does not read again, and what the cache carries over a restart. Cost is proven by
 * counting the bytes handed to the reducer, never by a clock.
 */

import { appendFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { KnownProject } from '../../src/core/activity/aggregate.ts';
import type { SessionActivity } from '../../src/core/activity/reduce.ts';
import { listTranscripts, readInto, type TranscriptFile } from '../../src/core/activity/scan.ts';
import { ACTIVITY_CACHE_VERSION, ActivityService, type ActivityCache } from '../../src/core/activity/service.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const at = (hour: number, minute = 0): number => new Date(2026, 10, 3, hour, minute).getTime();
const iso = (ms: number): string => new Date(ms).toISOString();

const prompt = (ms: number, cwd: string): string =>
  `${JSON.stringify({ type: 'user', timestamp: iso(ms), cwd, message: { role: 'user', content: 'go' } })}\n`;
const answer = (ms: number, cwd: string, id: string, tokens: number): string =>
  `${JSON.stringify({
    type: 'assistant',
    timestamp: iso(ms),
    cwd,
    message: { id, model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }], usage: { output_tokens: tokens } },
  })}\n`;

interface Home {
  claudeDir: string;
  /** Writes a session log and returns its path. */
  log: (folder: string, session: string, text: string) => Promise<string>;
}

async function makeHome(): Promise<Home> {
  const claudeDir = await makeTempDir('sc-activity-');
  return {
    claudeDir,
    log: async (folder, session, text) => {
      const dir = join(claudeDir, 'projects', folder);
      await mkdir(dir, { recursive: true });
      const path = join(dir, `${session}.jsonl`);
      await writeFile(path, text, 'utf8');
      return path;
    },
  };
}

interface Harness {
  service: ActivityService;
  /** Bytes each pass handed to the reducer, by file path. */
  read: Map<string, number>;
  saved: ActivityCache[];
  events: number;
}

function harness(
  homes: { id: 'windows' | `wsl:${string}`; claudeDir: string }[],
  options: { known?: KnownProject[]; load?: () => unknown; now?: () => number; list?: typeof listTranscripts } = {},
): Harness {
  const read = new Map<string, number>();
  const saved: ActivityCache[] = [];
  const result: Harness = { service: null as unknown as ActivityService, read, saved, events: 0 };
  result.service = new ActivityService({
    roots: () => homes,
    knownProjects: () => options.known ?? [],
    load: options.load,
    save: (cache) => saved.push(JSON.parse(JSON.stringify(cache)) as ActivityCache),
    now: options.now,
    refreshMs: 0,
    list: options.list,
    read: async (state: SessionActivity, file: TranscriptFile) => {
      const before = state.offset;
      await readInto(state, file);
      read.set(file.path, (read.get(file.path) ?? 0) + state.offset - before);
    },
  });
  result.service.on('activity', () => {
    result.events += 1;
  });
  return result;
}

describe('ActivityService', () => {
  it('reads every session log once and reports the work per project and day', async () => {
    const home = await makeHome();
    await home.log('C--dev-alpha', 's1', prompt(at(10), 'C:\\dev\\alpha') + answer(at(10, 4), 'C:\\dev\\alpha', 'm1', 200));
    await home.log('C--dev-beta', 's2', prompt(at(11), 'C:\\dev\\beta') + answer(at(11, 1), 'C:\\dev\\beta', 'm2', 50));
    // A subagent's log lies deeper and is not a session of its own.
    await mkdir(join(home.claudeDir, 'projects', 'C--dev-alpha', 's1', 'subagents'), { recursive: true });
    await writeFile(join(home.claudeDir, 'projects', 'C--dev-alpha', 's1', 'subagents', 'agent-1.jsonl'), prompt(at(12), 'C:\\dev\\alpha'));

    const { service, saved } = harness([{ id: 'windows', claudeDir: home.claudeDir }]);
    await service.refresh();
    const report = service.getReport();

    expect(report).toMatchObject({ indexing: false, sessions: 2 });
    expect(report.scannedAt).not.toBeNull();
    expect(report.projects.map((project) => project.key)).toEqual(['c:/dev/beta', 'c:/dev/alpha']);
    expect(report.days).toHaveLength(1);
    expect(report.days[0]?.projects['c:/dev/alpha']).toEqual({ activeMs: 4 * 60_000, sessions: 1, prompts: 1, tokensOut: 200 });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.version).toBe(ACTIVITY_CACHE_VERSION);
    await service.dispose();
  });

  it('reads only what was added to a log, and nothing of a log that did not change', async () => {
    const home = await makeHome();
    const first = prompt(at(10), 'C:\\dev\\alpha');
    const grown = await home.log('a', 's1', first);
    const still = await home.log('a', 's2', prompt(at(9), 'C:\\dev\\alpha'));
    const { service, read, saved } = harness([{ id: 'windows', claudeDir: home.claudeDir }]);
    await service.refresh();
    expect(read.get(grown)).toBe(Buffer.byteLength(first));

    read.clear();
    await service.refresh();
    expect(read.size).toBe(0);
    expect(saved).toHaveLength(1);

    const added = answer(at(10, 3), 'C:\\dev\\alpha', 'm1', 70);
    await appendFile(grown, added, 'utf8');
    await service.refresh();
    expect([...read.keys()]).toEqual([grown]);
    expect(read.get(grown)).toBe(Buffer.byteLength(added));
    expect(read.has(still)).toBe(false);
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']).toMatchObject({ activeMs: 3 * 60_000, tokensOut: 70, sessions: 2 });
    expect(saved).toHaveLength(2);
    await service.dispose();
  });

  it('leaves a line that is still being written for the next pass', async () => {
    const home = await makeHome();
    const whole = prompt(at(10), 'C:\\dev\\alpha');
    const torn = answer(at(10, 2), 'C:\\dev\\alpha', 'm1', 40);
    const path = await home.log('a', 's1', whole + torn.slice(0, 30));
    const { service, read } = harness([{ id: 'windows', claudeDir: home.claudeDir }]);
    await service.refresh();
    expect(read.get(path)).toBe(Buffer.byteLength(whole));
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.tokensOut).toBe(0);

    await appendFile(path, torn.slice(30), 'utf8');
    await service.refresh();
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.tokensOut).toBe(40);
    await service.dispose();
  });

  it('reads a log that got shorter from its start', async () => {
    const home = await makeHome();
    const path = await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha') + prompt(at(10, 1), 'C:\\dev\\alpha') + prompt(at(10, 2), 'C:\\dev\\alpha'));
    const { service } = harness([{ id: 'windows', claudeDir: home.claudeDir }]);
    await service.refresh();
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.prompts).toBe(3);

    await writeFile(path, prompt(at(12), 'C:\\dev\\alpha'), 'utf8');
    await service.refresh();
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.prompts).toBe(1);
    await service.dispose();
  });

  it('keeps what a log said after Claude Code cleaned the log up, across a restart too', async () => {
    const home = await makeHome();
    const homes = [{ id: 'windows' as const, claudeDir: home.claudeDir }];
    await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha'));
    const old = await home.log('b', 's2', prompt(at(11), 'C:\\dev\\beta') + answer(at(11, 4), 'C:\\dev\\beta', 'm1', 30));
    const first = harness(homes);
    await first.service.refresh();
    await rm(old);
    await first.service.refresh();
    const kept = first.service.getReport();
    expect(kept.sessions).toBe(2);
    expect(kept.days[0]?.projects['c:/dev/beta']).toEqual({ activeMs: 4 * 60_000, sessions: 1, prompts: 1, tokensOut: 30 });
    await first.service.dispose();

    const second = harness(homes, { load: () => first.saved.at(-1) });
    await second.service.refresh();
    expect(second.service.getReport().days).toEqual(kept.days);
    await second.service.dispose();
  });

  it('leaves a session as it was when reading its log fails halfway', async () => {
    const home = await makeHome();
    const path = await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha'));
    let fail = false;
    const service = new ActivityService({
      roots: () => [{ id: 'windows', claudeDir: home.claudeDir }],
      knownProjects: () => [],
      refreshMs: 0,
      read: async (state, file) => {
        await readInto(state, file);
        if (fail) throw new Error('the file went away');
      },
    });
    await service.refresh();
    await appendFile(path, prompt(at(10, 1), 'C:\\dev\\alpha'), 'utf8');
    fail = true;
    await service.refresh();
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.prompts).toBe(1);
    // The next pass reads the addition once, not twice.
    fail = false;
    await service.refresh();
    expect(service.getReport().days[0]?.projects['c:/dev/alpha']?.prompts).toBe(2);
    await service.dispose();
  });

  it('starts from the cache of the last run and reads no log that did not change', async () => {
    const home = await makeHome();
    await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha') + answer(at(10, 5), 'C:\\dev\\alpha', 'm1', 10));
    const homes = [{ id: 'windows' as const, claudeDir: home.claudeDir }];
    const first = harness(homes);
    await first.service.refresh();
    const before = first.service.getReport();
    await first.service.dispose();

    const second = harness(homes, { load: () => first.saved[0] });
    // The cache alone answers before any pass ran.
    expect(second.service.getReport().days).toEqual(before.days);
    await second.service.refresh();
    expect(second.read.size).toBe(0);
    expect(second.saved).toHaveLength(0);
    expect(second.service.getReport().days).toEqual(before.days);
    await second.service.dispose();
  });

  it('ignores a cache of another version, and one that is not a cache at all', async () => {
    const home = await makeHome();
    const path = await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha'));
    const homes = [{ id: 'windows' as const, claudeDir: home.claudeDir }];
    for (const load of [() => ({ version: ACTIVITY_CACHE_VERSION + 1, sessions: [] }), () => 'nonsense', () => { throw new Error('unreadable'); }]) {
      const { service, read } = harness(homes, { load });
      expect(service.getReport().sessions).toBe(0);
      await service.refresh();
      expect(read.has(path)).toBe(true);
      await service.dispose();
    }
  });

  it('keeps the sessions of a home that cannot be listed right now', async () => {
    const windows = await makeHome();
    const wsl = await makeHome();
    await windows.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha'));
    await wsl.log('b', 's2', prompt(at(11), '/home/me/beta'));
    let wslUp = true;
    const { service } = harness(
      [
        { id: 'windows', claudeDir: windows.claudeDir },
        { id: 'wsl:Ubuntu', claudeDir: wsl.claudeDir },
      ],
      { list: async (root) => (root.id === 'windows' || wslUp ? listTranscripts(root) : null) },
    );
    await service.refresh();
    expect(service.getReport().sessions).toBe(2);

    wslUp = false;
    await service.refresh();
    const report = service.getReport();
    expect(report.sessions).toBe(2);
    expect(report.projects.map((project) => project.key).sort()).toEqual(['/wsl.localhost/ubuntu/home/me/beta', 'c:/dev/alpha']);
    await service.dispose();
  });

  it('skips a pass when the last one is young enough, and joins one that is running', async () => {
    const home = await makeHome();
    await home.log('a', 's1', prompt(at(10), 'C:\\dev\\alpha'));
    let clock = 1_000_000;
    const { service, read } = harness([{ id: 'windows', claudeDir: home.claudeDir }], { now: () => clock });
    await Promise.all([service.refresh(), service.refresh()]);
    expect(read.size).toBe(1);

    await home.log('a', 's2', prompt(at(11), 'C:\\dev\\alpha'));
    clock += 5_000;
    await service.refresh({ maxAgeMs: 30_000 });
    expect(read.size).toBe(1);
    clock += 30_000;
    await service.refresh({ maxAgeMs: 30_000 });
    expect(read.size).toBe(2);
    await service.dispose();
  });

  it('books the sessions on the projects known when the report is asked for', async () => {
    const home = await makeHome();
    await home.log('a', 's1', prompt(at(10), 'C:\\dev\\repo\\apps\\tool'));
    const known: KnownProject[] = [];
    const h = harness([{ id: 'windows', claudeDir: home.claudeDir }], { known });
    await h.service.refresh();
    expect(h.service.getReport().projects[0]?.key).toBe('c:/dev/repo/apps/tool');

    const events = h.events;
    h.service.projectsChanged();
    expect(h.events).toBe(events);

    known.push({ key: 'c:/dev/repo', path: 'C:\\dev\\repo', name: 'repo' });
    h.service.projectsChanged();
    expect(h.events).toBe(events + 1);
    expect(h.service.getReport().projects[0]).toMatchObject({ key: 'c:/dev/repo', name: 'repo' });
    await h.service.dispose();
  });

  it('answers with an empty report when there is no Claude home at all', async () => {
    const { service, saved } = harness([{ id: 'windows', claudeDir: join(await makeTempDir('sc-activity-none-'), 'missing') }]);
    await service.refresh();
    expect(service.getReport()).toMatchObject({ indexing: false, sessions: 0, projects: [], days: [] });
    expect(saved).toHaveLength(0);
    await service.dispose();
  });
});
