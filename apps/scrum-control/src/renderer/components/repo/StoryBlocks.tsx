/**
 * A story's text as a page shows it: paragraphs, checklists with their labels, nested points,
 * code. The blocks come from the one parser; nothing here knows the file format.
 */

import type { StoryBlockView } from '../../../shared/ipc.ts';
import type { SectionEntry, StoryRow } from '../../lib/storyModel.ts';
import { Icon } from '../ui/Icon.tsx';
import { Inline } from '../ui/Inline.tsx';

/** The box of a list item: ticked, open, its number in a numbered list, or a plain point where the file has no box. */
function Mark({ block, ordinal }: { block: StoryBlockView; ordinal?: number }): React.JSX.Element {
  if (block.isChecked === null && block.isOrdered && ordinal !== undefined) {
    return <span className="st-mark number tabular">{ordinal}</span>;
  }
  if (block.isChecked === true) {
    return (
      <span className="st-mark done" role="img" aria-label="done">
        <Icon name="check" size={12} strokeWidth={2} />
      </span>
    );
  }
  if (block.isChecked === false) return <span className="st-mark open" role="img" aria-label="open" />;
  return <span className="st-mark point" aria-hidden="true" />;
}

/** Blocks under an item, or a section's loose text. */
export function Blocks({ blocks, onCopy }: { blocks: readonly StoryBlockView[]; onCopy?: (text: string) => void }): React.JSX.Element {
  return (
    <>
      {blocks.map((block, index) =>
        block.kind === 'code' ? (
          <pre key={index} className="st-code">
            {block.text}
          </pre>
        ) : block.kind === 'heading' ? (
          <h3 key={index} className="st-sub">
            <Inline text={block.text} />
          </h3>
        ) : block.kind === 'item' ? (
          <div key={index} className={`st-point d${Math.min(block.depth, 3)}`}>
            <Mark block={block} />
            <span className="st-text">
              {block.label !== null && <span className="st-label mono">{block.label}</span>}
              <Inline text={block.text} onCopy={onCopy} />
            </span>
          </div>
        ) : (
          <p key={index} className="st-para">
            <Inline text={block.text} onCopy={onCopy} />
          </p>
        ),
      )}
    </>
  );
}

function Row({ row, ordinal, onCopy }: { row: StoryRow; ordinal: number; onCopy?: (text: string) => void }): React.JSX.Element {
  const { block } = row;
  return (
    <li className={`st-row${block.isChecked === true ? ' done' : ''}`}>
      <Mark block={block} ordinal={ordinal} />
      {block.label !== null && <span className="st-label mono">{block.label}</span>}
      <div className="st-row-body">
        <div className="st-text">
          <Inline text={block.text} onCopy={onCopy} />
        </div>
        {row.details.length > 0 && (
          <div className="st-details">
            <Blocks blocks={row.details} onCopy={onCopy} />
          </div>
        )}
        {row.tests.map((test, index) => (
          <div key={index} className="st-test" title="The test that proves this criterion">
            <span className="st-test-tag">test</span>
            <div className="st-row-body">
              <div className="st-text">
                <Inline text={test.block.text} onCopy={onCopy} />
              </div>
              {test.details.length > 0 && (
                <div className="st-details">
                  <Blocks blocks={test.details} onCopy={onCopy} />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </li>
  );
}

/** A section's entries: runs of list items as one list, the notes between them as text. */
export function Entries({ entries, onCopy }: { entries: readonly SectionEntry[]; onCopy?: (text: string) => void }): React.JSX.Element {
  const groups: ({ type: 'rows'; rows: StoryRow[] } | { type: 'notes'; blocks: StoryBlockView[] })[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (entry.type === 'row') {
      if (last?.type === 'rows') last.rows.push(entry.row);
      else groups.push({ type: 'rows', rows: [entry.row] });
    } else if (last?.type === 'notes') last.blocks.push(entry.block);
    else groups.push({ type: 'notes', blocks: [entry.block] });
  }
  return (
    <>
      {groups.map((group, index) =>
        group.type === 'rows' ? (
          <ul key={index} className="st-rows">
            {group.rows.map((row, at) => (
              <Row key={at} row={row} ordinal={at + 1} onCopy={onCopy} />
            ))}
          </ul>
        ) : (
          <div key={index} className="st-notes">
            <Blocks blocks={group.blocks} onCopy={onCopy} />
          </div>
        ),
      )}
    </>
  );
}
