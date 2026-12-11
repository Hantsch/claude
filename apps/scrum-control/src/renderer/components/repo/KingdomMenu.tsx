/**
 * The project's place at the court (CONCEPT §15), in the page's head: a chip that says whether the
 * project is reported to the kingdom and when the last report arrived, and behind it a small panel
 * with the status, the last failure, and the two marks - reported and sensitive - that Settings ->
 * Court bridge holds too. The marks stay in the app and are never written to the project. Shown
 * only while the bridge is on (address, key and its switch in Settings).
 */

import { useEffect, useRef, useState } from 'react';
import type { BridgeMark } from '../../../shared/ipc.ts';
import { kingdomStatus, type KingdomMark } from '../../lib/bridgeModel.ts';
import { Icon } from '../ui/Icon.tsx';
import { Switch } from '../ui/Switch.tsx';

export interface KingdomControl {
  mark: KingdomMark;
  onMark: (mark: BridgeMark) => void;
  onOpenSettings: () => void;
}

export function KingdomMenu({ mark, onMark, onOpenSettings, now }: KingdomControl & { now: number }): React.JSX.Element {
  const [isOpen, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const status = kingdomStatus(mark, now);

  // A click anywhere else or Escape closes the panel.
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (event: MouseEvent): void => {
      if (root.current !== null && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [isOpen]);

  return (
    <span className="kd-menu" ref={root}>
      <button
        type="button"
        className={`chip ${status.tone} kd-chip`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title={status.lastReport === null ? status.headline : `${status.headline} Last report ${status.lastReport}.`}
        onClick={() => setOpen((open) => !open)}
      >
        {status.text}
        <Icon name="chevron-down" size={12} />
      </button>
      {isOpen && (
        <div className="kd-panel" role="dialog" aria-label="Kingdom">
          <div className="kd-head">{status.headline}</div>
          <div className="kd-line">
            Last report: {status.lastReport ?? 'none has arrived yet'}
          </div>
          {status.error !== null && <div className="kd-line kd-bad">{status.error}</div>}
          <div className="kd-row">
            <span className="kd-text">
              <span>Report to the kingdom</span>
              <span className="kd-hint">Its state - never code or paths - goes out with every report.</span>
            </span>
            <Switch label="Report to the kingdom" checked={mark.ticked} onChange={(ticked) => onMark({ ticked })} />
          </div>
          <div className="kd-row">
            <span className="kd-text">
              <span>Sensitive</span>
              <span className="kd-hint">The court treats it as sensitive, for example an employer's repository.</span>
            </span>
            <Switch label="Sensitive" checked={mark.sensitive} onChange={(sensitive) => onMark({ sensitive })} />
          </div>
          <button
            type="button"
            className="link kd-settings"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            Court bridge settings
          </button>
        </div>
      )}
    </span>
  );
}
