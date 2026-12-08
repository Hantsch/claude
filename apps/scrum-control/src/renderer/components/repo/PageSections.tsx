/**
 * The sections of the project page that read from the project's summary, so they show the
 * moment the page opens: what is running now, what waits on the owner, the live sessions.
 */

import type { ProjectView } from '../../../core/projects/types.ts';
import type { ProjectScrumSummary } from '../../../core/scrum/types.ts';
import { ageLabel } from '../../lib/inboxModel.ts';
import { attentionNotes, nextLine, waitingCards, type ChipTone } from '../../lib/repoModel.ts';
import type { InboxLater } from '../../../shared/ipc.ts';
import { Chip } from '../ui/Chip.tsx';
import { Icon } from '../ui/Icon.tsx';
import { SprintBlock } from '../projects/SprintBlock.tsx';
import { SessionRows } from '../projects/SessionRows.tsx';

export function Section({
  title,
  aside,
  className = '',
  children,
}: {
  title: string;
  /** Right of the title: a count, a filter. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section className={`card rp-section ${className}`} aria-label={title}>
      <div className="card-head">
        <h2 className="card-title">{title}</h2>
        {aside !== undefined && <div className="rp-aside">{aside}</div>}
      </div>
      <div className="card-body">{children}</div>
    </section>
  );
}

const RELEASE_TONE: Record<string, ChipTone> = { yes: 'ok', NO: 'bad', UNVERIFIED: 'muted', 'not tracked': 'muted' };

export function NowSection({
  scrum,
  active,
  now,
}: {
  scrum: ProjectScrumSummary;
  active: ProjectView | null;
  now: number;
}): React.JSX.Element {
  const next = nextLine(scrum);
  const release = scrum.release;
  const notes = attentionNotes(scrum, active);
  return (
    <Section title="Now" className="rp-now">
      {scrum.sprint !== null && <SprintBlock sprint={scrum.sprint} scrum={scrum} now={now} />}
      {scrum.sprint === null && scrum.releasing !== null && (
        <p className="rp-line">
          <Chip tone="info">releasing</Chip>
          <span className="ellipsis" title={scrum.releasing.title}>
            {scrum.releasing.id} {scrum.releasing.title}
            {scrum.releasing.step !== null && <span className="rp-faint"> - {scrum.releasing.step.replace(/-/g, ' ')}</span>}
          </span>
        </p>
      )}
      {next !== null && <p className="rp-line rp-next">{next}</p>}
      {release !== null && (release.isRunning || (release.kind !== null && release.kind !== 'not tracked')) && (
        <p className="rp-line">
          <span className="rp-label">Release</span>
          {release.isRunning ? (
            <Chip tone="info">checking - {release.step.replace(/-/g, ' ')}</Chip>
          ) : (
            <Chip tone={RELEASE_TONE[release.kind ?? ''] ?? 'muted'}>{release.kind}</Chip>
          )}
          {release.verdict !== null && !release.isRunning && (
            <span className="ellipsis rp-faint" title={release.verdict}>
              {release.verdict}
            </span>
          )}
        </p>
      )}
      {notes.length > 0 && (
        <p className="rp-line">
          <span className="rp-label">Needs you</span>
          {notes.map((note) => (
            <Chip key={note} tone="warn">
              {note}
            </Chip>
          ))}
        </p>
      )}
    </Section>
  );
}

export function WaitingSection({
  projectKey,
  scrum,
  later,
  now,
  onOpenCard,
  onOpenInbox,
}: {
  projectKey: string;
  scrum: ProjectScrumSummary;
  later: InboxLater;
  now: number;
  onOpenCard: (cardId: string) => void;
  onOpenInbox: () => void;
}): React.JSX.Element {
  const { open, answered } = waitingCards(projectKey, scrum, later, now);
  const holding = open.filter((entry) => !entry.isLater && entry.card.holds !== null).length;
  return (
    <Section
      title="Waiting on you"
      className="rp-waiting"
      aside={
        open.length > 0 ? (
          <span className={`pill${holding > 0 ? ' warn' : ''}`} title={holding > 0 ? `${holding} hold work` : undefined}>
            {open.length}
          </span>
        ) : undefined
      }
    >
      {open.length === 0 ? (
        <p className="rp-quiet">
          <Icon name="check" size={14} /> Nothing waits on you here.
        </p>
      ) : (
        <ul className="rp-cards">
          {open.map(({ card, isLater, ageDays }) => (
            <li key={card.id}>
              <button
                type="button"
                className={`rp-card-row${isLater ? ' later' : ''}`}
                onClick={() => onOpenCard(card.id)}
                title={`${card.id} - open in the Inbox`}
              >
                {/* The Inbox's own kind marker, so a card looks the same in both places. */}
                <span className={`ib-kind ${card.kind}`}>{card.kind.toUpperCase()}</span>
                <span className="rp-card-text">
                  <span className="ellipsis" title={card.title}>
                    {card.title}
                  </span>
                  {card.holds !== null && (
                    <span className="ellipsis rp-holds" title={card.holds}>
                      holds: {card.holds}
                    </span>
                  )}
                </span>
                <span className="rp-card-age tabular">{isLater ? 'later' : ageLabel(ageDays)}</span>
                <Icon name="chevron-right" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(answered > 0 || open.length > 0) && (
        <p className="rp-sectionfoot">
          {answered > 0 && (
            <span>
              {answered} answered card{answered === 1 ? '' : 's'} wait{answered === 1 ? 's' : ''} for the next command.
            </span>
          )}
          <button type="button" className="btn ghost small" onClick={onOpenInbox}>
            Open in Inbox
          </button>
        </p>
      )}
    </Section>
  );
}

export function SessionsSection({ project, now }: { project: ProjectView; now: number }): React.JSX.Element {
  return (
    <Section title="Sessions" aside={project.sessions.length > 0 ? <span className="pill">{project.sessions.length}</span> : undefined}>
      {project.sessions.length > 0 ? (
        <SessionRows sessions={project.sessions} now={now} />
      ) : (
        <p className="rp-quiet">{project.hasWindow ? 'A VS Code window is open. No Claude Code session runs in it.' : 'No live session.'}</p>
      )}
    </Section>
  );
}
