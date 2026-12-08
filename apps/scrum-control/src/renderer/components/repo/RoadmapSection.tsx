/** The roadmap of the project page: the phase, the milestones as a vertical timeline, the open topics. */

import type { ProjectScrumDetail } from '../../../core/repository/types.ts';
import type { ProjectScrumSummary } from '../../../core/scrum/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Section } from './PageSections.tsx';

export function SkeletonLines({ count }: { count: number }): React.JSX.Element {
  return (
    <div className="rp-skel" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} style={{ width: `${88 - ((index * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

export function RoadmapSection({
  scrum,
  detail,
  loading,
}: {
  scrum: ProjectScrumSummary;
  detail: ProjectScrumDetail | null;
  loading: boolean;
}): React.JSX.Element {
  const phase = scrum.phase !== null && /[\p{L}\p{N}]/u.test(scrum.phase) ? scrum.phase : null;
  return (
    <Section
      title="Roadmap"
      className="rp-roadmap"
      aside={
        scrum.milestonesTotal > 0 ? (
          <span className="rp-faint tabular">
            {scrum.milestonesDone}/{scrum.milestonesTotal} done
          </span>
        ) : undefined
      }
    >
      {phase !== null && (
        <p className="rp-phase ellipsis" title={phase}>
          <span className="rp-label">Phase</span> {phase}
        </p>
      )}
      {detail === null ? (
        loading ? (
          <SkeletonLines count={5} />
        ) : (
          <p className="rp-quiet">The roadmap could not be read.</p>
        )
      ) : detail.milestones.length === 0 ? (
        <p className="rp-quiet">The roadmap lists no milestones.</p>
      ) : (
        <ol className="rp-timeline">
          {detail.milestones.map((milestone) => (
            <li key={milestone.id} className={`rp-ms ${milestone.state}`} aria-current={milestone.state === 'current' ? 'step' : undefined}>
              <span className="rp-ms-mark" aria-hidden="true">
                {milestone.state === 'done' && <Icon name="check" size={12} strokeWidth={2} />}
              </span>
              <span className="rp-ms-body">
                <span className="rp-ms-head">
                  <span className="rp-ms-id mono">{milestone.id}</span>
                  <span className="rp-ms-name ellipsis" title={milestone.name}>
                    {milestone.name}
                  </span>
                  {milestone.state === 'current' && <span className="rp-now-tag">now</span>}
                </span>
                {milestone.state !== 'done' && milestone.sprints.length > 0 && (
                  <span className="rp-ms-sprints">
                    {[...new Set(milestone.sprints)].map((id) => (
                      <span key={id} className="rp-mini mono">
                        {id}
                      </span>
                    ))}
                  </span>
                )}
                {milestone.state !== 'done' && milestone.note !== '' && (
                  <span className="rp-ms-note" title={milestone.note}>
                    {milestone.note}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {detail !== null && detail.openTopics.length > 0 && (
        <div className="rp-topics">
          <h3 className="rp-label">Open topics</h3>
          <ul>
            {detail.openTopics.slice(0, 6).map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ul>
          {detail.openTopics.length > 6 && <p className="rp-sectionfoot rp-faint">+ {detail.openTopics.length - 6} more</p>}
        </div>
      )}
    </Section>
  );
}
