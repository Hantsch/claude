/**
 * The navigation rail: brand, the three working views with their counts, Statistics, and at the
 * foot the update pill, Settings and the version. Dark in both colour schemes. A drag region (the window
 * is frameless); every button opts out of dragging in shell.css.
 */

import { useMemo } from 'react';
import type { MainTab } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { cardSources, inboxCounts, inboxItems, inboxLists } from '../../lib/inboxModel.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { APP_MODIFIER } from '../../lib/platform.ts';

/** The mark: the sprint cycle around three board columns, the last one green. */
export function BrandMark({ size = 30 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <defs>
        <linearGradient id="rail-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4C8DFF" />
          <stop offset="1" stopColor="#1B3FD8" />
        </linearGradient>
      </defs>
      <rect x="12" y="12" width="232" height="232" rx="56" fill="url(#rail-mark-bg)" />
      <path
        d="M64 75a83 83 0 0 1 128 0l-18 15a59 59 0 0 0-92 0Zm128 106a83 83 0 0 1-128 0l18-15a59 59 0 0 0 92 0Z"
        fill="#fff"
      />
      <rect x="62" y="101" width="32" height="53" rx="8" fill="#fff" />
      <rect x="112" y="101" width="32" height="53" rx="8" fill="#fff" />
      <rect x="162" y="101" width="32" height="53" rx="8" fill="#3DE08A" />
    </svg>
  );
}

interface Item {
  view: MainTab;
  label: string;
  icon: IconName;
  /** The Ctrl+n that opens it. */
  key: string;
}

const ITEMS: readonly Item[] = [
  { view: 'inbox', label: 'Inbox', icon: 'inbox', key: '1' },
  { view: 'active', label: 'Active', icon: 'pulse', key: '2' },
  { view: 'projects', label: 'Projects', icon: 'grid', key: '3' },
  { view: 'stats', label: 'Statistics', icon: 'chart', key: '4' },
];
const SETTINGS: Item = { view: 'settings', label: 'Settings', icon: 'gear', key: '5' };

export function Rail(): React.JSX.Element {
  const { projects, repo, later, now, view, navigate, update, version } = useAppData();

  const counts = useMemo(
    () => inboxCounts(inboxLists(inboxItems(cardSources(projects, repo), later, now))),
    [projects, repo, later, now],
  );
  const attention = projects.filter((project) => project.needsAttention).length;
  const known = new Set([...projects.map((project) => project.key), ...repo.projects.map((project) => project.key)]).size;

  const item = (entry: Item, count: React.ReactNode): React.JSX.Element => (
    <button
      key={entry.view}
      type="button"
      className={`rail-item${view === entry.view ? ' current' : ''}`}
      aria-current={view === entry.view ? 'page' : undefined}
      title={`${entry.label} (${APP_MODIFIER}+${entry.key})`}
      onClick={() => navigate({ tab: entry.view })}
    >
      <Icon name={entry.icon} size={20} />
      <span className="rail-label">{entry.label}</span>
      {count}
    </button>
  );

  const downloading = update?.phase === 'downloading';
  const ready = update?.phase === 'ready';

  return (
    <nav className="rail" aria-label="Views">
      <div className="rail-brand">
        <BrandMark />
        <span className="rail-word">
          Scrum <b>Control</b>
        </span>
      </div>

      <div className="rail-nav">
        {item(
          ITEMS[0]!,
          <span
            className={`rail-pill${counts.holding > 0 ? ' warn' : ''}${counts.open === 0 ? ' zero' : ''}`}
            title={
              counts.holding > 0
                ? `${counts.holding} hold${counts.holding === 1 ? 's' : ''} work`
                : `${counts.open} open card${counts.open === 1 ? '' : 's'}`
            }
          >
            {counts.open}
          </span>,
        )}
        {item(
          ITEMS[1]!,
          <span className="rail-count">
            {attention > 0 && (
              <span
                className="rail-attn"
                title={`${attention} project${attention === 1 ? '' : 's'} need${attention === 1 ? 's' : ''} you`}
              />
            )}
            <span className={`rail-pill${projects.length === 0 ? ' zero' : ''}`} title={`${projects.length} active`}>
              {projects.length}
            </span>
          </span>,
        )}
        {item(
          ITEMS[2]!,
          <span className={`rail-pill${known === 0 ? ' zero' : ''}`} title={`${known} project${known === 1 ? '' : 's'}`}>
            {known}
          </span>,
        )}
        {item(ITEMS[3]!, null)}
      </div>

      <div className="rail-foot">
        {downloading && (
          <div className="rail-update" title="A new version is downloading">
            <Icon name="download" size={14} />
            <span className="ellipsis">
              Downloading update
              {update?.downloadPercent === null || update?.downloadPercent === undefined
                ? ''
                : ` ${Math.round(update.downloadPercent)}%`}
            </span>
          </div>
        )}
        {ready && (
          <button
            type="button"
            className="rail-update ready"
            title={`Install ${update?.readyVersion ?? 'the new version'} and restart`}
            onClick={() => void api.installUpdate()}
          >
            <Icon name="refresh" size={14} />
            <span className="ellipsis">Update ready - restart</span>
          </button>
        )}
        {item(SETTINGS, null)}
        <div className="rail-version" title={version === '' ? undefined : `Scrum Control ${version}`}>
          {version === '' ? '' : `v${version}`}
        </div>
      </div>
    </nav>
  );
}
