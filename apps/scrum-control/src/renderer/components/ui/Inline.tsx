/**
 * A line of a project's markdown, inline: code spans, bold, struck text, and a link shown by its text (the
 * app follows no link out of a project file). With `onCopy`, a code span copies on a click.
 */

import { inlineParts } from '../../lib/inboxModel.ts';

export function Inline({ text, onCopy }: { text: string; onCopy?: (code: string) => void }): React.JSX.Element {
  return (
    <>
      {inlineParts(text).map((part, index) =>
        part.type === 'code' ? (
          onCopy ? (
            <code key={index} className="cmd" title="Click to copy" onClick={(event) => { event.stopPropagation(); onCopy(part.text); }}>
              {part.text}
            </code>
          ) : (
            <code key={index}>{part.text}</code>
          )
        ) : part.type === 'bold' ? (
          <b key={index}>{part.text}</b>
        ) : part.type === 'strike' ? (
          <s key={index}>{part.text}</s>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
