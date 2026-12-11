/**
 * What the Projects view and a project's page show of the bridge to the court (CONCEPT §15): only
 * while the bridge is on (an address, a key and its switch in Settings), and for one project what the owner decided -
 * reported or not, sensitive or not. Pure, so it is tested without a window.
 */

import type { BridgeView } from '../../shared/ipc.ts';
import { formatAge, formatDateTime } from './format.ts';

/** The bridge has an address and a key and is switched on: only then is anything of it shown in Projects. */
export function bridgeOn(view: BridgeView | null): view is BridgeView {
  return view !== null && view.address !== '' && view.hasKey && view.enabled;
}

export interface KingdomMark {
  ticked: boolean;
  sensitive: boolean;
  /** The bridge's last report that arrived (ms since the epoch), and the last failure in words. */
  lastOkAt: number | null;
  lastError: string | null;
}

/**
 * The bridge's view of one project; null when the bridge is off or the project is none it could
 * report (no ai-scrum, or not found in the development folders).
 */
export function kingdomMark(view: BridgeView | null, projectKey: string): KingdomMark | null {
  if (!bridgeOn(view)) return null;
  const row = view.projects.find((project) => project.key === projectKey);
  if (row === undefined) return null;
  return {
    ticked: row.ticked,
    sensitive: row.sensitive,
    lastOkAt: view.lastOkAt,
    lastError: view.lastError,
  };
}

/** The tile's chip: only a project that is ticked gets one, so the grid stays quiet. */
export function kingdomChip(mark: KingdomMark | null): { text: string; title: string } | null {
  if (mark === null || !mark.ticked) return null;
  return mark.sensitive
    ? { text: 'kingdom - sensitive', title: 'Reported to the kingdom, marked sensitive' }
    : { text: 'kingdom', title: 'Reported to the kingdom' };
}

export interface KingdomStatus {
  /** The chip in the page's head: `kingdom - reported 2m ago`. */
  text: string;
  /** A `Chip` tone. */
  tone: 'ok' | 'bad' | 'info' | 'muted';
  /** The first line of the panel behind the chip. */
  headline: string;
  /** When the last report arrived, in full; null when none has. */
  lastReport: string | null;
  /** Why the last report failed; only while the project is reported. */
  error: string | null;
}

/** The project's state at the court for the page's head, at `now`. */
export function kingdomStatus(mark: KingdomMark, now: number): KingdomStatus {
  const sensitive = mark.sensitive ? ' - sensitive' : '';
  const lastReport = mark.lastOkAt === null ? null : formatDateTime(mark.lastOkAt);
  if (!mark.ticked) {
    return { text: `kingdom - not reported${sensitive}`, tone: 'muted', headline: 'This project is not reported to the kingdom.', lastReport: null, error: null };
  }
  if (mark.lastError !== null) {
    return { text: `kingdom - failing${sensitive}`, tone: 'bad', headline: 'Reported to the kingdom, but the last report failed.', lastReport, error: mark.lastError };
  }
  if (mark.lastOkAt === null) {
    return { text: `kingdom - waiting${sensitive}`, tone: 'info', headline: 'Reported to the kingdom; no report has arrived yet.', lastReport: null, error: null };
  }
  return {
    text: `kingdom - ${formatAge(Math.max(0, now - mark.lastOkAt))}${sensitive}`,
    tone: 'ok',
    headline: 'Reported to the kingdom.',
    lastReport,
    error: null,
  };
}
