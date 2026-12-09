/**
 * The slim title bar of the frameless window: a drag region with a refresh button and the three
 * window buttons on the right. Double-click on the drag region maximizes (native). On macOS the
 * system draws its own buttons at the left, so the three are left out.
 */

import { useState } from 'react';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { isMac } from '../../lib/platform.ts';
import { Icon } from '../ui/Icon.tsx';

export function TitleBar(): React.JSX.Element {
  const { windowState } = useAppData();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = (): void => {
    if (refreshing) return;
    setRefreshing(true);
    void api.refresh().catch(() => undefined).finally(() => setRefreshing(false));
  };

  return (
    <header className="titlebar">
      <span className="titlebar-drag" />
      <button
        type="button"
        className={`icon-btn titlebar-refresh${refreshing ? ' spin' : ''}`}
        title="Refresh sessions, projects and the repository"
        aria-label="Refresh"
        onClick={refresh}
      >
        <Icon name="refresh" />
      </button>
      {!isMac && (
      <div className="winbtns">
        <button type="button" className="winbtn" title="Minimize" aria-label="Minimize" onClick={() => void api.windowMinimize()}>
          <Icon name="minimize" size={12} strokeWidth={1.4} />
        </button>
        <button
          type="button"
          className="winbtn"
          title={windowState.maximized ? 'Restore' : 'Maximize'}
          aria-label={windowState.maximized ? 'Restore' : 'Maximize'}
          onClick={() => void api.windowToggleMaximize()}
        >
          <Icon name={windowState.maximized ? 'restore' : 'maximize'} size={12} strokeWidth={1.4} />
        </button>
        <button type="button" className="winbtn close" title="Close" aria-label="Close" onClick={() => void api.windowClose()}>
          <Icon name="close" size={12} strokeWidth={1.4} />
        </button>
      </div>
      )}
    </header>
  );
}
