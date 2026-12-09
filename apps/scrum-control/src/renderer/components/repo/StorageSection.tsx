/**
 * What a project's ai-scrum files weigh, and the cleanup (CONCEPT §14). The section shows the
 * four folders with the part of each that is history; "Clean up" opens a dialog in which the
 * owner picks kinds and an age and sees what would go. Nothing is removed without that click,
 * and what goes is decided by main from a fresh read - the dialog only previews it.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CleanupPlan, CleanupResult, StorageKind, StorageSummary } from '../../../shared/ipc.ts';
import { CLEANUP_AGES } from '../../../core/repository/cleanupSelect.ts';
import { api } from '../../api.ts';
import { formatAge, formatBytes } from '../../lib/format.ts';
import { AGE_LABEL, HISTORY_LABEL, ITEM_LABEL, KEPT_LABEL, cleanupPreview, storageRows } from '../../lib/storyModel.ts';
import { Icon } from '../ui/Icon.tsx';
import { Section } from './PageSections.tsx';
import { SkeletonLines } from './RoadmapSection.tsx';
import '../../story.css';

const KINDS: readonly StorageKind[] = ['stories', 'sprints', 'cards', 'prototypes'];
/** How many of the items that would go are listed; the rest is a count. */
const LISTED = 120;
const DEFAULT_AGE = 30;

export function StorageSection({
  projectKey,
  projectName,
  storage,
  onCleaned,
}: {
  projectKey: string;
  projectName: string;
  storage: StorageSummary | null;
  /** Called after a cleanup, so the page reads the project again. */
  onCleaned: () => void;
}): React.JSX.Element {
  const [isOpen, setOpen] = useState(false);
  const rows = storage === null ? [] : storageRows(storage);
  return (
    <Section
      title="Storage"
      className="rp-storage"
      aside={
        storage !== null && storage.files > 0 ? (
          <span className="rp-faint tabular" title={`Measured ${formatAge(Math.max(0, Date.now() - storage.measuredAt))}`}>
            {formatBytes(storage.bytes)} in {storage.files} {storage.files === 1 ? 'file' : 'files'}
          </span>
        ) : undefined
      }
    >
      {storage === null ? (
        <SkeletonLines count={2} />
      ) : rows.length === 0 ? (
        <p className="rp-quiet">No ai-scrum files yet.</p>
      ) : (
        <>
          <ul className="sg-rows">
            {rows.map((row) => (
              <li key={row.kind} className="sg-row">
                <span className="sg-name">{row.label}</span>
                <span className="sg-bar" aria-hidden="true">
                  <span className="sg-fill" style={{ width: `${row.percent}%` }}>
                    <span className="sg-history" style={{ width: `${row.historyPercent}%` }} />
                  </span>
                </span>
                <span className="sg-size tabular">{row.size}</span>
                <span className="sg-note rp-faint tabular">
                  {row.files} {row.files === 1 ? 'file' : 'files'}
                  {row.history !== null && ` - ${row.history} history`}
                </span>
              </li>
            ))}
          </ul>
          <p className="rp-sectionfoot">
            <span>
              {storage.historyBytes > 0
                ? `${formatBytes(storage.historyBytes)} is history: finished work whose short record stays when it is cleaned up.`
                : 'Nothing to clean up: no finished work is kept in full.'}
            </span>
            <button type="button" className="btn small" disabled={storage.historyBytes === 0} onClick={() => setOpen(true)}>
              <Icon name="trash" size={14} />
              Clean up...
            </button>
          </p>
        </>
      )}
      {isOpen && (
        <CleanupDialog
          projectKey={projectKey}
          projectName={projectName}
          onClose={(cleaned) => {
            setOpen(false);
            if (cleaned) onCleaned();
          }}
        />
      )}
    </Section>
  );
}

function CleanupDialog({
  projectKey,
  projectName,
  onClose,
}: {
  projectKey: string;
  projectName: string;
  /** `cleaned`: something was removed while the dialog was open. */
  onClose: (cleaned: boolean) => void;
}): React.JSX.Element {
  const [plan, setPlan] = useState<CleanupPlan | null>(null);
  const [isReading, setReading] = useState(true);
  const [kinds, setKinds] = useState<StorageKind[]>(['stories', 'sprints', 'cards']);
  const [days, setDays] = useState(DEFAULT_AGE);
  const [isBusy, setBusy] = useState(false);
  const [result, setResult] = useState<CleanupResult | null>(null);
  const [cleaned, setCleaned] = useState(false);
  // The clock the ages are measured against: taken when the plan was read.
  const [readAt, setReadAt] = useState(() => Date.now());

  const read = useCallback((): void => {
    setReading(true);
    api.getCleanupPlan(projectKey).then(
      (next) => {
        setPlan(next);
        setReadAt(Date.now());
        setReading(false);
      },
      () => {
        setPlan(null);
        setReading(false);
      },
    );
  }, [projectKey]);
  useEffect(read, [read]);

  const preview = useMemo(() => cleanupPreview(plan?.items ?? [], { kinds, olderThanDays: days }, readAt), [plan, kinds, days, readAt]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || isBusy) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose(cleaned);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, cleaned, isBusy]);

  const toggle = (kind: StorageKind): void =>
    setKinds((current) => (current.includes(kind) ? current.filter((entry) => entry !== kind) : [...current, kind]));

  const clean = (): void => {
    setBusy(true);
    setResult(null);
    api.cleanUpProject(projectKey, { kinds, olderThanDays: days }).then(
      (next) => {
        setResult(next);
        if (next.removed > 0) setCleaned(true);
        setBusy(false);
        read();
      },
      (error: unknown) => {
        setResult({ ok: false, message: error instanceof Error ? error.message : String(error), removed: 0, bytes: 0 });
        setBusy(false);
      },
    );
  };

  const bin = plan?.bin ?? 'bin';
  const blocked = plan?.blocked ?? null;
  const count = preview.items.length;

  return (
    <div className="dlg-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !isBusy && onClose(cleaned)}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={`Clean up ${projectName}`}>
        <header className="dlg-head">
          <h2>Clean up {projectName}</h2>
          <button type="button" className="icon-btn" aria-label="Close" disabled={isBusy} onClick={() => onClose(cleaned)}>
            <Icon name="x" />
          </button>
        </header>

        <div className="dlg-body">
          <p className="dlg-lead">
            Removes finished work only, and only what you tick. Counts and numbering stay as they are. The files go to the {bin}, nothing is
            deleted for good; the removal then shows up in the project's git state for you to commit, and the full text stays in the git
            history. Keep the stories of a release that is not out yet: the release check reads them.
          </p>

          {isReading && plan === null ? (
            <SkeletonLines count={4} />
          ) : plan === null ? (
            <p className="rp-quiet">The project could not be read.</p>
          ) : (
            <>
              {blocked !== null && (
                <div className="rp-warning dlg-blocked" role="status">
                  <Icon name="alert" size={14} />
                  <span>{blocked}</span>
                </div>
              )}

              <div className="dlg-age">
                <span className="rp-label">Age</span>
                <div className="seg" role="group" aria-label="How old an item has to be">
                  {CLEANUP_AGES.map((age) => (
                    <button key={age} type="button" className={days === age ? 'on' : ''} aria-pressed={days === age} onClick={() => setDays(age)}>
                      {AGE_LABEL[age] ?? `${age} days`}
                    </button>
                  ))}
                </div>
              </div>

              <ul className="dlg-kinds">
                {KINDS.map((kind) => {
                  const there = preview.perKind[kind];
                  return (
                    <li key={kind}>
                      <label className={`dlg-kind${there.items === 0 ? ' none' : ''}`}>
                        <input type="checkbox" checked={kinds.includes(kind) && there.items > 0} disabled={there.items === 0 || isBusy} onChange={() => toggle(kind)} />
                        <span className="dlg-kind-text">
                          <span>{HISTORY_LABEL[kind]}</span>
                          <span className="rp-faint">{KEPT_LABEL[kind]}</span>
                        </span>
                        <span className="tabular rp-faint">
                          {there.items === 0 ? 'nothing' : `${there.items} - ${formatBytes(there.bytes)}`}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>

              {count > 0 && (
                <div className="dlg-list" aria-label="What would be removed">
                  {preview.items.slice(0, LISTED).map((item) => (
                    <div key={`${item.kind}:${item.id}`} className="dlg-item">
                      <span className="rp-mini">{ITEM_LABEL[item.kind]}</span>
                      <span className="mono rp-id">{item.id}</span>
                      <span className="ellipsis" title={item.title}>
                        {item.title}
                      </span>
                      <span className="rp-faint tabular">{formatAge(Math.max(0, readAt - item.at))}</span>
                      <span className="tabular">{formatBytes(item.bytes)}</span>
                    </div>
                  ))}
                  {count > LISTED && <div className="dlg-item rp-faint">and {count - LISTED} more</div>}
                </div>
              )}
            </>
          )}

          {result !== null && (
            <div className={`dlg-result${result.ok ? '' : ' bad'}`} role="status">
              <Icon name={result.ok ? 'check' : 'alert'} size={14} />
              <span>{result.message}</span>
            </div>
          )}
        </div>

        <footer className="dlg-foot">
          <span className="rp-faint tabular">
            {count === 0 ? 'Nothing chosen' : `${count} ${count === 1 ? 'item' : 'items'}, ${preview.files} ${preview.files === 1 ? 'file' : 'files'}, ${formatBytes(preview.bytes)}`}
          </span>
          <button type="button" className="btn" disabled={isBusy} onClick={() => onClose(cleaned)}>
            {cleaned ? 'Close' : 'Cancel'}
          </button>
          <button type="button" className="btn danger" disabled={isBusy || count === 0 || blocked !== null || plan === null} onClick={clean}>
            <Icon name="trash" size={14} />
            {isBusy ? 'Moving...' : `Move to the ${bin}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
