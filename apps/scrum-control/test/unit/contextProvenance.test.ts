/**
 * `contextBarTitle` (story 005, D5) - the provenance-dependent tooltip wording extracted from
 * `ContextBar.tsx` so it can be unit tested (this project's `test/unit/` has no
 * component-testing library). Covers both `windowSource` values ('exact' and 'estimated').
 */

import { describe, expect, it } from 'vitest';
import { contextBarTitle } from '../../src/renderer/lib/contextProvenance.ts';

describe('contextBarTitle', () => {
  it('labels an exact window as coming from the fetched model table', () => {
    const title = contextBarTitle(
      { windowSource: 'exact', used: 180_000, window: 1_000_000 },
      18,
      'below 60 %',
    );
    expect(title).toBe(
      'Context pressure ≈ 18 % (below 60 %) — 180k of 1.00M. Exact: window from the fetched model table.',
    );
  });

  it('labels an estimated window as an assumed size', () => {
    const title = contextBarTitle(
      { windowSource: 'estimated', used: 180_000, window: 1_000_000 },
      18,
      'below 60 %',
    );
    expect(title).toBe('Context pressure ≈ 18 % (below 60 %) — 180k of an assumed 1.00M. Estimate.');
  });
});
