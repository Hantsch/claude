/**
 * The ideas the court released, fetched and written into the ticked projects: the pure reading of
 * the answer, and the reporter's whole round (fetch, write, confirm) against a fake court and a
 * real folder.
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { confirmUrl, ideasUrl } from '../../src/core/bridge/address.ts';
import { BRIDGE_IDEAS_CONFIRM_PATH, BRIDGE_IDEAS_PATH, checkBridgeConfirm } from '../../src/core/bridge/contract.ts';
import { IDEAS_PER_FETCH, confirmPathOf, intakeIdeaOf, intakeNameOf, readIdeas } from '../../src/core/bridge/ideas.ts';
import { BridgeReporter, type BridgeTimers, type CourtTransport } from '../../src/main/bridge.ts';
import { BridgeStore, type KeyProtection } from '../../src/main/bridgeStore.ts';
import { setIntakeColumn, writeIntakeIdea } from '../../src/main/intake.ts';
import type { BridgeSource } from '../../src/core/bridge/report.ts';
import { parseIntake } from '../../src/core/scrum/parser.ts';
import { kingdomSnapshot } from '../fixtures/bridge/snapshots.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const example = (name: string): { ideas: Record<string, unknown>[] } => JSON.parse(readFileSync(new URL(`../fixtures/bridge/${name}`, import.meta.url), 'utf8'));
const EXAMPLE_IDEA = example('ideas-response.json').ideas[0] as Record<string, unknown>;
const [KONZEPT_IDEA, BEREIT_IDEA] = example('ideas-response-v3.json').ideas as [Record<string, unknown>, Record<string, unknown>];
const KEY = 'bk_live_0123456789abcdef';
const ORIGIN = 'https://kingdom.lan:8420';
const PROJECT_KEY = 'tt-kingdom';

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

describe('reading the court\'s ideas', () => {
  it('takes the example answer as it is and turns an idea into what intakeFile needs', () => {
    const read = readIdeas(example('ideas-response.json'));
    expect(read).toEqual({
      ideas: [expect.objectContaining({ id: 'idee-4', project: 'kingdom', place: 2 })],
      dropped: 0,
      order: [{ project: 'kingdom', ids: ['idee-4', 'vorratsliste-plan', 'idee-7'], columns: null }],
    });
    expect(readIdeas({ ideas: [] })!.order).toEqual([]);
    expect(intakeIdeaOf(read!.ideas[0]!)).toEqual({
      id: 'idee-4',
      title: 'Vorratsliste',
      text: 'Mehl, Salz, Honig und Hefe.',
      source: 'Kingdom, the King',
      created: '2026-12-10',
      rank: 2,
      column: 'bereit',
    });
    expect(intakeNameOf(read!.ideas[0]!)).toBe('idee-4.md');
    expect(checkBridgeConfirm(example('ideas-confirm.json') as never).ok).toBe(true);
  });

  it('reads an idea in each column with it, and an idea of an older court as bereit', () => {
    const read = readIdeas(example('ideas-response-v3.json'))!;
    expect(read.dropped).toBe(0);
    expect(read.ideas.map((i) => [i.id, i.column, i.releasedAt])).toEqual([
      ['idee-9', 'konzept', null],
      ['idee-4', 'bereit', '2026-12-10T09:00:00.000Z'],
    ]);
    expect(read.order).toEqual([{ project: 'kingdom', ids: ['idee-9', 'idee-4', 'vorratsliste-plan'], columns: ['konzept', 'bereit', 'offen'] }]);
    expect(intakeIdeaOf(read.ideas[0]!).column).toBe('konzept');
    expect(intakeIdeaOf(read.ideas[1]!).column).toBe('bereit');
    expect(readIdeas({ ideas: [EXAMPLE_IDEA] })!.ideas[0]!.column).toBe('bereit');
  });

  it('drops an idea with a bad column, and keeps order columns only when they line up with the ids', () => {
    const read = readIdeas({
      ideas: [
        { ...EXAMPLE_IDEA, id: 'a', column: 'offen' },
        { ...EXAMPLE_IDEA, id: 'b', column: 7 },
        { ...EXAMPLE_IDEA, id: 'c', column: 'konzept' },
        { ...EXAMPLE_IDEA, id: 'd', column: 'bereit', releasedAt: null },
      ],
      order: [
        { project: 'p', ids: ['x', 'bad id', 'y'], columns: ['konzept', 'bereit', 'offen'] },
        { project: 'q', ids: ['x', 'y'], columns: ['konzept', 'nope'] },
        { project: 'r', ids: ['x', 'y'], columns: ['konzept'] },
      ],
    })!;
    expect(read.ideas.map((i) => i.id)).toEqual(['c']);
    expect(read.dropped).toBe(3);
    expect(read.order).toEqual([
      { project: 'p', ids: ['x', 'y'], columns: ['konzept', 'offen'] },
      { project: 'q', ids: ['x', 'y'], columns: null },
      { project: 'r', ids: ['x', 'y'], columns: null },
    ]);
  });

  it('drops an idea that does not fit, a doubled id and what is over the bound, and names the source of a proposal', () => {
    const many = Array.from({ length: IDEAS_PER_FETCH + 5 }, (_, i) => ({ ...EXAMPLE_IDEA, id: `i${i}` }));
    const answer = {
      ideas: [
        { ...EXAMPLE_IDEA, id: 'a', teller: null, proposal: true },
        { ...EXAMPLE_IDEA, id: 'a' },
        { ...EXAMPLE_IDEA, id: 'b', place: 0 },
        { ...EXAMPLE_IDEA, id: '', title: 'x' },
        { ...EXAMPLE_IDEA, id: 'c', teller: 'queen' },
        'nonsense',
        ...many,
      ],
    };
    const read = readIdeas(answer)!;
    expect(read.ideas).toHaveLength(IDEAS_PER_FETCH);
    expect(read.dropped).toBe(4);
    expect(intakeIdeaOf(read.ideas[0]!).source).toBe('Kingdom, the Projektmeister');
    expect(intakeIdeaOf(read.ideas[1]!).source).toBe('Kingdom, the Queen');
    expect(readIdeas({ nope: 1 })).toBeNull();
    expect(readIdeas(null)).toBeNull();
  });

  it('builds a confirmation path the contract accepts, and none when the folder would make it wrong', () => {
    expect(confirmPathOf('docs/intake', 'idee-4.md')).toBe('docs/intake/idee-4.md');
    expect(confirmPathOf('ideas\\open/', 'a.md')).toBe('ideas/open/a.md');
    expect(confirmPathOf('../outside', 'a.md')).toBeNull();
    expect(confirmPathOf('x'.repeat(300), 'a.md')).toBeNull();
    expect(ideasUrl(ORIGIN)).toBe(`${ORIGIN}${BRIDGE_IDEAS_PATH}`);
    expect(confirmUrl(ORIGIN)).toBe(`${ORIGIN}${BRIDGE_IDEAS_CONFIRM_PATH}`);
  });
});

const protection: KeyProtection = {
  available: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join('')).toString('base64'),
  decrypt: (sealed) => [...Buffer.from(sealed, 'base64').toString()].reverse().join(''),
};

interface Call {
  url: string;
  method: string;
  body: string;
  authorization: string;
}

/** A court that hands out `ideas` (and `order`, changeable through `answer`), answers confirmations per `confirmStatus`, and records every request. */
async function court(
  options: { ideas?: Record<string, unknown>[]; order?: Record<string, unknown>[]; confirmStatus?: () => number; readme?: boolean; knownIntake?: boolean } = {},
) {
  const root = await makeTempDir('sc-ideas-');
  const folder = join(root, 'docs', 'intake');
  await mkdir(folder, { recursive: true });
  if (options.readme !== false) await writeFile(join(folder, 'README.md'), '# Intake\n');

  const calls: Call[] = [];
  const answer: { ideas: Record<string, unknown>[]; order?: Record<string, unknown>[] } = {
    ideas: options.ideas ?? [{ ...EXAMPLE_IDEA, project: PROJECT_KEY }],
    order: options.order,
  };
  const transport: CourtTransport = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ?? '', authorization: init.headers.Authorization ?? '' });
    if (url.endsWith(BRIDGE_IDEAS_PATH)) return { status: 200, text: async () => JSON.stringify(answer) };
    if (url.endsWith(BRIDGE_IDEAS_CONFIRM_PATH)) {
      const status = options.confirmStatus?.() ?? 200;
      return { status, text: async () => (status === 200 ? '{}' : '{"error":"unknown-idea"}') };
    }
    return { status: 200, text: async () => '{}' };
  };
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let ids = 0;
  let clock = 1_000_000;
  const fake: BridgeTimers = {
    setTimeout: (fn, ms) => {
      timers.push({ fn, at: clock + ms, id: ++ids });
      return ids;
    },
    clearTimeout: (handle) => {
      const at = timers.findIndex((timer) => timer.id === handle);
      if (at >= 0) timers.splice(at, 1);
    },
  };
  const store = new BridgeStore(await makeTempDir('sc-ideas-store-'), protection);
  const read: BridgeSource[] = [
    {
      pathKey: 'c:/dev/kingdom',
      name: 'T&T Kingdom',
      sensitive: false,
      snapshot: { ...kingdomSnapshot(), intakeFolder: 'docs/intake', intakeKnown: options.knownIntake ?? true },
    },
  ];
  const rescanned: string[] = [];
  const reporter = new BridgeReporter({
    store,
    sources: () => read,
    transport,
    now: () => clock,
    timers: fake,
    intake: { write: writeIntakeIdea, setColumn: setIntakeColumn, locate: (pathKey) => (pathKey === 'c:/dev/kingdom' ? root : null), written: (path) => rescanned.push(path) },
  });
  store.change({ address: ORIGIN, key: KEY, enabled: true });
  store.mark('c:/dev/kingdom', { ticked: true });
  await flush();
  return {
    root,
    folder,
    answer,
    calls,
    store,
    reporter,
    rescanned,
    timers,
    advance: async (ms: number) => {
      clock += ms;
      for (const due of timers.filter((timer) => timer.at <= clock)) {
        timers.splice(timers.indexOf(due), 1);
        due.fn();
        await flush();
      }
    },
    requests: (url: string) => calls.filter((call) => call.url.endsWith(url)),
    files: async () => (await readdir(folder)).sort(),
  };
}

describe('fetching the released ideas', () => {
  it('writes each idea of a ticked project as one file and confirms it with the path relative to the project', async () => {
    const t = await court();
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual(['README.md', 'idee-4.md']);
    const item = parseIntake('docs/intake/idee-4.md', await readFile(join(t.folder, 'idee-4.md'), 'utf8'));
    expect(item).toMatchObject({ id: 'idee-4', title: 'Vorratsliste', source: 'Kingdom, the King', created: '2026-12-10', status: 'open', rank: 2 });
    const confirms = t.requests(BRIDGE_IDEAS_CONFIRM_PATH);
    expect(confirms).toHaveLength(1);
    expect(JSON.parse(confirms[0]!.body)).toEqual(example('ideas-confirm.json'));
    expect(confirms[0]!.authorization).toBe(`Bearer ${KEY}`);
    expect(t.rescanned).toEqual([t.root]);
    expect(t.store.view([]).ideas).toMatchObject({ arrived: 1, error: null, problems: [] });
    // The report went first: the court names ideas by the projects of the latest one.
    expect(t.calls[0]!.url.endsWith('/api/bridge/report')).toBe(true);
    t.reporter.dispose();
  });

  it('writes a court idea in Konzept as an open intake item with column konzept and confirms it', async () => {
    const t = await court({ ideas: [{ ...KONZEPT_IDEA, project: PROJECT_KEY }] });
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual(['README.md', 'idee-9.md']);
    const text = await readFile(join(t.folder, 'idee-9.md'), 'utf8');
    expect(text).toMatch(/^status: open$/m);
    expect(text).toMatch(/^column: konzept$/m);
    expect(parseIntake('docs/intake/idee-9.md', text)).toMatchObject({ id: 'idee-9', status: 'open', column: 'konzept', source: 'Kingdom, the Queen' });
    const confirms = t.requests(BRIDGE_IDEAS_CONFIRM_PATH);
    expect(confirms.map((call) => JSON.parse(call.body))).toEqual([{ id: 'idee-9', path: 'docs/intake/idee-9.md' }]);
    t.reporter.dispose();
  });

  it('writes a court idea in Bereit as before, with column bereit', async () => {
    const t = await court({ ideas: [{ ...BEREIT_IDEA, project: PROJECT_KEY }] });
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual(['README.md', 'idee-4.md']);
    const text = await readFile(join(t.folder, 'idee-4.md'), 'utf8');
    expect(text).toMatch(/^column: bereit$/m);
    expect(parseIntake('docs/intake/idee-4.md', text)).toMatchObject({ id: 'idee-4', status: 'open', column: 'bereit', rank: 2, source: 'Kingdom, the King' });
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH).map((call) => JSON.parse(call.body))).toEqual([{ id: 'idee-4', path: 'docs/intake/idee-4.md' }]);
    t.reporter.dispose();
  });

  it("a fetched idea the court's order names as Bereit is read as bereit after the next fetch, in the same and only file", async () => {
    const t = await court({
      ideas: [{ ...KONZEPT_IDEA, project: PROJECT_KEY }],
      order: [{ project: PROJECT_KEY, ids: ['idee-9'], columns: ['konzept'] }],
    });
    await t.reporter.fetchNow();
    const file = join(t.folder, 'idee-9.md');
    // The project's workflow took it meanwhile; those lines are the project's and must survive.
    const taken = (await readFile(file, 'utf8')).replace('status: open', 'status: taken').replace('story: none', 'story: 700');
    await writeFile(file, taken);

    // Confirmed, so no longer handed out: only the order says where it stands now.
    t.answer.ideas = [];
    t.answer.order = [{ project: PROJECT_KEY, ids: ['idee-9'], columns: ['bereit'] }];
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual(['README.md', 'idee-9.md']);
    const text = await readFile(file, 'utf8');
    expect(text).toBe(taken.replace('column: konzept\n', 'column: bereit\n'));
    expect(parseIntake('docs/intake/idee-9.md', text)).toMatchObject({ id: 'idee-9', status: 'taken', story: '700', column: 'bereit' });
    expect(t.rescanned).toEqual([t.root, t.root]);
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toHaveLength(1);
    t.reporter.dispose();
  });

  it('fetches again with the next report, in the report\'s rhythm', async () => {
    const t = await court();
    await t.reporter.report('interval');
    await t.reporter.report('interval');
    expect(t.requests(BRIDGE_IDEAS_PATH)).toHaveLength(2);
    t.reporter.dispose();
  });

  it('confirms an idea whose file exists already, and does not write it again', async () => {
    const t = await court();
    const edited = '---\nid: idee-4\ntitle: Vorratsliste\nstatus: taken\nstory: 12\n---\n\nTaken.\n';
    await writeFile(join(t.folder, 'idee-4.md'), edited);
    await t.reporter.fetchNow();
    expect(await readFile(join(t.folder, 'idee-4.md'), 'utf8')).toBe(edited);
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toHaveLength(1);
    expect(t.rescanned).toEqual([]);
    expect(t.store.view([]).ideas.arrived).toBe(0);
    t.reporter.dispose();
  });

  it('tries a failed confirmation again and never makes a second file', async () => {
    let attempts = 0;
    const t = await court({ confirmStatus: () => (++attempts === 1 ? 503 : 200) });
    await t.reporter.fetchNow();
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toHaveLength(1);
    expect(await t.files()).toEqual(['README.md', 'idee-4.md']);
    // The file is there, the court still lists the idea: the retry finds the file and confirms.
    await t.advance(60_000);
    // The retry reads the folder on the real disk, so it is awaited by what it does, not by a number of ticks.
    await vi.waitFor(() => expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toHaveLength(2));
    await vi.waitFor(() => expect(t.timers).toEqual([]));
    expect(await t.files()).toEqual(['README.md', 'idee-4.md']);
    expect(t.store.view([]).ideas.arrived).toBe(1);
    t.reporter.dispose();
  });

  it('writes nothing where ai-scrum does not know the intake, confirms nothing and names the project and the reason', async () => {
    const t = await court({ readme: false });
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual([]);
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toEqual([]);
    const { problems } = t.store.view([]).ideas;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ project: 'T&T Kingdom' });
    expect(problems[0]!.reason).toMatch(/does not know the intake.*\/ai-scrum:setup/);
    t.reporter.dispose();
  });

  it('never writes an idea of a project that is known but not ticked', async () => {
    const t = await court();
    t.store.mark('c:/dev/kingdom', { ticked: false });
    await flush();
    await t.reporter.collect();
    expect(await t.files()).toEqual(['README.md']);
    expect(t.requests(BRIDGE_IDEAS_PATH)).toEqual([]);
    t.reporter.dispose();
  });

  it('never writes an idea of a project that is not ticked or not known', async () => {
    const t = await court({ ideas: [{ ...EXAMPLE_IDEA, project: 'somewhere-else' }, { ...EXAMPLE_IDEA, id: 'idee-5', project: PROJECT_KEY }] });
    await t.reporter.fetchNow();
    expect(await t.files()).toEqual(['README.md', 'idee-5.md']);
    expect(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)).toHaveLength(1);
    t.store.mark('c:/dev/kingdom', { ticked: false });
    await flush();
    const before = t.calls.length;
    await t.reporter.collect();
    expect(t.calls.length).toBe(before);
    t.reporter.dispose();
  });

  it('keeps a hostile idea inside the intake folder and still confirms a path the contract accepts', async () => {
    const t = await court({ ideas: [{ ...EXAMPLE_IDEA, project: PROJECT_KEY, id: '../../../etc/passwd', title: '..\\..\\x\n---\nstatus: dropped' }] });
    await t.reporter.fetchNow();
    const created = (await t.files()).filter((name) => name !== 'README.md');
    expect(created).toHaveLength(1);
    expect(await readdir(t.root)).toEqual(['docs']);
    const confirm = JSON.parse(t.requests(BRIDGE_IDEAS_CONFIRM_PATH)[0]!.body) as { id: string; path: string };
    expect(confirm.path).toBe(`docs/intake/${created[0]}`);
    expect(checkBridgeConfirm(confirm).ok).toBe(true);
    t.reporter.dispose();
  });

  it('fetches nothing without an intake wired in', async () => {
    const t = await court();
    const bare = new BridgeReporter({ store: t.store, sources: () => [], transport: async () => ({ status: 200, text: async () => '{}' }) });
    await bare.collect();
    expect(t.calls).toEqual([]);
    t.reporter.dispose();
  });

  it('fetches nothing while the bridge is off', async () => {
    const t = await court();
    t.store.change({ enabled: false });
    await t.reporter.fetchNow();
    expect(t.requests(BRIDGE_IDEAS_PATH)).toEqual([]);
    t.reporter.dispose();
  });
});
