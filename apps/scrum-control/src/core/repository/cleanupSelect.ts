/**
 * Which history a cleanup request selects (CONCEPT §14). In a file of its own, without imports,
 * because main decides with it what goes and the dialog shows with it what would go.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** The ages the dialog offers, in days; 0 = any age. Main accepts no other. */
export const CLEANUP_AGES: readonly number[] = [0, 30, 90, 180, 365];

/** The history a request selects: its kinds, and only what was last written at least that many days ago. */
export function selectCleanup<T extends { kind: string; at: number }>(
  history: readonly T[],
  request: { kinds: readonly string[]; olderThanDays: number },
  now: number,
): T[] {
  const kinds = new Set(request.kinds);
  const before = request.olderThanDays > 0 ? now - request.olderThanDays * DAY_MS : Number.POSITIVE_INFINITY;
  return history.filter((item) => kinds.has(item.kind) && item.at <= before);
}
