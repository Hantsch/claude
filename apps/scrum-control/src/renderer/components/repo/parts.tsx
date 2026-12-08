/**
 * Small pieces the hub and the project page share: the live dot of a project and the short
 * confirmation (or failure) that follows an action.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectActionResult } from '../../../shared/ipc.ts';
import type { HubProject } from '../../lib/repoModel.ts';

/** The state dot of a project: pulsing blue while a session works, amber when it needs the owner, green when open, a ring when idle. */
export function LiveDot({ project }: { project: HubProject }): React.JSX.Element {
  if (!project.isActive) return <span className="rp-dot off" aria-hidden="true" />;
  const tone = project.workingSessions > 0 ? 'info pulse' : project.needsMe ? 'warn halo' : 'ok';
  return <span className={`dot sm ${tone}`} aria-hidden="true" />;
}

export interface Flash {
  ok: boolean;
  text: string;
}

/**
 * Runs an action and keeps its outcome for a few seconds: `okText` after a success, the
 * message of a failure verbatim. A failure stays a little longer than a confirmation.
 */
export function useFlash(): { flash: Flash | null; run: (action: () => Promise<ProjectActionResult | void>, okText: string) => void } {
  const [flash, setFlash] = useState<Flash | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const show = useCallback((next: Flash): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    setFlash(next);
    timer.current = setTimeout(() => setFlash(null), next.ok ? 3_000 : 8_000);
  }, []);
  const run = useCallback(
    (action: () => Promise<ProjectActionResult | void>, okText: string): void => {
      action().then(
        (result) => {
          if (result !== undefined && !result.ok) show({ ok: false, text: result.message });
          else show({ ok: true, text: okText });
        },
        (error: unknown) => show({ ok: false, text: error instanceof Error ? error.message : String(error) }),
      );
    },
    [show],
  );
  return { flash, run };
}
