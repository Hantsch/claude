/**
 * The bridge's view for the Projects view and a project's page, kept current by main's
 * `bridgeChanged` broadcast, and the owner's mark on one project. The key never reaches here.
 */

import { useCallback, useEffect, useState } from 'react';
import type { BridgeMark, BridgeView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';

export function useBridge(): { view: BridgeView | null; mark: (projectKey: string, mark: BridgeMark) => void } {
  const [view, setView] = useState<BridgeView | null>(null);
  useEffect(() => {
    let alive = true;
    void api.getBridge().then((next) => {
      if (alive) setView(next);
    });
    const off = api.onBridgeChanged(setView);
    return () => {
      alive = false;
      off();
    };
  }, []);
  const mark = useCallback((projectKey: string, next: BridgeMark): void => {
    void api.markBridgeProject(projectKey, next).then(setView);
  }, []);
  return { view, mark };
}
