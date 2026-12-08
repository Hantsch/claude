/**
 * What every Settings section is built from: the card with its title and lead line, the row
 * (label and hint left, control right) and the number field that keeps its unit beside it.
 */

import { useState } from 'react';
import type { AppSettings } from '../../../shared/ipc.ts';

/** What a section receives: the settings as they are, and the one way to change them. */
export interface SectionProps {
  settings: AppSettings;
  /** Applies and saves at once. */
  apply: (next: AppSettings) => Promise<void>;
}

export function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  /** One line that says what the section is for. */
  lead: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section id={`st-${id}`} className="card st-card" aria-labelledby={`st-${id}-title`}>
      <header className="st-card-head">
        <h2 className="st-card-title" id={`st-${id}-title`}>
          {title}
        </h2>
        <p className="st-card-lead">{lead}</p>
      </header>
      <div className="st-rows">{children}</div>
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
  extra,
  top,
  dimmed,
}: {
  label: string;
  hint?: React.ReactNode;
  /** The control, on the right edge. */
  children: React.ReactNode;
  /** A line under the hint that comes and goes (a result, a warning). */
  extra?: React.ReactNode;
  /** Keep the control on the first line when the text grows (rows with a result line). */
  top?: boolean;
  /** Disabled by something above it: drawn quieter. */
  dimmed?: boolean;
}): React.JSX.Element {
  return (
    <div className={`field-row st-row${top ? ' top' : ''}${dimmed ? ' dimmed' : ''}`}>
      <div className="field-text">
        <div className="field-label">{label}</div>
        {hint !== undefined && <div className="field-hint">{hint}</div>}
        {extra}
      </div>
      <div className="field-control">{children}</div>
    </div>
  );
}

/**
 * A whole-number field with its unit beside it. It saves each valid value at once; while the
 * field is being edited it shows what was typed, so it can be emptied before the next number.
 */
export function NumberField({
  value,
  unit,
  min,
  label,
  disabled,
  onCommit,
}: {
  value: number;
  unit: string;
  min: number;
  label: string;
  disabled?: boolean;
  onCommit: (value: number) => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="st-num">
      <input
        type="number"
        min={min}
        aria-label={label}
        disabled={disabled}
        value={draft ?? String(value)}
        onChange={(event) => {
          setDraft(event.target.value);
          const next = Number(event.target.value);
          if (event.target.value.trim() !== '' && Number.isFinite(next)) onCommit(Math.max(min, Math.round(next)));
        }}
        onBlur={() => setDraft(null)}
      />
      <span className="st-unit">{unit}</span>
    </span>
  );
}
