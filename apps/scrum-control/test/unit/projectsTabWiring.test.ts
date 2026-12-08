/**
 * The shell of the main window: the rail with its five views, the data provider that feeds
 * them, and the rule that the renderer calls no API method the contract has dropped. vitest runs
 * without a render harness here, so this pins the wiring by source, the way
 * `showInMainWindow.test.ts` does.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../../src', import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1');

function source(relative: string): string {
  return readFileSync(join(SRC, relative), 'utf8');
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('main window shell wiring', () => {
  it('the views are the five of the contract, and the rail names the working ones, Statistics and Settings', () => {
    expect(source('shared/ipc.ts')).toContain("export type MainTab = 'inbox' | 'active' | 'projects' | 'stats' | 'settings'");
    const data = source('renderer/data.tsx');
    expect(data).toContain("['inbox', 'active', 'projects', 'stats', 'settings']");
    const rail = source('renderer/components/shell/Rail.tsx');
    for (const view of ['inbox', 'active', 'projects', 'stats', 'settings']) expect(rail).toContain(`view: '${view}'`);
    expect(rail).toContain('navigate({ tab: entry.view })');
  });

  it('every view exists and is rendered by the shell, which lands on Active by default', () => {
    const app = source('renderer/App.tsx');
    for (const view of ['<InboxView />', '<ActiveView />', '<ProjectsHub />', '<StatsView />', '<SettingsView />']) {
      expect(app).toContain(view);
    }
    expect(app).toContain('<Rail />');
    expect(app).toContain('<TitleBar />');
    expect(source('renderer/data.tsx')).toContain(": 'active'");
  });

  it('Ctrl+1 to Ctrl+5 switch views and the choice is remembered', () => {
    const app = source('renderer/App.tsx');
    expect(app).toContain("'1': 'inbox'");
    expect(app).toContain("'4': 'stats'");
    expect(app).toContain("'5': 'settings'");
    expect(app).toContain('event.ctrlKey');
    expect(source('renderer/data.tsx')).toContain("'scrum-control.view'");
  });

  it('the data provider is the one place that subscribes to main', () => {
    const data = source('renderer/data.tsx');
    for (const call of [
      'api.getProjects()',
      'api.onProjectsChanged',
      'api.getRepository()',
      'api.onRepositoryChanged',
      'api.refreshRepository()',
      'api.getInboxLater()',
      'api.onInboxLaterChanged',
      'api.getFavourites()',
      'api.onFavouritesChanged',
      'api.setFavourite(',
      'api.getActivity()',
      'api.onActivityChanged',
      'api.refreshActivity()',
      'api.getWindowState()',
      'api.onWindowStateChanged',
      'api.onUpdateStatusChanged',
      'api.onNavigate',
    ]) {
      expect(data).toContain(call);
    }
    for (const file of files(join(SRC, 'renderer')).filter((path) => /\.tsx?$/.test(path))) {
      if (file.endsWith('data.tsx')) continue;
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(
        /api\.(onProjectsChanged|onRepositoryChanged|onInboxLaterChanged|onNavigate|onWindowStateChanged|onFavouritesChanged|onActivityChanged|getActivity|getFavourites|setFavourite)/,
      );
    }
  });

  it('the Statistics view and the hub read the session logs through the data provider', () => {
    const stats = source('renderer/components/StatsView.tsx');
    expect(stats).toContain('useAppData()');
    expect(stats).toContain('activity');
    const hub = source('renderer/components/repo/ProjectsHub.tsx');
    expect(hub).toContain('lastActivityByProject(activity)');
    expect(hub).toContain('setFavourite(project.key, !project.isFavourite)');
  });

  it('the Active view and the Inbox read the projects from the data provider, not from main', () => {
    const active = source('renderer/components/ActiveView.tsx');
    expect(active).toContain('useAppData()');
    expect(active).not.toContain('api.getProjects');
    const inbox = source('renderer/components/InboxView.tsx');
    expect(inbox).toContain('useAppData()');
    expect(inbox).toContain('cardSources(projects, repo)');
  });

  it('the title bar drives the window, and the glyph follows the maximized state', () => {
    const bar = source('renderer/components/shell/TitleBar.tsx');
    for (const call of ['api.windowMinimize()', 'api.windowToggleMaximize()', 'api.windowClose()', 'api.refresh()']) {
      expect(bar).toContain(call);
    }
    expect(bar).toContain("windowState.maximized ? 'restore' : 'maximize'");
    const css = source('renderer/shell.css');
    expect(css).toContain('-webkit-app-region: drag');
    expect(css).toContain('-webkit-app-region: no-drag');
  });

  it('settings offers a toggle for every scrum notification kind, WSL and the roots - and no unhide', () => {
    // The view holds the state and the layout; the sections live in components/settings/.
    const settings = [
      'renderer/components/SettingsView.tsx',
      ...readdirSync(join(SRC, 'renderer/components/settings')).map((name) => `renderer/components/settings/${name}`),
    ]
      .map(source)
      .join('\n');
    expect(settings).toContain('SCRUM_NOTIFICATION_KINDS.map');
    expect(settings).toContain('scrumNotifications');
    expect(settings).toContain('wsl: { ...settings.wsl');
    expect(settings).not.toContain('unhideProject');
    expect(settings).toContain('api.getHostRoots()');
  });

  it('no file in the renderer calls an API method the contract has dropped', () => {
    const dropped = [
      'getState',
      'onStateChanged',
      'getHistory',
      'getDetail',
      'dismiss',
      'dismissAll',
      'setSessionMuted',
      'reindexHistory',
      'revealPath',
      'openMainWindow',
      'openSessionDetail',
      'closeDetailWindow',
      'closePopover',
      'onHistoryChanged',
      'onDetailTarget',
      'setPopoverHeight',
      'getPopoverPinned',
      'setPopoverPinned',
    ];
    const pattern = new RegExp(`\\bapi\\.(${dropped.join('|')})\\b`);
    for (const file of files(join(SRC, 'renderer')).filter((path) => /\.tsx?$/.test(path))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(pattern);
    }
  });

  it('the old surfaces are gone', () => {
    for (const gone of ['popover.html', 'popover.tsx', 'detail.html', 'detail.tsx', 'components/popover']) {
      expect(() => statSync(join(SRC, 'renderer', gone)), gone).toThrow();
    }
  });
});
