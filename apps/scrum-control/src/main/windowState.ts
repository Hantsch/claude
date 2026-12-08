/**
 * Geometry of the main window: where it was, how big, and whether it was maximized. No runtime
 * electron import: unit-testable in plain Node.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from './atomicJson.ts';

export type Rect = { x: number; y: number; width: number; height: number };
export type SavedWindowState = Rect & { maximized: boolean };

export const MAIN_WINDOW_DEFAULT = { width: 1280, height: 800 };
export const MAIN_WINDOW_MIN = { width: 980, height: 620 };

const FILE = 'main-window.json';

export type RestoredWindow = {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
};

function isValid(b: unknown): b is SavedWindowState {
  if (typeof b !== 'object' || b === null) return false;
  const r = b as Record<string, unknown>;
  return (
    ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) &&
    (r.width as number) > 0 &&
    (r.height as number) > 0
  );
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/**
 * The bounds to open with. The saved position is kept while it still touches a display; otherwise
 * the size is kept and the window is left without a position, which centres it on the primary
 * display. The size never exceeds the display it lands on.
 */
export function restoreWindowState(
  saved: SavedWindowState | null,
  workAreas: Rect[],
  primary: Rect,
): RestoredWindow {
  if (!isValid(saved)) return { ...MAIN_WINDOW_DEFAULT, maximized: false };
  const maximized = saved.maximized === true;
  const hit = workAreas.filter((w) => intersects(saved, w));
  const target = hit.length
    ? hit.reduce((best, w) => (overlapArea(saved, w) > overlapArea(saved, best) ? w : best))
    : primary;
  const width = Math.round(clamp(saved.width, MAIN_WINDOW_MIN.width, target.width));
  const height = Math.round(clamp(saved.height, MAIN_WINDOW_MIN.height, target.height));
  if (!hit.length) return { width, height, maximized };
  return { x: Math.round(saved.x), y: Math.round(saved.y), width, height, maximized };
}

/** BrowserWindow constructor options for the geometry, minus webPreferences. */
export function mainWindowOptions(restored: RestoredWindow) {
  const { maximized: _maximized, ...bounds } = restored;
  return {
    ...bounds,
    center: bounds.x === undefined,
    resizable: true,
    minWidth: MAIN_WINDOW_MIN.width,
    minHeight: MAIN_WINDOW_MIN.height,
  };
}

export function loadWindowState(userDataDir: string): SavedWindowState | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(userDataDir, FILE), 'utf8'));
    if (!isValid(parsed)) return null;
    return { ...parsed, maximized: (parsed as { maximized?: unknown }).maximized === true };
  } catch {
    return null;
  }
}

export function saveWindowState(userDataDir: string, state: SavedWindowState): void {
  try {
    writeJsonAtomic(join(userDataDir, FILE), state);
  } catch {
    // Remembering the window position is a convenience.
  }
}
