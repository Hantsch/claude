import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_REPOSITORY_ROOTS,
  SETTINGS_SCHEMA_VERSION,
  mergeSettings,
} from '../../src/core/model/settings.ts';

describe('settings schema v3', () => {
  it('is version 3', () => {
    expect(SETTINGS_SCHEMA_VERSION).toBe(3);
    expect(mergeSettings({}).schemaVersion).toBe(3);
  });

  it('turns the self-update check on by default', () => {
    expect(DEFAULT_SETTINGS.updates.enabled).toBe(true);
    expect(mergeSettings({}).updates.enabled).toBe(true);
  });

  it('drops a stored updates.enabled false of a v2 file: it was the old default', () => {
    const merged = mergeSettings({ schemaVersion: 2, updates: { enabled: false } });
    expect(merged.updates.enabled).toBe(true);
    expect(merged.schemaVersion).toBe(3);
  });

  it('keeps an explicit true of a v2 file', () => {
    expect(mergeSettings({ schemaVersion: 2, updates: { enabled: true } }).updates.enabled).toBe(true);
  });

  it('keeps a false in a v3 file: that one is a choice', () => {
    expect(mergeSettings({ schemaVersion: 3, updates: { enabled: false } }).updates.enabled).toBe(false);
  });

  it('runs both steps on a v1 file', () => {
    const merged = mergeSettings({
      thresholds: { perToolWorkMs: { Agent: 180_000 } },
      updates: { enabled: false },
    });
    expect(merged.thresholds.perToolWorkMs.Agent).toBe(DEFAULT_SETTINGS.thresholds.perToolWorkMs.Agent);
    expect(merged.updates.enabled).toBe(true);
    expect(merged.schemaVersion).toBe(3);
  });

  it('runs only the v3 step on a v2 file', () => {
    const merged = mergeSettings({
      schemaVersion: 2,
      thresholds: { perToolWorkMs: { Agent: 180_000 } },
      updates: { enabled: false },
    });
    expect(merged.thresholds.perToolWorkMs.Agent).toBe(180_000);
    expect(merged.updates.enabled).toBe(true);
  });

  it('ignores a stored popoverPinned', () => {
    const merged = mergeSettings({ ui: { popoverPinned: true, autostart: true } });
    expect(merged.ui).not.toHaveProperty('popoverPinned');
    expect(merged.ui.autostart).toBe(true);
    expect(DEFAULT_SETTINGS.ui).not.toHaveProperty('popoverPinned');
  });
});

describe('repositories.roots', () => {
  const roots = (value: unknown) => mergeSettings({ repositories: { roots: value } }).repositories.roots;

  it('defaults to no roots, and a fresh object each time', () => {
    expect(mergeSettings({}).repositories).toEqual({ roots: [] });
    mergeSettings({}).repositories.roots.push('x');
    expect(DEFAULT_SETTINGS.repositories.roots).toEqual([]);
  });

  it('trims, drops empties and non-strings, and removes trailing separators', () => {
    expect(roots(['  C:\\dev\\ ', '', '   ', 42, null, { a: 1 }, 'D:/work//'])).toEqual(['C:\\dev', 'D:/work']);
  });

  it('deduplicates case-insensitively and across separators, keeping the first spelling', () => {
    expect(roots(['C:\\Dev\\Projects', 'c:/dev/projects/', 'C:\\DEV\\PROJECTS', 'D:\\other'])).toEqual([
      'C:\\Dev\\Projects',
      'D:\\other',
    ]);
  });

  it('caps the list at 20', () => {
    const many = Array.from({ length: 30 }, (_, i) => `C:\\dev\\p${i}`);
    const merged = roots(many);
    expect(MAX_REPOSITORY_ROOTS).toBe(20);
    expect(merged).toHaveLength(20);
    expect(merged[19]).toBe('C:\\dev\\p19');
  });

  it('falls back to no roots when the value is not a list', () => {
    expect(roots('C:\\dev')).toEqual([]);
    expect(mergeSettings({ repositories: 'x' }).repositories.roots).toEqual([]);
  });
});
