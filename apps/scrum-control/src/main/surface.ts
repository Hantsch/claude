/** The `--show <view>` flag and `CC_SHOW_WINDOW`: which view the window opens on. No Electron import. */

import type { MainTab } from '../shared/ipc.ts';

const VIEWS: readonly string[] = ['inbox', 'active', 'projects', 'stats', 'settings'];

/**
 * The view to open on, or null for the renderer's own default (the view used last). The window
 * is shown either way. The environment wins over the flag; `1`, `true` and anything that is not a
 * view mean "no particular view".
 */
export function surfaceToShow(argv: readonly string[], envValue: string | null): MainTab | null {
  const fromEnv = envValue?.trim().toLowerCase();
  if (fromEnv && VIEWS.includes(fromEnv)) return fromEnv as MainTab;
  if (fromEnv) return null;

  const index = argv.indexOf('--show');
  if (index === -1) return null;
  const value = argv[index + 1]?.toLowerCase();
  return value && VIEWS.includes(value) ? (value as MainTab) : null;
}
