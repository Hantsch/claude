/**
 * Provenance-dependent wording of `ContextBar.tsx` (story 005, D5): the bar branches on
 * `windowSource` to say whether the window came from the fetched model table (`'exact'`) or is
 * an assumed guess (`'estimated'`). Pulling that branch out into plain functions here — rather than leaving it
 * inline in JSX — makes the wording unit-testable: this project's `test/unit/` has no
 * component-testing library, so JSX-embedded string logic cannot otherwise be exercised.
 */

import type { ContextPressure } from '../../shared/ipc.ts';
import { formatTokens } from './format.ts';

/**
 * The `ContextBar` row tooltip (D5): the provenance in one sentence that also carries the
 * percentage and band, since the row itself has no separate detail line.
 */
export function contextBarTitle(
  context: Pick<ContextPressure, 'windowSource' | 'used' | 'window'>,
  percent: number,
  bandLabel: string,
): string {
  const head = `Context pressure ≈ ${percent} % (${bandLabel}) — `;
  return context.windowSource === 'exact'
    ? `${head}${formatTokens(context.used)} of ${formatTokens(context.window)}. Exact: window from the fetched model table.`
    : `${head}${formatTokens(context.used)} of an assumed ${formatTokens(context.window)}. Estimate.`;
}
