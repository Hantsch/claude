/**
 * The Inbox tab is the main window's first one, the Projects tab the one it opens on. vitest
 * runs without a render harness here, so this pins the wiring by source, the way
 * `showInMainWindow.test.ts` does: the main-process side (`MainTab`, the default,
 * `--show projects`) and the renderer side.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function source(relative: string): string {
  return readFileSync(
    new URL(`../../src/${relative}`, import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1'),
    'utf8',
  );
}

describe('Projects tab wiring', () => {
  it('the main process knows the tab and opens it by default', () => {
    expect(source('main/windows.ts')).toContain("export type MainTab = 'inbox' | 'projects' | 'sessions' | 'history' | 'settings'");
    expect(source('main/windows.ts')).toContain("openMain(tab: MainTab = 'projects'");
  });

  it('--show accepts every tab and falls back to Projects', () => {
    const index = source('main/index.ts');
    expect(index).toContain("['inbox', 'projects', 'sessions', 'history', 'settings', 'popover']");
    expect(index).not.toMatch(/return 'sessions';/);
  });

  it('the renderer lists Inbox first, lands on Projects by default and renders both views', () => {
    const app = source('renderer/App.tsx');
    expect(app).toContain("const TABS: readonly MainTab[] = ['inbox', 'projects', 'sessions', 'history', 'settings']");
    expect(app).toContain("?? 'projects'");
    expect(app).toContain('<ProjectsView />');
    expect(app).toContain('<InboxView');
  });

  it('the inbox counts stand in the tab bar on every tab', () => {
    const app = source('renderer/App.tsx');
    // Outside the `tab === 'inbox'` branch: the open count and the cards that hold work.
    expect(app).toContain('ib-count');
    expect(app).toContain('ib-holdcount');
    expect(app).toContain('api.getInboxLater()');
    expect(app).toContain('api.onInboxLaterChanged');
  });

  it('the view asks once on mount and then follows the push', () => {
    const view = source('renderer/components/ProjectsView.tsx');
    expect(view).toContain('api.getProjects()');
    expect(view).toContain('api.onProjectsChanged');
  });

  it('settings offers a toggle for every scrum notification kind, WSL and the roots - and no unhide', () => {
    const settings = source('renderer/components/SettingsView.tsx');
    expect(settings).toContain('SCRUM_NOTIFICATION_KINDS.map');
    expect(settings).toContain('scrumNotifications');
    expect(settings).toContain('wsl: { ...settings.wsl');
    expect(settings).not.toContain('unhideProject');
    expect(settings).toContain('api.getHostRoots()');
  });
});
