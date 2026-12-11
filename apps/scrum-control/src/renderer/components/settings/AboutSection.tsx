/** About and diagnostics: what this install is, what leaves the machine, and Reset to defaults. */

import { useState } from 'react';
import type { DiagnosticsInfo, HostRootInfo, ModelWindowStatus } from '../../../shared/ipc.ts';
import { formatUpdateStatusLine } from '../../lib/updateStatusLine.ts';
import { Icon } from '../ui/Icon.tsx';
import { Row, Section } from './shared.tsx';

/** Renders the age of a fetched table for the diagnostics line. */
function formatAgeMs(ageMs: number | null): string {
  if (ageMs === null) return 'just now';
  const days = Math.floor(ageMs / 86_400_000);
  if (days >= 1) return `${days} d`;
  const hours = Math.floor(ageMs / 3_600_000);
  if (hours >= 1) return `${hours} h`;
  return `${Math.max(1, Math.floor(ageMs / 60_000))} min`;
}

/** The diagnostics state line of the exact-context-window table. */
function formatModelWindowsLine(status: ModelWindowStatus): string {
  if (!status.enabled) return 'off - no network requests';
  const parts: string[] = [
    'on',
    `${status.entryCount} model${status.entryCount === 1 ? '' : 's'}`,
    status.fetchedAt === null ? 'never fetched' : `fetched ${formatAgeMs(status.ageMs)} ago`,
  ];
  parts.push(`last refresh ${status.lastOutcome === 'never' ? 'pending' : status.lastOutcome}`);
  return parts.join(' · ');
}

export function AboutSection({
  diagnostics,
  hostRoots,
  onReset,
}: {
  diagnostics: DiagnosticsInfo | null;
  hostRoots: HostRootInfo[] | null;
  onReset: () => void;
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const d = diagnostics;
  const windowsFailed = d?.modelWindows?.enabled === true && d.modelWindows.lastOutcome === 'failed';
  const updatesFailed = d?.updates?.enabled === true && d.updates.lastOutcome === 'failed';

  return (
    <Section id="about" title="About and diagnostics" lead="What this install is, what leaves the machine, and a way back to the defaults.">
      {d && (
        <dl className="st-kv">
          <dt>Version</dt>
          <dd>{d.appVersion}</dd>
          <dt>Electron</dt>
          <dd>{d.electronVersion}</dd>
          <dt>Platform</dt>
          <dd>{d.platform}</dd>
          <dt>Data directory</dt>
          <dd className="mono">{d.claudeDir}</dd>
          <dt>Detected roots</dt>
          <dd>
            {hostRoots === null && '...'}
            {hostRoots !== null && hostRoots.length === 0 && 'none'}
            {hostRoots?.map((root) => (
              <div className="st-kv-root" key={`${root.id}:${root.claudeDir}`}>
                <span className="chip">{root.id}</span>
                <span className="mono ellipsis" title={root.claudeDir}>
                  {root.claudeDir}
                </span>
              </div>
            ))}
          </dd>
          <dt>Adapter</dt>
          <dd>{d.adapterId}</dd>
          <dt>Focus backend</dt>
          <dd>{d.focusBackend}</dd>
          <dt>Toast button target</dt>
          {d.protocolTarget.state === 'registered' && <dd className="mono">{d.protocolTarget.path}</dd>}
          {d.protocolTarget.state === 'failed' && <dd className="st-bad">not registered: toast buttons will not work</dd>}
          {d.protocolTarget.state === 'unsupported' && <dd>not registered (Windows only; never in an isolated profile)</dd>}
          <dt>Exact context windows</dt>
          <dd className={windowsFailed ? 'st-bad' : undefined}>
            {d.modelWindows ? formatModelWindowsLine(d.modelWindows) : 'off - no network requests'}
          </dd>
          <dt>Self-update</dt>
          <dd className={updatesFailed ? 'st-bad' : undefined}>
            {d.updates ? formatUpdateStatusLine(d.updates) : 'not available in this run'}
          </dd>
        </dl>
      )}
      {!d && <div className="st-note st-loading">Loading diagnostics...</div>}
      <div className="st-privacy">
        <span className="st-privacy-icon">
          <Icon name="check" size={16} />
        </span>
        <p>
          Scrum Control never writes to Claude Code&rsquo;s data and never sends input to a session. Into a project it
          writes one thing: the answer of a card you answer in the Inbox. It has no listening socket and sends no
          telemetry. One request goes out by default: the daily update check against GitHub, which you can turn off
          under Updates. The exact-context-window lookup is off until you turn it on, and so is the bridge to your
          kingdom (Court bridge): it reports only the projects you tick. Nothing else leaves this machine.
        </p>
      </div>
      <Row label="Reset to defaults" hint="Puts every setting back, including the project folders. Your projects are not touched.">
        {confirming ? (
          <>
            <button type="button" className="btn ghost small" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                setConfirming(false);
                onReset();
              }}
            >
              Yes, reset
            </button>
          </>
        ) : (
          <button type="button" className="btn danger" onClick={() => setConfirming(true)}>
            Reset to defaults
          </button>
        )}
      </Row>
    </Section>
  );
}
