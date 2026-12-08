import { describe, expect, it } from 'vitest';
import { surfaceToShow } from '../../src/main/surface.ts';

describe('surfaceToShow', () => {
  it('reads the view from the --show flag', () => {
    for (const view of ['inbox', 'active', 'projects', 'stats', 'settings']) {
      expect(surfaceToShow(['app.exe', '--show', view], null)).toBe(view);
    }
    expect(surfaceToShow(['app.exe', '--show', 'ACTIVE'], null)).toBe('active');
  });

  it('reads it from CC_SHOW_WINDOW, which wins over the flag', () => {
    expect(surfaceToShow(['--show', 'inbox'], ' Settings ')).toBe('settings');
  });

  it('is null (the renderer default) for 1, true, retired views, a bare flag and no flag', () => {
    expect(surfaceToShow([], '1')).toBeNull();
    expect(surfaceToShow([], 'true')).toBeNull();
    expect(surfaceToShow([], 'sessions')).toBeNull();
    expect(surfaceToShow(['--show'], null)).toBeNull();
    expect(surfaceToShow(['--show', 'popover'], null)).toBeNull();
    expect(surfaceToShow(['app.exe'], null)).toBeNull();
    expect(surfaceToShow(['app.exe'], '')).toBeNull();
  });
});
