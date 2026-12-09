/** General: start at sign-in and the global shortcut with its recorder. */

import { useState } from 'react';
import type { ShortcutStatus } from '../../../shared/ipc.ts';
import { acceleratorFromChord, formatAccelerator } from '../../../shared/accelerator.ts';
import { Switch } from '../ui/Switch.tsx';
import { Row, Section, type SectionProps } from './shared.tsx';
import { isMac } from '../../lib/platform.ts';

const DEFAULT_SHORTCUT = 'Ctrl+Alt+S';

export function GeneralSection({
  settings,
  apply,
  shortcutStatus,
}: SectionProps & { shortcutStatus: ShortcutStatus | null }): React.JSX.Element {
  const [recording, setRecording] = useState(false);
  const shortcut = settings.ui.globalShortcut;
  const setShortcut = (value: string): void => void apply({ ...settings, ui: { ...settings.ui, globalShortcut: value } });

  return (
    <Section id="general" title="General" lead="How Scrum Control starts and how you bring it forward.">
      <Row
        label={isMac ? 'Start at login' : 'Start with Windows'}
        hint={
          isMac
            ? 'Starts Scrum Control when you sign in. macOS may ask you to allow it under System Settings > General > Login Items.'
            : 'Starts minimized in the taskbar when you sign in.'
        }
      >
        <Switch
          label={isMac ? 'Start at login' : 'Start with Windows'}
          checked={settings.ui.autostart}
          onChange={(checked) => void apply({ ...settings, ui: { ...settings.ui, autostart: checked } })}
        />
      </Row>
      <Row
        top
        label="Global shortcut"
        hint="Brings Scrum Control forward from anywhere, and minimizes it when it is in front."
        extra={
          shortcutStatus && !shortcutStatus.registered && (
            <div className="field-hint st-warn">
              {formatAccelerator(shortcutStatus.accelerator)} is already taken by another application. Pick a
              different combination.
            </div>
          )
        }
      >
        <button
          type="button"
          className={`st-recorder${recording ? ' recording' : ''}`}
          title="Click, then press the combination you want"
          aria-label={`Global shortcut: ${formatAccelerator(shortcut)}. Click, then press the new combination.`}
          onFocus={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={(event) => {
            if (event.key === 'Tab') return;
            const result = acceleratorFromChord({
              key: event.key,
              ctrlKey: event.ctrlKey,
              altKey: event.altKey,
              shiftKey: event.shiftKey,
              metaKey: event.metaKey,
            });
            event.preventDefault();
            if (result !== null) setShortcut(result);
          }}
        >
          {recording && <span className="st-recorder-hint">Press keys</span>}
          {!recording && shortcut === '' && <span className="st-recorder-none">None</span>}
          {!recording &&
            shortcut !== '' &&
            shortcut.split('+').map((key, index) => (
              <span className="kbd" key={`${index}:${key}`}>
                {key}
              </span>
            ))}
        </button>
        <button type="button" className="btn ghost small" disabled={shortcut === DEFAULT_SHORTCUT} onClick={() => setShortcut(DEFAULT_SHORTCUT)}>
          Reset
        </button>
        <button type="button" className="btn ghost small" disabled={shortcut === ''} onClick={() => setShortcut('')}>
          Off
        </button>
      </Row>
    </Section>
  );
}
