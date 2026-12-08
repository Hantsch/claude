/** Small hooks the views share: a media query as state, and a choice that survives a restart. */

import { useCallback, useEffect, useState } from 'react';

/** Whether a CSS media query matches right now; follows the window as it is resized. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = (): void => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

function readChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const stored = window.localStorage.getItem(key);
    return allowed.find((value) => value === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * One of a fixed set of choices (a sort order, a range), remembered in `localStorage` under
 * `key`. A stored value that is no longer a choice falls back to `fallback`.
 */
export function useStoredChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => readChoice(key, allowed, fallback));
  const set = useCallback(
    (next: T): void => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        /* storage unavailable: the choice lasts as long as the view */
      }
    },
    [key],
  );
  return [value, set];
}
