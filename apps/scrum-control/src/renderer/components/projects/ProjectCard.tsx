/**
 * One project in the Active view (CONCEPT section 7): a card whose collapsed row says what a
 * glance needs - name, sprint band with its bar and goal, the chips that carry information, the
 * session rollup, the trail age and the actions - and whose expanded body adds the path, the
 * attention reasons, the running sprint or the release, the idle rows and the live sessions.
 */

import { useState } from 'react';
import type { ProjectView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import {
  architectRow,
  backlogText,
  compactRow,
  nextRow,
  phaseRow,
  releaseRow,
  techDebtRow,
  type Cell,
  type RowChip,
  type Tone,
} from '../../lib/projectCard.ts';
import { milestoneLabel, wslDistros } from '../../lib/projectRows.ts';
import { StatusRollup } from '../StatusRollup.tsx';
import { Chip } from '../ui/Chip.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Meter } from './Meter.tsx';
import { SessionRows } from './SessionRows.tsx';
import { SprintBlock } from './SprintBlock.tsx';

function Row({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: Tone | null;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="pv-row">
      <dt>{label}</dt>
      <dd className={tone ?? undefined}>{children}</dd>
    </div>
  );
}

/** The project's actions. A failed one leaves its message in `message`, shown on the card. */
export function useProjectActions(project: ProjectView): {
  message: string | null;
  openInVsCode: () => void;
  openFolder: () => void;
} {
  const [message, setMessage] = useState<string | null>(null);
  const run = (action: (key: string) => Promise<{ ok: boolean; message: string }>): void => {
    setMessage(null);
    void action(project.key).then((result) => {
      if (!result.ok) setMessage(result.message);
    });
  };
  return {
    message,
    openInVsCode: () => run((key) => api.openInVsCode(key)),
    openFolder: () => run((key) => api.openProjectFolder(key)),
  };
}

function CopyPath({ path }: { path: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="pv-path"
      title={`${path}\nClick to copy`}
      onClick={() => {
        void api.copyText(path).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} size={12} />
      <span className="ellipsis selectable">{copied ? 'Copied' : path}</span>
    </button>
  );
}

function ChipView({ chip }: { chip: RowChip }): React.JSX.Element {
  return (
    <Chip tone={chip.tone ?? undefined} title={chip.title ?? chip.label}>
      <span className="pv-chip-label">{chip.label}</span>
      {chip.text}
    </Chip>
  );
}

function BandText({ cell }: { cell: Cell }): React.JSX.Element {
  return (
    <span className={`pv-band-text ellipsis${cell.tone ? ` ${cell.tone}` : ''}`} title={cell.title ?? cell.text}>
      {cell.text}
    </span>
  );
}

export function ProjectCard({
  project,
  now,
  expanded,
  onToggle,
}: {
  project: ProjectView;
  now: number;
  expanded: boolean;
  onToggle: () => void;
}): React.JSX.Element {
  const scrum = project.scrum;
  const actions = useProjectActions(project);
  const { navigate } = useAppData();
  const distros = wslDistros(project);
  const row = compactRow(scrum, now);
  const reasons = project.attentionReasons;
  const vsCodeLabel = project.hasWindow ? 'Bring forward' : 'Open in VS Code';
  const subline = reasons[0] ?? project.path;

  return (
    <section className={`card pv-card${project.needsAttention ? ' attention' : ''}${expanded ? ' open' : ''}`}>
      <div className="pv-head" onClick={onToggle}>
        <button type="button" className="pv-toggle" aria-expanded={expanded} title={expanded ? 'Collapse' : 'Expand'}>
          <span className={`pv-chev${expanded ? ' open' : ''}`}>
            <Icon name="chevron-right" size={14} />
          </span>
          <span className="pv-id">
            <span className="pv-name-line">
              <span className="pv-name ellipsis" title={project.name}>
                {project.name}
              </span>
              {distros.length > 0 && (
                <Chip tone="muted" title={`Sessions run in WSL: ${distros.join(', ')}`}>
                  WSL
                </Chip>
              )}
              {project.needsAttention && (
                <span className="pv-flag" title={reasons.join('\n')} role="img" aria-label={`${reasons.length} need attention`}>
                  <Icon name="alert" size={14} />
                </span>
              )}
            </span>
            <span
              className={`pv-sub ellipsis${reasons.length > 0 ? ' attention' : ''}`}
              title={reasons.length > 0 ? reasons.join('\n') : project.path}
            >
              {subline}
              {reasons.length > 1 ? ` (+${reasons.length - 1})` : ''}
            </span>
          </span>
        </button>

        <div className="pv-band">
          <div className="pv-band-line">
            <BandText cell={row.sprint} />
            {row.percent !== null && (
              <span
                className="pv-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={row.percent}
                title={`${row.percent}%`}
              >
                <span className="pv-bar-fill" style={{ width: `${row.percent}%` }} />
              </span>
            )}
          </div>
          <span className="pv-goal ellipsis" title={row.title ?? undefined}>
            {row.title ?? ''}
          </span>
        </div>

        <div className="pv-chips-cell">
          {row.chips.map((chip) => (
            <ChipView key={chip.key} chip={chip} />
          ))}
        </div>

        <div className="pv-sessions">
          {project.statusCounts.length > 0 ? (
            <StatusRollup counts={project.statusCounts} />
          ) : (
            <span className="pv-none">no session</span>
          )}
        </div>

        <span className={`pv-age tabular${row.stalled ? ' stalled' : ''}`} title="Last line of the sprint trail">
          {row.age ?? ''}
        </span>

        <div className="pv-actions" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="btn small pv-act-main"
            title={project.hasWindow ? "Bring this project's VS Code window forward" : 'Start VS Code on this folder'}
            onClick={actions.openInVsCode}
          >
            <Icon name="vscode" size={12} />
            <span className="pv-act-label">{vsCodeLabel}</span>
          </button>
          <button type="button" className="btn small ghost pv-act-icon" title="Open folder" aria-label="Open folder" onClick={actions.openFolder}>
            <Icon name="folder" size={12} />
          </button>
          <button
            type="button"
            className="btn small ghost pv-act-icon"
            title="Details"
            aria-label="Details"
            onClick={() => navigate({ tab: 'projects', projectKey: project.key })}
          >
            <Icon name="external" size={12} />
          </button>
        </div>
      </div>

      {actions.message && (
        <div className="pv-message" role="alert">
          <Icon name="alert" size={12} />
          <span>{actions.message}</span>
        </div>
      )}

      {expanded && (
        <div className="pv-body">
          <div className="pv-body-head">
            <CopyPath path={project.path} />
            {reasons.map((reason) => (
              <Chip key={reason} tone="warn">
                {reason}
              </Chip>
            ))}
          </div>
          {scrum?.error && (
            <div className="pv-error">Could not read the project&rsquo;s ai-scrum state: {scrum.error}</div>
          )}
          {scrum && (
            <div className="pv-body-grid">
              {scrum.sprint ? (
                <SprintBlock sprint={scrum.sprint} scrum={scrum} now={now} />
              ) : scrum.releasing ? (
                <div className="pv-sprint">
                  <div className="pv-sprint-head">
                    <span className="pv-sprint-title">{scrum.releasing.id} Release</span>
                    <span className="pv-sprint-name" title={scrum.releasing.title}>
                      {scrum.releasing.title}
                    </span>
                  </div>
                  <div className="pv-timeleft">
                    phase 4 running{scrum.releasing.step ? ` · ${scrum.releasing.step.replace(/-/g, ' ')}` : ''}
                  </div>
                </div>
              ) : null}
              <IdleRows project={project} />
            </div>
          )}
          {project.sessions.length > 0 && (
            <div className="pv-sessions-block">
              <h3 className="card-title">Sessions</h3>
              <SessionRows sessions={project.sessions} now={now} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function IdleRows({ project }: { project: ProjectView }): React.JSX.Element | null {
  const scrum = project.scrum;
  if (!scrum) return null;
  const phase = phaseRow(scrum);
  const release = releaseRow(scrum);
  const debt = techDebtRow(scrum);
  const architect = architectRow(scrum);
  const next = nextRow(scrum);
  const milestone = milestoneLabel(scrum);

  return (
    <dl className="pv-rows">
      <Row label="Phase" tone={phase.tone}>
        <span title={phase.full}>{phase.text}</span>
        {milestone && (
          <span className="pv-detail" title={milestone}>
            {milestone}
          </span>
        )}
      </Row>
      <Row label="Release" tone={release.tone}>
        {release.text}
        {release.detail && <span className="pv-detail"> {release.detail}</span>}
      </Row>
      <Row label="Tech debt" tone={debt.due ? 'bad' : null}>
        {debt.text}
        {debt.meter && <Meter meter={debt.meter} />}
      </Row>
      {architect && (
        <Row label="Architect" tone={architect.due ? 'bad' : null}>
          {architect.text}
          {architect.meter && <Meter meter={architect.meter} />}
          <span className="pv-detail"> stories since review · {architect.lastReview}</span>
        </Row>
      )}
      <Row label="Backlog">{backlogText(scrum)}</Row>
      <Row label="Next" tone={next.tone}>
        {next.text}
      </Row>
      {scrum.updateHints.map((hint) => (
        <Row key={`${hint.plugin}:${hint.text}`} label="Update" tone="warn">
          {hint.text}
          {hint.command && <code className="pv-command"> {hint.command}</code>}
        </Row>
      ))}
    </dl>
  );
}
