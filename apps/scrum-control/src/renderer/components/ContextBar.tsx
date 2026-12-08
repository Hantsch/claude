/**
 * Row-sized context-pressure indicator (F9, §6.4).
 *
 * The context estimate of a session, compressed to one grid cell so a session row answers
 * "how much room is left in that session" without a click - that is the number you steer by
 * when deciding which session to go back to first.
 *
 * Colour comes from the shared band table, so every surface that shows a band agrees.
 */

import type { ContextPressure } from '../../shared/ipc.ts';
import { BAND_COLOR_VAR, BAND_LABEL } from '../../shared/presentation.ts';
import { contextBarTitle } from '../lib/contextProvenance.ts';
import { formatTokens } from '../lib/format.ts';

export function ContextBar({
  context,
  showValue = true,
  valueFormat = 'percent',
}: {
  context: ContextPressure | null;
  /** False in a narrow place: the bar alone carries the message. */
  showValue?: boolean;
  /** 'tokens' shows the absolute used-token count instead of the percentage; the tooltip is unaffected. */
  valueFormat?: 'percent' | 'tokens';
}): React.JSX.Element {
  if (!context) {
    return (
      <span className="ctx empty" title="No usage recorded in the transcript tail yet.">
        —
      </span>
    );
  }

  const percent = Math.min(100, Math.round(context.ratio * 100));
  return (
    <span
      className="ctx"
      title={contextBarTitle(context, percent, BAND_LABEL[context.band])}
    >
      <span className="ctx-bar">
        <span
          className="ctx-fill"
          style={{ width: `${percent}%`, background: `var(${BAND_COLOR_VAR[context.band]})` }}
        />
      </span>
      {showValue && (
        <span className="ctx-value">
          {valueFormat === 'tokens' ? formatTokens(context.used) : `${percent}%`}
        </span>
      )}
    </span>
  );
}
