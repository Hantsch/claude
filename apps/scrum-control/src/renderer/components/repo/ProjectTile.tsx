/**
 * One project of the Projects view as a tile: name, live dot and star, version and WSL chips,
 * the kingdom chip when the project is reported to the court, branch and when it was last worked on, the sprint's band line, progress with the current
 * milestone, and a foot of counts. The whole tile is one real button (Enter and Space open the
 * page); the quick actions - star, VS Code, folder - sit beside it and fade in on hover or focus
 * without taking any room from the content.
 */

import { kingdomChip, type KingdomMark } from '../../lib/bridgeModel.ts';
import { formatDateTime } from '../../lib/format.ts';
import type { HubProject } from '../../lib/repoModel.ts';
import { attentionNotes, lastWorkedText, liveText, storageText } from '../../lib/repoModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Progress } from '../ui/Progress.tsx';
import { LiveDot } from './parts.tsx';

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Why the tile is amber, for its chip's tooltip. */
function needsTitle(project: HubProject): string {
  const reasons = attentionNotes(project.scrum, project.active);
  const holding = project.cards.holding > 0 ? [`${plural(project.cards.holding, 'card')} hold work`] : [];
  return [...holding, ...reasons].join(', ');
}

export function ProjectTile({
  project,
  now,
  onOpen,
  onVsCode,
  onFolder,
  onFavourite,
  kingdom = null,
}: {
  project: HubProject;
  now: number;
  /** What the bridge to the court says of this project; null while the bridge is off. */
  kingdom?: KingdomMark | null;
  onOpen: () => void;
  onVsCode: () => void;
  onFolder: () => void;
  /** Stars the project, or takes the star off. */
  onFavourite: () => void;
}): React.JSX.Element {
  const { scrum, progress, cards, stories } = project;
  const live = liveText(project);
  const worked = lastWorkedText(project.lastActivityAt, now);
  const size = storageText(project.storage);
  const toKingdom = kingdomChip(kingdom);
  const where = project.elsewhere ? project.path.replace(/[\\/][^\\/]*$/, '') : '';
  return (
    <li className="rp-tile">
      <button
        type="button"
        className={`card clickable rp-main${project.needsMe ? ' attention' : ''}`}
        onClick={onOpen}
        title={`${project.path}${live === null ? '' : `\n${live}`}`}
        aria-label={`${project.name}${project.isFavourite ? ', favourite' : ''}${project.needsMe ? ', needs you' : ''}`}
      >
        <span className="rp-top">
          <LiveDot project={project} />
          <span className="rp-name ellipsis">{project.name}</span>
          {project.isFavourite && <Icon name="star" size={12} filled className="rp-star" />}
        </span>

        <span className="rp-chips">
          {project.hasScrum ? (
            <Chip tone="info" title="ai-scrum version">
              ai-scrum{scrum?.version != null ? ` ${scrum.version}` : ''}
            </Chip>
          ) : (
            <Chip tone="muted">no ai-scrum</Chip>
          )}
          {project.isWsl && <Chip title="Runs on WSL">WSL</Chip>}
          {toKingdom !== null && (
            <Chip tone="info" title={toKingdom.title}>
              {toKingdom.text}
            </Chip>
          )}
          {(scrum?.intakeOpen ?? 0) > 0 && (
            <Chip tone="info" title="Ideas waiting in the project's intake">
              {plural(scrum?.intakeOpen ?? 0, 'idea')}
            </Chip>
          )}
          {project.needsMe && (
            <Chip tone="warn" title={needsTitle(project)}>
              needs you
            </Chip>
          )}
        </span>

        <span className="rp-where">
          <span className="ellipsis" title={project.branch ?? undefined}>
            {project.branch !== null ? (
              <>
                <Icon name="branch" size={12} />
                {project.branch}
              </>
            ) : (
              <span className="rp-faint">no branch</span>
            )}
            {where !== '' && <span className="rp-faint rp-parent"> in {where}</span>}
          </span>
          {worked !== null && (
            <span className="rp-worked tabular" title={`Last worked on ${formatDateTime(project.lastActivityAt)}`}>
              {worked}
            </span>
          )}
        </span>

        {project.error !== null ? (
          <span className="rp-band rp-bad ellipsis" title={project.error}>
            <Icon name="alert" size={12} /> could not read
          </span>
        ) : (
          scrum !== null && (
            <span className="rp-band ellipsis" title={scrum.bandLine}>
              {scrum.bandLine === '' ? 'no sprint' : scrum.bandLine}
            </span>
          )
        )}

        {progress !== null && (
          <span className="rp-prog">
            <Progress value={progress.done} max={progress.total} tone={progress.done >= progress.total ? 'ok' : undefined} />
            <span className="rp-prog-text">
              <span className="ellipsis tabular">{progress.label}</span>
              {project.milestone !== null && (
                <span className="ellipsis rp-faint" title={project.milestone}>
                  {project.milestone}
                </span>
              )}
            </span>
          </span>
        )}

        <span className="rp-foot">
          {project.hasScrum ? (
            <>
              <span className={`ellipsis tabular${cards.holding > 0 ? ' rp-amber' : cards.open === 0 ? ' rp-faint' : ''}`}>
                {cards.open === 0
                  ? 'no cards'
                  : cards.holding > 0
                    ? `${plural(cards.open, 'card')} - ${cards.holding} hold work`
                    : plural(cards.open, 'card')}
              </span>
              <span className="ellipsis tabular rp-right" title="Open stories, and those in no sprint">
                {stories.open === 0 ? (
                  <span className="rp-faint">no open stories</span>
                ) : (
                  <>
                    {stories.open} open
                    {stories.unassigned > 0 && <span className="rp-faint"> - {stories.unassigned} unassigned</span>}
                  </>
                )}
                {size !== null && (
                  <span className="rp-size rp-faint" title={size.long}>
                    {size.short}
                  </span>
                )}
              </span>
            </>
          ) : (
            <span className="ellipsis rp-faint">{live ?? 'Plain folder'}</span>
          )}
        </span>
      </button>

      <span className="rp-actions">
        <button
          type="button"
          className={`icon-btn${project.isFavourite ? ' on' : ''}`}
          title={project.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
          aria-label={`${project.isFavourite ? 'Remove' : 'Add'} ${project.name} ${project.isFavourite ? 'from' : 'to'} favourites`}
          aria-pressed={project.isFavourite}
          onClick={onFavourite}
        >
          <Icon name="star" filled={project.isFavourite} />
        </button>
        <button type="button" className="icon-btn" title="Open in VS Code" aria-label={`Open ${project.name} in VS Code`} onClick={onVsCode}>
          <Icon name="vscode" />
        </button>
        <button type="button" className="icon-btn" title="Open folder" aria-label={`Open the folder of ${project.name}`} onClick={onFolder}>
          <Icon name="folder" />
        </button>
      </span>
    </li>
  );
}
