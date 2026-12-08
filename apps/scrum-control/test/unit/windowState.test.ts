import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  loadWindowState,
  MAIN_WINDOW_DEFAULT,
  MAIN_WINDOW_MIN,
  mainWindowOptions,
  restoreWindowState,
  saveWindowState,
} from '../../src/main/windowState.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const second = { x: 1920, y: 0, width: 1280, height: 1024 };

describe('main window geometry', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await makeTempDir('main-win-');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('opens centred at 1280 x 800 with a 980 x 620 minimum when nothing was saved', () => {
    expect(MAIN_WINDOW_DEFAULT).toEqual({ width: 1280, height: 800 });
    expect(MAIN_WINDOW_MIN).toEqual({ width: 980, height: 620 });
    const opts = mainWindowOptions(restoreWindowState(null, [primary], primary));
    expect(opts).toMatchObject({ width: 1280, height: 800, minWidth: 980, minHeight: 620, resizable: true, center: true });
    expect(opts.x).toBeUndefined();
    expect(opts).not.toHaveProperty('maximized');
  });

  it('a restored size is never below the minimum nor larger than the work area', () => {
    const small = restoreWindowState({ x: 10, y: 10, width: 100, height: 50, maximized: false }, [primary], primary);
    expect(small).toMatchObject({ width: MAIN_WINDOW_MIN.width, height: MAIN_WINDOW_MIN.height });
    const big = restoreWindowState({ x: 0, y: 0, width: 5000, height: 4000, maximized: false }, [primary], primary);
    expect(big).toMatchObject({ width: 1920, height: 1040 });
  });

  it('saved bounds and the maximized flag survive a save and load', () => {
    const state = { x: 40, y: 50, width: 1100, height: 700, maximized: true };
    saveWindowState(dir, state);
    expect(loadWindowState(dir)).toEqual(state);
    expect(restoreWindowState(loadWindowState(dir), [primary], primary)).toEqual(state);
  });

  it('lands on the display it overlaps most, on any display that is still there', () => {
    const r = restoreWindowState({ x: 2000, y: 100, width: 1000, height: 700, maximized: false }, [primary, second], primary);
    expect(r).toEqual({ x: 2000, y: 100, width: 1000, height: 700, maximized: false });
  });

  it('a position on a disconnected display is dropped, the size kept, so the window is centred', () => {
    const r = restoreWindowState({ x: 3000, y: 100, width: 1100, height: 700, maximized: true }, [primary], primary);
    expect(r).toEqual({ width: 1100, height: 700, maximized: true });
    expect(mainWindowOptions(r).center).toBe(true);
  });

  it('garbage or an unreadable file counts as no saved state', () => {
    const none = { ...MAIN_WINDOW_DEFAULT, maximized: false };
    expect(restoreWindowState({ x: NaN, y: 0, width: 800, height: 600, maximized: false }, [primary], primary)).toEqual(none);
    expect(restoreWindowState({ x: 0, y: 0, width: -5, height: 600, maximized: false }, [primary], primary)).toEqual(none);
    expect(loadWindowState(dir)).toBeNull();
    writeFileSync(join(dir, 'main-window.json'), '{not json');
    expect(loadWindowState(dir)).toBeNull();
  });

  it('a file without the maximized flag loads as not maximized', () => {
    writeFileSync(join(dir, 'main-window.json'), JSON.stringify({ x: 1, y: 2, width: 1000, height: 700 }));
    expect(loadWindowState(dir)).toEqual({ x: 1, y: 2, width: 1000, height: 700, maximized: false });
  });
});
