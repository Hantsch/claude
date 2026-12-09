/**
 * A design prototype of a story, shown where the story is read (CONCEPT §13): its pages in a
 * frame the owner can click through, a row of its pages to jump between, and its record. The
 * frame loads from `scrum-proto://`, which main answers from the project's prototypes folder;
 * it is sandboxed and offline - a page gets its own files and nothing from the network.
 */

import { useEffect, useState } from 'react';
import type { ProjectActionResult, PrototypeView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { sectionEntries } from '../../lib/storyModel.ts';
import { Chip } from '../ui/Chip.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Entries } from './StoryBlocks.tsx';
import type { ChipTone } from '../../lib/repoModel.ts';

const STATUS_TONE: Record<string, ChipTone> = { approved: 'ok', 'flow-approved': 'info', draft: 'muted', stopped: 'bad' };

export function PrototypeCard({
  projectKey,
  storyId,
  prototype,
  run,
}: {
  projectKey: string;
  storyId: string;
  prototype: PrototypeView;
  run: (action: () => Promise<ProjectActionResult | void>, okText: string) => void;
}): React.JSX.Element {
  const [page, setPage] = useState(0);
  // Counts every jump, so choosing the page that is shown loads it again from its start.
  const [visit, setVisit] = useState(0);
  const [isLarge, setLarge] = useState(false);
  // A link out of the prototype was refused: the page to show again, and where the link pointed.
  const [refused, setRefused] = useState<{ back: string; link: string } | null>(null);
  const pages = prototype.pages;
  const shown = pages[Math.min(page, pages.length - 1)];
  // The frame's address: the chosen page, or the page it was on when a link out was refused.
  const src = shown === undefined ? null : (refused?.back ?? shown.url);

  // The refusal leaves the frame empty, so it is created again on the page it was on.
  useEffect(() => {
    if (src === null) return;
    return api.onPrototypeRefused((refusal) => {
      if (refusal.entry !== src || !refusal.back.startsWith('scrum-proto://')) return;
      setRefused({ back: refusal.back, link: refusal.link });
      setVisit((count) => count + 1);
    });
  }, [src]);

  // Esc leaves the large view before it leaves the page.
  useEffect(() => {
    if (!isLarge) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setLarge(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isLarge]);

  const go = (index: number): void => {
    setPage(index);
    setRefused(null);
    setVisit((count) => count + 1);
  };

  return (
    <section className={`card st-proto${isLarge ? ' large' : ''}`} aria-label={`Prototype ${prototype.title}`}>
      <div className="card-head">
        <h2 className="card-title ellipsis" title={prototype.title}>
          {prototype.title}
        </h2>
        {prototype.status !== null && <Chip tone={STATUS_TONE[prototype.status] ?? 'muted'}>{prototype.status}</Chip>}
        <div className="rp-aside">
          {shown !== undefined && (
            <button type="button" className="btn small ghost" title="Load the page again from its start" onClick={() => go(page)}>
              <Icon name="refresh" size={14} />
              Restart
            </button>
          )}
          <button
            type="button"
            className="btn small ghost"
            title="Open in the system's browser"
            onClick={() => run(() => api.openPrototype(projectKey, storyId, prototype.id, shown === undefined ? -1 : page), 'Opened')}
          >
            <Icon name="external" size={14} />
            Open outside
          </button>
          {shown !== undefined && (
            <button type="button" className="btn small" onClick={() => setLarge(!isLarge)} title={isLarge ? 'Back to the story (Esc)' : 'Use the whole window'}>
              <Icon name={isLarge ? 'restore' : 'maximize'} size={14} />
              {isLarge ? 'Smaller' : 'Larger'}
            </button>
          )}
        </div>
      </div>

      {pages.length > 1 && (
        <div className="st-proto-pages" role="tablist" aria-label="Pages of the prototype">
          {pages.map((entry, index) => (
            <button
              key={entry.path}
              type="button"
              role="tab"
              aria-selected={index === page}
              className={index === page ? 'on' : ''}
              title={entry.path}
              onClick={() => go(index)}
            >
              {entry.title}
            </button>
          ))}
        </div>
      )}

      {refused !== null && refused.link !== '' && (
        <p className="st-proto-note" role="status">
          <Icon name="alert" size={14} />
          <span>
            A link to <b>{refused.link}</b> was not followed: a prototype is shown offline. "Open outside" shows it in
            your browser, where its links work.
          </span>
          <button type="button" className="icon-btn" aria-label="Dismiss" title="Dismiss" onClick={() => setRefused({ ...refused, link: '' })}>
            <Icon name="close" size={12} />
          </button>
        </p>
      )}

      {shown !== undefined && src !== null ? (
        <iframe
          key={`${src}#${visit}`}
          className="st-proto-frame"
          src={src}
          title={`${prototype.title}: ${shown.title}`}
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerPolicy="no-referrer"
        />
      ) : (
        <p className="rp-quiet">This prototype has no page to show here; its record follows.</p>
      )}

      {!isLarge && prototype.doc !== null && prototype.doc.sections.length > 0 && (
        <div className="st-proto-doc">
          {prototype.doc.sections.map((section, index) => (
            <div key={index} className="st-proto-part">
              {section.title !== '' && <h3 className="rp-label">{section.title}</h3>}
              <Entries entries={sectionEntries(section.blocks)} />
            </div>
          ))}
        </div>
      )}

      {!isLarge && (
        <p className="st-proto-foot rp-faint">
          <span className="mono ellipsis" title={prototype.path}>
            {prototype.path}
          </span>
          {shown !== undefined && <span>Shown offline: a page gets its own files, nothing from the network.</span>}
        </p>
      )}
    </section>
  );
}
