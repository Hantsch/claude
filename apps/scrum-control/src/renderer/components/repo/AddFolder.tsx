/**
 * Where to look for projects: the folders the active projects live in as one-click buttons, and
 * a folder dialog. Both add the folder to the settings; main then rescans on its own.
 */

import { useState } from 'react';
import type { RootSuggestion } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { Icon } from '../ui/Icon.tsx';

/** Adds a folder to the repository roots in the settings. */
export async function addRoot(path: string): Promise<void> {
  const settings = await api.getSettings();
  if (settings.repositories.roots.includes(path)) return;
  await api.setSettings({ ...settings, repositories: { roots: [...settings.repositories.roots, path] } });
}

export function AddFolder({
  suggestions,
  label = 'Choose folder...',
  primary = true,
}: {
  suggestions: readonly RootSuggestion[];
  label?: string;
  primary?: boolean;
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = (get: () => Promise<string | null>): void => {
    setBusy(true);
    setError(null);
    get()
      .then(async (path) => {
        if (path !== null) await addRoot(path);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <>
      {suggestions.slice(0, 4).map((suggestion) => (
        <button
          key={suggestion.path}
          type="button"
          className="btn rp-suggest"
          disabled={busy}
          title={suggestion.path}
          onClick={() => add(() => Promise.resolve(suggestion.path))}
        >
          <Icon name="folder" />
          <span className="ellipsis">{suggestion.path}</span>
          <span className="pill">{suggestion.projectCount}</span>
        </button>
      ))}
      <button type="button" className={`btn${primary ? ' primary' : ''}`} disabled={busy} onClick={() => add(() => api.pickFolder())}>
        <Icon name="plus" />
        {label}
      </button>
      {error !== null && (
        <span className="rp-inline-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
