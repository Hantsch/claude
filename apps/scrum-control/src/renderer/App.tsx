/**
 * The window's frame: the rail, the title bar and the current view. No business logic - what
 * each view shows comes from `useAppData()` (data.tsx), and the views own their own screens.
 * Ctrl+1..5 switch views.
 */

import { useEffect } from 'react';
import type { MainTab } from '../shared/ipc.ts';
import { ActiveView } from './components/ActiveView.tsx';
import { InboxView } from './components/InboxView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { StatsView } from './components/StatsView.tsx';
import { ProjectsHub } from './components/repo/ProjectsHub.tsx';
import { Rail } from './components/shell/Rail.tsx';
import { TitleBar } from './components/shell/TitleBar.tsx';
import { useAppData } from './data.tsx';
import { hasAppModifier, isMac } from './lib/platform.ts';

/** The views in Ctrl+1..5 order. */
const VIEW_BY_KEY: Record<string, MainTab> = {
  '1': 'inbox',
  '2': 'active',
  '3': 'projects',
  '4': 'stats',
  '5': 'settings',
};

export function App(): React.JSX.Element {
  const { view, navigate, windowState } = useAppData();

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!hasAppModifier(event) || event.altKey || event.shiftKey) return;
      const tab = VIEW_BY_KEY[event.key];
      if (tab === undefined) return;
      event.preventDefault();
      navigate({ tab });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className={`app${windowState.focused ? '' : ' unfocused'}${isMac ? ' mac' : ''}`}>
      <Rail />
      <div className="main">
        <TitleBar />
        <main className="main-body">
          {view === 'inbox' && <InboxView />}
          {view === 'active' && <ActiveView />}
          {view === 'projects' && <ProjectsHub />}
          {view === 'stats' && <StatsView />}
          {view === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
