/** Updates: the state of the self-update in words, the switch that keeps it on, Check now and Install. */

import { useState } from 'react';
import type { UpdateStatus } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { summarizeUpdate } from '../../lib/updateStatusLine.ts';
import { Progress } from '../ui/Progress.tsx';
import { Switch } from '../ui/Switch.tsx';
import { Row, Section, type SectionProps } from './shared.tsx';

export function UpdatesSection({
  settings,
  apply,
  status,
  loaded,
  setStatus,
}: SectionProps & {
  /** Null in a run without an updater (dev, unpackaged). */
  status: UpdateStatus | null;
  /** False until diagnostics arrived, so "no updater" is not claimed too early. */
  loaded: boolean;
  setStatus: (update: (previous: UpdateStatus | null) => UpdateStatus | null) => void;
}): React.JSX.Element {
  const { version, now } = useAppData();
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const enabled = settings.updates.enabled;
  const summary = summarizeUpdate(status, enabled, now);
  const hasUpdater = status !== null;
  const busy = pending || summary.busy;

  const check = (): void => {
    setNote(null);
    setPending(true);
    void api
      .refreshUpdateCheck()
      .then((next) => {
        setPending(false);
        setStatus(() => next);
      })
      .catch((error: unknown) => {
        setPending(false);
        setNote(error instanceof Error ? `Check failed: ${error.message}` : 'Check failed.');
      });
  };

  const toggle = (checked: boolean): void => {
    void apply({ ...settings, updates: { ...settings.updates, enabled: checked } });
    setNote(null);
    if (!checked) {
      // No check happens with the setting off; flip the mirrored flag now instead of waiting
      // for a status push, so the block does not keep saying "up to date" for something off.
      setStatus((previous) => (previous ? { ...previous, enabled: false } : previous));
      return;
    }
    check();
  };

  const install = (): void => {
    void api.installUpdate().then((started) => {
      if (!started) setNote('Nothing to install yet.');
    });
  };

  const shownVersion = status?.currentVersion ?? version;
  const detail = [summary.lastCheck, note].filter((part): part is string => part !== null && part !== '');

  return (
    <Section
      id="updates"
      title="Updates"
      lead="Keeps Scrum Control current without you having to think about it."
    >
      <div className="st-status" data-tone={summary.tone}>
        <span className={`dot ${summary.tone} st-status-dot`} aria-hidden="true" />
        <div className="st-status-text">
          <div className="st-status-title">Scrum Control{shownVersion === '' ? '' : ` v${shownVersion.replace(/^v/i, '')}`}</div>
          <div className="st-status-line" aria-live="polite">
            <span className={`st-state ${summary.tone}`}>{loaded ? summary.headline : 'Loading...'}</span>
            {detail.length > 0 && <span className="st-status-sep"> · </span>}
            {detail.length > 0 && <span className="st-status-detail">{detail.join(' · ')}</span>}
          </div>
        </div>
        {hasUpdater && (
          <div className="st-status-actions">
            <button type="button" className="btn" disabled={busy || !enabled} onClick={check}>
              Check now
            </button>
            {summary.installVersion !== null && (
              <button type="button" className="btn primary" onClick={install}>
                Install{summary.installVersion === '' ? '' : ` ${summary.installVersion}`} and restart
              </button>
            )}
          </div>
        )}
        <div className="st-status-bar" aria-hidden={summary.percent === null}>
          {summary.percent !== null && <Progress value={summary.percent} max={100} title={`${summary.percent} %`} />}
        </div>
      </div>
      <Row
        label="Keep Scrum Control up to date"
        hint="Checks GitHub once a day and downloads in the background. It asks before it restarts; otherwise it installs when you quit."
      >
        <Switch
          label="Keep Scrum Control up to date"
          checked={enabled}
          onChange={toggle}
        />
      </Row>
    </Section>
  );
}
