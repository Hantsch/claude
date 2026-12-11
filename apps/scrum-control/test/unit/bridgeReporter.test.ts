/**
 * The bridge's sender and its store (AC1-AC4, AC8-AC10): nothing leaves while it is off, only the
 * ticked projects go, only to the configured address, a failure changes nothing but the status and
 * is retried with a growing pause, and the key is kept sealed and shown nowhere.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COURT_RESPONSE_MAX_BYTES,
  readCappedText,
  BRIDGE_CHANGE_DELAY_MS,
  BRIDGE_INTERVAL_MS,
  BRIDGE_RETRY_FIRST_MS,
  BRIDGE_RETRY_MAX_MS,
  BridgeReporter,
  backoffMs,
  refusalMessage,
  type BridgeTimers,
  type CourtTransport,
} from '../../src/main/bridge.ts';
import { BridgeStore, type KeyProtection } from '../../src/main/bridgeStore.ts';
import type { BridgeSource } from '../../src/core/bridge/report.ts';
import { kingdomSnapshot, notesSnapshot } from '../fixtures/bridge/snapshots.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const KEY = 'bk_live_0123456789abcdef';
const ORIGIN = 'https://kingdom.lan:8420';

/** A "protected storage" that scrambles, so a test can tell sealed text from plain text. */
const protection = (available = true): KeyProtection => ({
  available: () => available,
  encrypt: (text) => Buffer.from([...text].reverse().join('')).toString('base64'),
  decrypt: (sealed) => [...Buffer.from(sealed, 'base64').toString()].reverse().join(''),
});

interface Call {
  url: string;
  headers: Record<string, string>;
  body: string;
}

function setup(answers: { status: number; body?: string }[] = [], options: { protect?: boolean } = {}) {
  const calls: Call[] = [];
  const queue = [...answers];
  const transport: CourtTransport = async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body ?? '' });
    const answer = queue.shift() ?? { status: 200, body: '{}' };
    if (answer.status === 0) throw new Error('net::ERR_CONNECTION_REFUSED');
    return { status: answer.status, text: async () => answer.body ?? '' };
  };
  let clock = 1_000_000;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let ids = 0;
  const fakeTimers: BridgeTimers = {
    setTimeout: (fn, ms) => {
      const id = ++ids;
      timers.push({ fn, at: clock + ms, id });
      return id;
    },
    clearTimeout: (handle) => {
      const index = timers.findIndex((timer) => timer.id === handle);
      if (index >= 0) timers.splice(index, 1);
    },
  };
  const advance = async (ms: number): Promise<void> => {
    await flush();
    const until = clock + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (next === undefined || next.at > until) break;
      timers.shift();
      clock = next.at;
      next.fn();
      await flush();
    }
    clock = until;
  };
  return { calls, transport, now: () => clock, timers: fakeTimers, advance, protect: options.protect ?? true };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

async function build(answers: { status: number; body?: string }[] = [], options: { protect?: boolean } = {}) {
  const env = setup(answers, options);
  const dir = await makeTempDir('sc-bridge-');
  const store = new BridgeStore(dir, protection(env.protect));
  let read: BridgeSource[] | null = [
    { pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshot() },
    { pathKey: 'c:/dev/notes', name: 'Private notes', sensitive: false, snapshot: notesSnapshot() },
  ];
  const reporter = new BridgeReporter({ store, sources: () => read, transport: env.transport, now: env.now, timers: env.timers });
  reporter.start();
  return {
    ...env,
    dir,
    store,
    reporter,
    setSources: (next: BridgeSource[] | null) => (read = next),
    connect: () => {
      expect(store.change({ address: ORIGIN, key: KEY, enabled: true })).toEqual({ ok: true });
    },
    sent: () => env.calls.map((call) => JSON.parse(call.body) as { projects: { key: string; sensitive: boolean }[] }),
  };
}

describe('the bridge is off until the owner turns it on (AC1, AC8)', () => {
  it('is off, has no address, no key and no project ticked by default', async () => {
    const t = await build();
    expect(t.store.view([{ key: 'c:/dev/kingdom', name: 'kingdom' }])).toEqual({
      address: '',
      enabled: false,
      hasKey: false,
      canKeepKey: true,
      lastOkAt: null,
      lastError: null,
      projects: [{ key: 'c:/dev/kingdom', name: 'kingdom', ticked: false, sensitive: false }],
      ideas: { lastAt: null, arrived: 0, error: null, problems: [] },
    });
  });

  it('sends nothing while it is off, without a key or without an address', async () => {
    const t = await build();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.reporter.report('interval');
    t.store.change({ address: ORIGIN, key: KEY });
    await t.reporter.report('interval');
    t.store.change({ enabled: true, key: null });
    await t.reporter.report('interval');
    t.store.change({ address: '' , key: KEY });
    await t.reporter.report('interval');
    expect(t.calls).toEqual([]);
  });

  it('sends nothing before the first full scan has finished', async () => {
    const t = await build();
    t.setSources(null);
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.reporter.report('interval');
    expect(t.calls).toEqual([]);
  });
});

describe('what is sent (AC4, AC7, AC8)', () => {
  it('sends only the ticked projects, with the sensitive mark, to the configured address with the key', async () => {
    const t = await build();
    t.connect();
    t.store.mark('c:/dev/notes', { ticked: true, sensitive: true });
    await t.advance(0);
    await t.reporter.report('change');
    expect(t.calls).toHaveLength(1);
    const call = t.calls[0]!;
    expect(call.url).toBe(`${ORIGIN}/api/bridge/report`);
    expect(call.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(t.sent()[0]!.projects.map((p) => [p.key, p.sensitive])).toEqual([['private-notes', true]]);
    expect(call.body).not.toContain('tt-kingdom');
  });

  it('never contacts an address other than the configured one', async () => {
    const t = await build();
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.advance(0);
    const before = t.calls.length;
    // A new address forgets the key and switches off: nothing goes there until key and switch are set again.
    t.store.change({ address: 'https://other.example' });
    await t.advance(0);
    expect(t.calls).toHaveLength(before);
    t.store.change({ key: KEY, enabled: true });
    await t.advance(0);
    for (const call of t.calls) expect(call.url).toMatch(/^https:\/\/(kingdom\.lan:8420|other\.example)\/api\/bridge\/report$/);
    expect(t.calls.at(-1)!.url).toBe('https://other.example/api/bridge/report');
  });

  it('reports a change a few seconds after it was read, and at least once an interval', async () => {
    const t = await build();
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.advance(0);
    const before = t.calls.length;
    // Nothing changed: a read alone sends nothing...
    t.reporter.changed();
    await t.advance(BRIDGE_CHANGE_DELAY_MS + 1);
    expect(t.calls).toHaveLength(before);
    // ...a changed report does...
    const next = kingdomSnapshot();
    next.techDebt.count = 9;
    t.setSources([{ pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: next }]);
    t.reporter.changed();
    await t.advance(BRIDGE_CHANGE_DELAY_MS + 1);
    expect(t.calls).toHaveLength(before + 1);
    // ...and the interval sends even when nothing changed.
    await t.advance(BRIDGE_INTERVAL_MS);
    expect(t.calls.length).toBeGreaterThanOrEqual(before + 2);
    t.reporter.dispose();
  });

  it('tells the court once that nothing is ticked any more, and not before it ever reported', async () => {
    const t = await build();
    t.connect();
    await t.reporter.report('interval');
    expect(t.calls).toEqual([]);
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.advance(0);
    expect(t.sent().at(-1)!.projects).toHaveLength(1);
    t.store.mark('c:/dev/kingdom', { ticked: false });
    await t.advance(0);
    expect(t.sent().at(-1)!.projects).toEqual([]);
    const count = t.calls.length;
    await t.reporter.report('interval');
    expect(t.calls).toHaveLength(count);
  });
});

describe('a failed report (AC9)', () => {
  it('shows the reason, changes nothing else, and tries again after a growing pause', async () => {
    const t = await build([{ status: 401, body: '{"error":"bad-key"}' }, { status: 0 }, { status: 200 }]);
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    const marks = JSON.stringify(t.store.marks());
    await t.advance(0);
    expect(t.calls).toHaveLength(1);
    expect(t.store.view([]).lastError).toMatch(/refused the key/);
    expect(t.store.view([]).lastOkAt).toBeNull();
    expect(JSON.stringify(t.store.marks())).toBe(marks);
    expect(t.store.view([]).enabled).toBe(true);

    // Nothing earlier than the first pause...
    await t.advance(BRIDGE_RETRY_FIRST_MS - 1000);
    expect(t.calls).toHaveLength(1);
    await t.advance(1000);
    expect(t.calls).toHaveLength(2);
    expect(t.store.view([]).lastError).toMatch(/not reachable/);
    // ...then twice as long.
    await t.advance(BRIDGE_RETRY_FIRST_MS * 2 - 1000);
    expect(t.calls).toHaveLength(2);
    await t.advance(1000);
    expect(t.calls).toHaveLength(3);
    expect(t.store.view([]).lastError).toBeNull();
    expect(t.store.view([]).lastOkAt).not.toBeNull();
  });

  it('doubles the pause up to a ceiling', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(backoffMs(30)).toBe(BRIDGE_RETRY_MAX_MS);
  });

  it('puts the court\'s refusals into words, never the key', () => {
    expect(refusalMessage(401, '{"error":"bad-key"}')).toMatch(/key/);
    expect(refusalMessage(400, '{"error":"unknown-contract","reasons":["x"]}')).toMatch(/version/);
    expect(refusalMessage(400, '{"error":"bad-report","reasons":["a","b"]}')).toContain('a; b');
    expect(refusalMessage(502, '<html>')).toBe('The court answered with status 502.');
  });

  it('names an untrusted certificate for what it is', async () => {
    const t = await build();
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    // The report the owner's change started finishes first, so it cannot overwrite the failure below.
    await flush();
    const failing = new BridgeReporter({
      store: t.store,
      sources: () => [{ pathKey: 'c:/dev/kingdom', name: 'k', sensitive: false, snapshot: kingdomSnapshot() }],
      transport: async () => {
        throw new Error('net::ERR_CERT_AUTHORITY_INVALID');
      },
      now: t.now,
      timers: t.timers,
    });
    await failing.report('interval');
    expect(t.store.view([]).lastError).toMatch(/certificate is not trusted/);
    failing.dispose();
  });
});

describe('the key (AC2)', () => {
  it('is kept sealed, never as plain text on disk, and never in the view or in an error', async () => {
    const t = await build([{ status: 401, body: '{"error":"bad-key"}' }]);
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.advance(0);
    const file = readFileSync(join(t.dir, 'bridge.json'), 'utf8');
    expect(file).not.toContain(KEY);
    expect(file).toContain('sealedKey');
    const view = JSON.stringify(t.store.view([{ key: 'c:/dev/kingdom', name: 'k' }]));
    expect(view).not.toContain(KEY);
    expect(view).toContain('"hasKey":true');
    expect(t.store.view([]).lastError ?? '').not.toContain(KEY);
    // It survives a restart, and can be forgotten.
    const again = new BridgeStore(t.dir, protection());
    expect(again.connection()).toEqual({ origin: ORIGIN, key: KEY });
    again.change({ key: null });
    expect(again.connection()).toBeNull();
  });

  it('is refused when the system has no protected storage', async () => {
    const t = await build([], { protect: false });
    const outcome = t.store.change({ key: KEY });
    expect(outcome.ok).toBe(false);
    expect(t.store.view([]).hasKey).toBe(false);
    expect(existsSync(join(t.dir, 'bridge.json'))).toBe(false);
  });

  it('refuses a pasted line that is no key and an address that is no origin', async () => {
    const t = await build();
    expect(t.store.change({ key: 'two words' }).ok).toBe(false);
    expect(t.store.change({ address: 'https://kingdom.lan/some/path' }).ok).toBe(false);
    expect(t.store.view([]).address).toBe('');
  });
});

describe('the key stays with its address', () => {
  it('a new address forgets the key and switches the bridge off; a key with a control character is refused', async () => {
    const t = await build();
    t.connect();
    t.store.change({ address: 'https://other.example' });
    const view = t.store.view([]);
    expect([view.hasKey, view.enabled, view.address]).toEqual([false, false, 'https://other.example']);
    expect(t.store.change({ key: 'bad\u00e9key' }).ok).toBe(false);
    expect(t.store.change({ address: 'https://third.example', key: KEY }).ok).toBe(true);
    expect(t.store.view([]).hasKey).toBe(true);
  });

  it('keeps a reported project\'s key when a namesake is ticked later', async () => {
    const t = await build();
    t.setSources([
      { pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: kingdomSnapshot() },
      { pathKey: 'c:/dev/other', name: 'tt kingdom', sensitive: false, snapshot: notesSnapshot() },
    ]);
    t.connect();
    t.store.mark('c:/dev/kingdom', { ticked: true });
    await t.advance(0);
    const first = t.sent().at(-1)!.projects[0]!.key;
    t.store.mark('c:/dev/other', { ticked: true });
    await t.advance(0);
    expect(t.sent().at(-1)!.projects.map((p) => p.key)).toContain(first);
  });
});

describe('court answer size cap', () => {
  const answer = (length: string | null, body: string) => ({ headers: { get: () => length }, text: async () => body });
  it('reads a normal answer', async () => {
    expect(await readCappedText(answer('2', '{}'))).toBe('{}');
  });
  it('refuses an answer that announces or holds more than the cap', async () => {
    await expect(readCappedText(answer(String(COURT_RESPONSE_MAX_BYTES + 1), '{}'))).rejects.toThrow();
    await expect(readCappedText(answer(null, 'x'.repeat(COURT_RESPONSE_MAX_BYTES + 1)))).rejects.toThrow();
  });
});
