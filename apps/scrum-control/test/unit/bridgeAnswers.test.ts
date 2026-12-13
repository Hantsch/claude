/**
 * The King's answers to a plan's questions: the pure reading of the court's answer, and the
 * reporter's round (fetch, write into the card, confirm) against a fake court and a real folder.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { answersConfirmUrl } from '../../src/core/bridge/address.ts';
import { readAnswers } from '../../src/core/bridge/answers.ts';
import { BRIDGE_ANSWERS_CONFIRM_PATH, BRIDGE_IDEAS_PATH, BRIDGE_LIMITS, checkBridgeAnswerConfirm } from '../../src/core/bridge/contract.ts';
import type { BridgeSource } from '../../src/core/bridge/report.ts';
import { BridgeReporter, type BridgeTimers, type CourtTransport } from '../../src/main/bridge.ts';
import { BridgeStore, type KeyProtection } from '../../src/main/bridgeStore.ts';
import { answerFromCourt } from '../../src/main/cards.ts';
import { kingdomSnapshot } from '../fixtures/bridge/snapshots.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const example = (name: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(`../fixtures/bridge/${name}`, import.meta.url), 'utf8'));
const KEY = 'bk_live_0123456789abcdef';
const ORIGIN = 'https://kingdom.lan:8420';
const PROJECT_KEY = 'tt-kingdom';
const ANSWER = { project: PROJECT_KEY, idea: 'idee-9', card: 'A3', text: 'Basilikum, Thymian und Schnittlauch.' };
const CARD = ['---', 'id: A3', 'kind: decide', 'status: open', 'story: none', 'sprint: none', 'holds: none', 'assumed: none', 'created: 2026-12-10', '---', '', '# Which herbs?', '', '## Context', '', 'x', '', '## Task', '', '1. **Basil**: a', '', '## Evidence', '', 'none', '', '## Answer', ''].join('\n');

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

describe("reading the court's answers", () => {
  it('takes the example answer, and drops what does not fit, the first per project and card winning', () => {
    expect(readAnswers(example('ideas-response-answers.json'))).toEqual({ answers: [{ project: 'kingdom', idea: 'idee-9', card: 'A3', text: 'Basilikum, Thymian und Schnittlauch.' }], dropped: 0 });
    expect(readAnswers({ ideas: [] })).toEqual({ answers: [], dropped: 0 });
    const read = readAnswers({
      answers: [
        ANSWER,
        { ...ANSWER, text: 'second' },
        { ...ANSWER, card: '../A3' },
        { ...ANSWER, card: 'A3x' },
        { ...ANSWER, card: 'A4', text: 'x'.repeat(BRIDGE_LIMITS.answer + 1) },
        { ...ANSWER, card: 'A5', text: '  ' },
        { ...ANSWER, card: 'A6', project: 7 },
        'nonsense',
        { ...ANSWER, card: 'A7', text: 'x'.repeat(BRIDGE_LIMITS.answer) },
      ],
    });
    expect(read.answers.map((a) => [a.card, a.text.length])).toEqual([['A3', ANSWER.text.length], ['A7', BRIDGE_LIMITS.answer]]);
    expect(read.dropped).toBe(7);
    expect(checkBridgeAnswerConfirm(example('answers-confirm.json')).ok).toBe(true);
    expect(answersConfirmUrl(ORIGIN)).toBe(`${ORIGIN}${BRIDGE_ANSWERS_CONFIRM_PATH}`);
  });
});

const protection: KeyProtection = {
  available: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join('')).toString('base64'),
  decrypt: (sealed) => [...Buffer.from(sealed, 'base64').toString()].reverse().join(''),
};

async function court(options: { answers: Record<string, unknown>[]; cards?: Record<string, string>; confirmStatus?: () => number }) {
  const root = await makeTempDir('sc-answers-');
  const asks = join(root, 'docs', 'asks');
  await mkdir(asks, { recursive: true });
  for (const [name, text] of Object.entries(options.cards ?? { 'A3-herbs.md': CARD })) await writeFile(join(asks, name), text);
  const calls: { url: string; body: string }[] = [];
  const transport: CourtTransport = async (url, init) => {
    calls.push({ url, body: init.body ?? '' });
    if (url.endsWith(BRIDGE_IDEAS_PATH)) return { status: 200, text: async () => JSON.stringify({ ideas: [], answers: options.answers }) };
    if (url.endsWith(BRIDGE_ANSWERS_CONFIRM_PATH)) {
      const status = options.confirmStatus?.() ?? 200;
      return { status, text: async () => (status === 200 ? '{}' : '{"error":"unknown-answer"}') };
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
  const store = new BridgeStore(await makeTempDir('sc-answers-store-'), protection);
  const read: BridgeSource[] = [{ pathKey: 'c:/dev/kingdom', name: 'T&T Kingdom', sensitive: false, snapshot: { ...kingdomSnapshot(), asksFolder: 'docs/asks' } }];
  const rescanned: string[] = [];
  const reporter = new BridgeReporter({
    store,
    sources: () => read,
    transport,
    now: () => clock,
    timers: fake,
    intake: {
      write: async () => ({ ok: false, reason: 'unknown-intake', message: 'none' }),
      answer: answerFromCourt,
      locate: (pathKey) => (pathKey === 'c:/dev/kingdom' ? root : null),
      written: (path) => rescanned.push(path),
    },
  });
  store.change({ address: ORIGIN, key: KEY, enabled: true });
  store.mark('c:/dev/kingdom', { ticked: true });
  await flush();
  return {
    asks,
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
    confirms: () => calls.filter((call) => call.url.endsWith(BRIDGE_ANSWERS_CONFIRM_PATH)).map((call) => JSON.parse(call.body) as unknown),
  };
}

describe("writing the King's answers into their cards", () => {
  it('writes each answer of a ticked project into its card and confirms it', async () => {
    const t = await court({ answers: [ANSWER, { ...ANSWER, project: 'somewhere-else', card: 'A4' }] });
    await t.reporter.fetchNow();
    expect(await readFile(join(t.asks, 'A3-herbs.md'), 'utf8')).toBe(CARD.replace('status: open', 'status: answered') + `\n${ANSWER.text}\n`);
    expect(t.confirms()).toEqual([{ project: PROJECT_KEY, card: 'A3' }]);
    expect(t.rescanned).toHaveLength(1);
    t.reporter.dispose();
  });

  it('confirms an answer whose card is answered already, and writes nothing', async () => {
    const answered = CARD.replace('status: open', 'status: answered') + '\nCSV\n';
    const t = await court({ answers: [ANSWER], cards: { 'A3-herbs.md': answered } });
    await t.reporter.fetchNow();
    expect(await readFile(join(t.asks, 'A3-herbs.md'), 'utf8')).toBe(answered);
    expect(t.confirms()).toHaveLength(1);
    expect(t.rescanned).toEqual([]);
    t.reporter.dispose();
  });

  it('tries a failed confirmation again and never writes twice', async () => {
    let attempts = 0;
    const t = await court({ answers: [ANSWER], confirmStatus: () => (++attempts === 1 ? 503 : 200) });
    await t.reporter.fetchNow();
    const written = await readFile(join(t.asks, 'A3-herbs.md'), 'utf8');
    expect(written).toMatch(/status: answered/);
    expect(t.confirms()).toHaveLength(1);
    await t.advance(60_000);
    await vi.waitFor(() => expect(t.confirms()).toHaveLength(2));
    await vi.waitFor(() => expect(t.timers).toEqual([]));
    expect(await readFile(join(t.asks, 'A3-herbs.md'), 'utf8')).toBe(written);
    expect(t.rescanned).toHaveLength(1);
    t.reporter.dispose();
  });

  it('an answer for an unknown card is neither written nor confirmed and names why', async () => {
    const t = await court({ answers: [{ ...ANSWER, card: 'A99' }] });
    await t.reporter.fetchNow();
    expect(await readFile(join(t.asks, 'A3-herbs.md'), 'utf8')).toBe(CARD);
    expect(t.confirms()).toEqual([]);
    const { problems } = t.store.view([]).ideas;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ project: 'T&T Kingdom' });
    expect(problems[0]!.reason).toMatch(/A99.*not a card of this project/);
    t.reporter.dispose();
  });
});
