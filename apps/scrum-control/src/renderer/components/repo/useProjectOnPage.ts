/**
 * What a page about one project works with (the project page and the story page): the project
 * as the hub knows it, so the head is there the moment the page opens, and its detail from
 * `getProjectDetail` - on open, every 15 s while shown, and again when the project's own state
 * changed (a cheap fingerprint, not every 5 s beat).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectDetail } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { useAppData } from '../../data.tsx';
import { lastActivityByProject } from '../../lib/activityModel.ts';
import { hubProjects, projectFingerprint, type HubProject } from '../../lib/repoModel.ts';

/** How often the detail is read again while the page is shown. */
const DETAIL_REFRESH_MS = 15_000;

export type ProjectLoad = 'loading' | 'ready' | 'missing' | 'failed';

export interface ProjectOnPage {
  /** Null until the hub or the first read knows the project. */
  project: HubProject | null;
  detail: ProjectDetail | null;
  load: ProjectLoad;
  /** Reads the detail again now. */
  read: () => void;
}

export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable="true"]');

export function useProjectOnPage(projectKey: string): ProjectOnPage {
  const { projects, repo, later, favourites, activity, now } = useAppData();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [load, setLoad] = useState<ProjectLoad>('loading');

  const extras = useMemo(() => ({ favourites, lastActivity: lastActivityByProject(activity) }), [favourites, activity]);
  const hub = useMemo(
    () => hubProjects(projects, repo.projects, later, now, extras).find((project) => project.key === projectKey) ?? null,
    [projects, repo.projects, later, now, extras, projectKey],
  );
  // Until the hub knows the project (a page opened from a message), the detail's own project stands in.
  const project = useMemo(
    () => hub ?? (detail === null ? null : (hubProjects([], [detail.project], later, now, extras)[0] ?? null)),
    [hub, detail, later, now, extras],
  );
  const fingerprint = projectFingerprint(hub);

  // The newest read wins: an answer for an older request is dropped.
  const request = useRef(0);
  const read = useCallback((): void => {
    const mine = ++request.current;
    api.getProjectDetail(projectKey).then(
      (result) => {
        if (mine !== request.current) return;
        setDetail(result);
        setLoad(result === null ? 'missing' : 'ready');
      },
      () => {
        if (mine !== request.current) return;
        setLoad((current) => (current === 'ready' ? current : 'failed'));
      },
    );
  }, [projectKey]);

  useEffect(() => {
    read();
  }, [read, fingerprint]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) read();
    }, DETAIL_REFRESH_MS);
    return () => {
      clearInterval(timer);
      request.current++;
    };
  }, [read]);

  return { project, detail, load, read };
}

/** Esc and Alt+Left go one level up, unless the owner is typing. */
export function useBackKey(back: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const isBack = (event.key === 'Escape' && !event.altKey) || (event.key === 'ArrowLeft' && event.altKey);
      if (!isBack || event.defaultPrevented || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      event.preventDefault();
      back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back]);
}
