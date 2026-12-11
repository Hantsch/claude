/**
 * Settings: a list of sections on the left, the sections as cards on the right. This file holds
 * the settings state and the layout; each section is a file in `settings/`. Every change is
 * saved at once, with a quiet "Saved" in the header.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, DiagnosticsInfo, HostRootInfo, ShortcutStatus, UpdateStatus } from '../../shared/ipc.ts';
import { api } from '../api.ts';
import '../settings.css';
import { AboutSection } from './settings/AboutSection.tsx';
import { AdvancedSection } from './settings/AdvancedSection.tsx';
import { BridgeSection } from './settings/BridgeSection.tsx';
import { FoldersSection } from './settings/FoldersSection.tsx';
import { GeneralSection } from './settings/GeneralSection.tsx';
import { NotificationsSection } from './settings/NotificationsSection.tsx';
import { SessionsSection } from './settings/SessionsSection.tsx';
import { UpdatesSection } from './settings/UpdatesSection.tsx';
import { Icon } from './ui/Icon.tsx';
import { ViewHeader } from './ui/ViewHeader.tsx';

/** The sections in their order: the id is the anchor (`st-<id>`) and the label the list entry. */
const SECTIONS = [
  { id: 'updates', label: 'Updates' },
  { id: 'general', label: 'General' },
  { id: 'folders', label: 'Project folders' },
  { id: 'bridge', label: 'Court bridge' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'about', label: 'About and diagnostics' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

/** How far below the top of the scroller a section counts as "the one in view". */
const SPY_OFFSET = 56;

export function SettingsView(): React.JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsInfo | null>(null);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutStatus | null>(null);
  const [hostRoots, setHostRoots] = useState<HostRootInfo[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [current, setCurrent] = useState<SectionId>('updates');
  const scroller = useRef<HTMLDivElement>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    void api.getSettings().then(setSettings);
    void api.diagnostics().then(setDiagnostics);
    return api.onSettingsChanged(setSettings);
  }, []);

  useEffect(() => {
    void api.getShortcutStatus().then(setShortcutStatus);
    return api.onShortcutStatusChanged(setShortcutStatus);
  }, []);

  // Check and download progress arrive from main while the window is open.
  useEffect(
    () => api.onUpdateStatusChanged((status) => setDiagnostics((prev) => (prev ? { ...prev, updates: status } : prev))),
    [],
  );

  // The detected roots follow the WSL switch: turning it off drops the distros at once.
  const wslEnabled = settings?.wsl.enabled;
  useEffect(() => {
    let live = true;
    void api.getHostRoots().then((roots) => {
      if (live) setHostRoots(roots);
    });
    return () => {
      live = false;
    };
  }, [wslEnabled]);

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  // The section in view: the last one whose top has passed the top of the scroller; at the very
  // end of the scroll the last one, so a short final section can still be marked.
  const loaded = settings !== null;
  useEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const update = (): void => {
      const top = element.getBoundingClientRect().top;
      let found: SectionId = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const node = document.getElementById(`st-${section.id}`);
        if (node && node.getBoundingClientRect().top - top <= SPY_OFFSET) found = section.id;
      }
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 2) found = 'about';
      setCurrent(found);
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      element.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [loaded]);

  const apply = useCallback(async (next: AppSettings): Promise<void> => {
    setSettings(next);
    await api.setSettings(next);
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1600);
  }, []);

  const setUpdateStatus = useCallback(
    (update: (previous: UpdateStatus | null) => UpdateStatus | null): void =>
      setDiagnostics((prev) => (prev ? { ...prev, updates: update(prev.updates) } : prev)),
    [],
  );

  const goTo = (id: SectionId): void => {
    const node = document.getElementById(`st-${id}`);
    if (!node) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    if (id === 'advanced' && node instanceof HTMLDetailsElement && !node.open) node.open = true;
  };

  if (!settings) {
    return (
      <div className="view" ref={scroller}>
        <ViewHeader title="Settings" />
        <p className="st-note">Loading settings...</p>
      </div>
    );
  }

  const section = { settings, apply };

  return (
    <div className="view st-view" ref={scroller}>
      <ViewHeader title="Settings" subtitle="Every change is saved at once">
        <span className={`st-saved${saved ? ' on' : ''}`} role="status" aria-live="polite">
          <Icon name="check" size={14} />
          {saved ? 'Saved' : ''}
        </span>
      </ViewHeader>
      <div className="st-layout">
        <nav className="st-nav" aria-label="Settings sections">
          {SECTIONS.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              className={`st-nav-item${current === id ? ' on' : ''}`}
              aria-current={current === id ? 'true' : undefined}
              onClick={() => goTo(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="st-sections">
          <UpdatesSection {...section} status={diagnostics?.updates ?? null} loaded={diagnostics !== null} setStatus={setUpdateStatus} />
          <GeneralSection {...section} shortcutStatus={shortcutStatus} />
          <FoldersSection {...section} />
          <BridgeSection />
          <NotificationsSection {...section} />
          <SessionsSection {...section} />
          <AdvancedSection {...section} diagnostics={diagnostics} setDiagnostics={setDiagnostics} />
          <AboutSection
            diagnostics={diagnostics}
            hostRoots={hostRoots}
            onReset={() => {
              void api.resetSettings().then(setSettings);
            }}
          />
        </div>
      </div>
    </div>
  );
}
