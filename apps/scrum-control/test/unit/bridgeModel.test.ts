import { describe, expect, it } from 'vitest';
import type { BridgeView } from '../../src/shared/ipc.ts';
import { bridgeOn, kingdomChip, kingdomMark, kingdomStatus } from '../../src/renderer/lib/bridgeModel.ts';

const view = (over: Partial<BridgeView> = {}): BridgeView => ({
  address: 'https://kingdom.example:8420',
  enabled: true,
  hasKey: true,
  canKeepKey: true,
  lastOkAt: null,
  lastError: null,
  projects: [
    { key: 'a', name: 'A', ticked: true, sensitive: false },
    { key: 'b', name: 'B', ticked: false, sensitive: false },
    { key: 'c', name: 'C', ticked: true, sensitive: true },
  ],
  ideas: { lastAt: null, arrived: 0, error: null, problems: [] },
  ...over,
});

describe('bridgeModel', () => {
  it('shows nothing unless the bridge has an address and a key and is switched on', () => {
    expect(bridgeOn(null)).toBe(false);
    expect(kingdomMark(view({ enabled: false }), 'a')).toBeNull();
    expect(kingdomMark(view({ address: '' }), 'a')).toBeNull();
    expect(kingdomMark(view({ hasKey: false }), 'a')).toBeNull();
    expect(kingdomMark(view(), 'a')).toEqual({ ticked: true, sensitive: false, lastOkAt: null, lastError: null });
  });

  it('knows nothing of a project the bridge could not report', () => {
    expect(kingdomMark(view(), 'plain-folder')).toBeNull();
  });

  it('gives a chip only to a ticked project', () => {
    expect(kingdomChip(kingdomMark(view(), 'b'))).toBeNull();
    expect(kingdomChip(kingdomMark(view(), 'a'))).toMatchObject({ text: 'kingdom' });
    expect(kingdomChip(kingdomMark(view(), 'c'))).toMatchObject({ text: 'kingdom - sensitive' });
  });

  it('says in the head whether the project goes out, and when the last report arrived', () => {
    const now = Date.UTC(2026, 11, 11, 12, 0, 0);
    const at = (over: Partial<BridgeView>, key: string) => {
      const mark = kingdomMark(view(over), key);
      if (mark === null) throw new Error('no mark');
      return kingdomStatus(mark, now);
    };
    expect(at({}, 'b')).toMatchObject({ text: 'kingdom - not reported', tone: 'muted' });
    expect(at({}, 'a')).toMatchObject({ text: 'kingdom - waiting', lastReport: null });
    expect(at({ lastOkAt: now - 120_000 }, 'a')).toMatchObject({ text: 'kingdom - 2m ago', tone: 'ok' });
    expect(at({ lastOkAt: now - 120_000 }, 'c').text).toBe('kingdom - 2m ago - sensitive');
    expect(at({ lastOkAt: now - 120_000 }, 'a').lastReport).not.toBeNull();
    expect(at({ lastOkAt: now, lastError: 'The kingdom refused the key.' }, 'a')).toMatchObject({
      text: 'kingdom - failing',
      tone: 'bad',
      error: 'The kingdom refused the key.',
    });
  });
});
