/**
 * Advanced: what the reading side needs - the data directory, WSL, the time thresholds, the
 * debounce and the exact-context-window lookup. A collapsed card that remembers whether it was
 * open.
 */

import { useState } from 'react';
import type { DiagnosticsInfo } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { Icon } from '../ui/Icon.tsx';
import { Switch } from '../ui/Switch.tsx';
import { NumberField, Row, type SectionProps } from './shared.tsx';

/** Where open/closed is remembered. */
export const ADVANCED_OPEN_KEY = 'scrum-control.settings.advanced';

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(ADVANCED_OPEN_KEY) === 'open';
  } catch {
    return false;
  }
}

export function AdvancedSection({
  settings,
  apply,
  diagnostics,
  setDiagnostics,
}: SectionProps & {
  diagnostics: DiagnosticsInfo | null;
  setDiagnostics: (update: (previous: DiagnosticsInfo | null) => DiagnosticsInfo | null) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(readOpen);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  /**
   * The data directory is committed on blur or Enter, not on every keystroke: changing it
   * tears down and rebuilds the file watchers, so saving per character would restart them
   * once per typed letter.
   */
  const [claudeDirDraft, setClaudeDirDraft] = useState<string | null>(null);
  const { thresholds, reading } = settings;

  const setPerTool = (tool: string, seconds: number): void =>
    void apply({
      ...settings,
      thresholds: { ...thresholds, perToolWorkMs: { ...thresholds.perToolWorkMs, [tool]: seconds * 1000 } },
    });

  const toggleOnlineTable = (checked: boolean): void => {
    void apply({ ...settings, contextWindows: { ...settings.contextWindows, useOnlineTable: checked } });
    setResult(null);
    if (!checked) {
      // No fetch happens with the setting off, but the diagnostics line has to flip to "off" right
      // away. `enabled: false` is the only field it reads in that case, so flipping it here is
      // enough and cannot race the save.
      setDiagnostics((prev) =>
        prev && prev.modelWindows ? { ...prev, modelWindows: { ...prev.modelWindows, enabled: false } } : prev,
      );
      return;
    }
    setPending(true);
    void api
      .refreshModelWindows()
      .then((status) => {
        setPending(false);
        setDiagnostics((prev) => (prev ? { ...prev, modelWindows: status } : prev));
        if (!status) setResult('Refresh did not run.');
        else if (status.lastOutcome === 'ok') setResult(`Fetched ${status.entryCount} models.`);
        else setResult(status.lastError ? `Refresh failed: ${status.lastError}` : 'Refresh failed.');
      })
      .catch((error: unknown) => {
        setPending(false);
        setResult(error instanceof Error ? `Refresh failed: ${error.message}` : 'Refresh failed.');
      });
  };

  return (
    <details
      id="st-advanced"
      className="card st-card st-advanced"
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        try {
          window.localStorage.setItem(ADVANCED_OPEN_KEY, next ? 'open' : 'closed');
        } catch {
          // a profile without storage just forgets the state
        }
      }}
    >
      <summary className="st-card-head st-summary">
        <div className="st-summary-text">
          <h2 className="st-card-title">Advanced</h2>
          <p className="st-card-lead">Where Claude Code's data is read, and the time thresholds behind the session states.</p>
        </div>
        <Icon name="chevron-down" className="st-chevron" size={16} />
      </summary>
      <div className="st-rows">
        <Row
          top
          label="Claude data directory"
          hint="Empty uses the default location. Applied on Enter or when the field loses focus, because it restarts the watchers."
        >
          <input
            type="text"
            className="st-wide"
            aria-label="Claude data directory"
            value={claudeDirDraft ?? settings.claudeDir ?? ''}
            placeholder={diagnostics?.claudeDir ?? '~/.claude'}
            onChange={(event) => setClaudeDirDraft(event.target.value)}
            onBlur={() => {
              if (claudeDirDraft === null) return;
              const next = claudeDirDraft.trim() || null;
              setClaudeDirDraft(null);
              if (next !== settings.claudeDir) void apply({ ...settings, claudeDir: next });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setClaudeDirDraft(null);
            }}
          />
        </Row>
        <Row
          label="Watch WSL distros"
          hint="Reads sessions in running distros only; a stopped one is never started. Off means no wsl.exe call at all."
        >
          <Switch
            label="Watch WSL distros"
            checked={settings.wsl.enabled}
            onChange={(checked) => void apply({ ...settings, wsl: { ...settings.wsl, enabled: checked } })}
          />
        </Row>
        <Row
          label="T_work (default)"
          hint="How long a tool call may run before it counts as overdue. Also the line between fast and slow tools. Default 25 s."
        >
          <NumberField
            label="T_work default in seconds"
            unit="s"
            min={1}
            value={Math.round(thresholds.tWorkMs / 1000)}
            onCommit={(seconds) => void apply({ ...settings, thresholds: { ...thresholds, tWorkMs: seconds * 1000 } })}
          />
        </Row>
        <div className="st-block">
          <div className="field-label">Per-tool T_work overrides</div>
          <div className="field-hint">Slow tools need a longer budget, or a long npm install looks like a permission prompt.</div>
          <div className="st-tools">
            {Object.entries(thresholds.perToolWorkMs)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([tool, ms]) => (
                <label className="st-tool" key={tool}>
                  <span className="ellipsis" title={tool}>
                    {tool}
                  </span>
                  <NumberField
                    label={`${tool} budget in seconds`}
                    unit="s"
                    min={1}
                    value={Math.round(ms / 1000)}
                    onCommit={(seconds) => setPerTool(tool, seconds)}
                  />
                </label>
              ))}
          </div>
        </div>
        <Row label="Event debounce" hint="Trailing debounce per file. Default 250 ms.">
          <NumberField
            label="Event debounce in milliseconds"
            unit="ms"
            min={0}
            value={reading.debounceMs}
            onCommit={(ms) => void apply({ ...settings, reading: { ...reading, debounceMs: ms } })}
          />
        </Row>
        <Row label="Liveness tick" hint="How often process liveness and elapsed times are re-checked.">
          <NumberField
            label="Liveness tick in seconds"
            unit="s"
            min={1}
            value={Math.round(reading.tickIntervalMs / 1000)}
            onCommit={(seconds) => void apply({ ...settings, reading: { ...reading, tickIntervalMs: seconds * 1000 } })}
          />
        </Row>
        <Row
          top
          label="Exact context windows online"
          hint="Downloads LiteLLM's model-to-window table from GitHub at most once a week. Without it the gauge uses estimated windows."
          extra={
            (pending || result !== null) && (
              <div className="field-hint st-result" aria-live="polite">
                {pending ? 'Checking...' : result}
              </div>
            )
          }
        >
          <Switch label="Exact context windows online" checked={settings.contextWindows.useOnlineTable} onChange={toggleOnlineTable} />
        </Row>
      </div>
    </details>
  );
}
