/**
 * Pure derivations for the Active view: whether a sprint runs, the milestone label, the
 * header's subtitle and the wording of a session row. Outside the JSX because vitest runs
 * without a DOM here.
 */

import type { SessionStatus } from '../../core/model/status.ts';
import { needsAttention } from '../../core/model/status.ts';
import type { SessionView, SubagentNode } from '../../core/model/types.ts';
import type { ProjectView } from '../../core/projects/types.ts';
import type { ProjectScrumSummary } from '../../core/scrum/types.ts';
import { STATUS_LABEL } from '../../shared/presentation.ts';
import { formatAge, formatDuration } from './format.ts';

/** A scrum project's sprint counts as running while it is in progress or its phase 4 still runs. */
export function sprintRunning(project: Pick<ProjectView, 'scrum'>): boolean {
  const scrum = project.scrum;
  return scrum !== null && (scrum.sprint !== null || scrum.releasing !== null);
}

export function milestoneLabel(scrum: ProjectScrumSummary | null): string | null {
  const milestone = scrum?.milestone;
  if (!milestone) return null;
  const id = milestone.id.trim();
  const name = milestone.name.trim();
  if (!name) return id || null;
  if (!id || name.toLowerCase().startsWith(id.toLowerCase())) return name;
  return `${id} ${name}`;
}

export function wslDistros(project: Pick<ProjectView, 'hosts'>): string[] {
  return project.hosts.flatMap((host) => (host.startsWith('wsl:') ? [host.slice(4)] : []));
}

/** `1 project`, `3 projects`. */
function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
 * The header's subtitle: `3 projects · 1 sprint running · 2 need you`. A part with a zero
 * count is left out; no project at all gives the plain description of the view.
 */
export function activeSubtitle(projects: readonly ProjectView[]): string {
  if (projects.length === 0) return 'Open VS Code windows and live sessions';
  const parts = [count(projects.length, 'project')];
  const running = projects.filter(sprintRunning).length;
  if (running > 0) parts.push(`${count(running, 'sprint')} running`);
  const attention = projects.filter((project) => project.needsAttention).length;
  if (attention > 0) parts.push(`${attention} ${attention === 1 ? 'needs' : 'need'} you`);
  return parts.join(' · ');
}

/** A session that finished or waits and that the owner has not acknowledged yet. */
export function isUnseen(session: Pick<SessionView, 'status' | 'seen'>): boolean {
  return needsAttention(session.status) && !session.seen;
}

/** "Mark all as seen" is offered while any live session is unseen. */
export function hasUnseen(projects: readonly Pick<ProjectView, 'sessions'>[]): boolean {
  return projects.some((project) => project.sessions.some(isUnseen));
}

/** Subagent runs in flight, counted through the whole tree. A background run that was only launched has no observable end and is not counted. */
export function runningSubagents(nodes: readonly SubagentNode[]): number {
  return nodes.reduce((sum, node) => sum + (node.status === 'running' ? 1 : 0) + runningSubagents(node.children), 0);
}

/** Statuses that describe a turn in flight: the time since they began reads "for 4m". */
const IN_FLIGHT: ReadonlySet<SessionStatus> = new Set(['working', 'waiting', 'stale', 'queued']);

export interface SessionRowModel {
  id: string;
  status: SessionStatus;
  title: string;
  statusLabel: string;
  /** `for 4m` while a turn is in flight, `4m ago` for a settled state. */
  since: string;
  /** Amber: it waits for an answer nobody has acknowledged. */
  attention: boolean;
  /** Clicking or Jump should acknowledge it. */
  unseen: boolean;
  /** The WSL distro the session runs in; null on Windows. */
  distro: string | null;
  subagents: number;
}

export function sessionRow(session: SessionView, now: number): SessionRowModel {
  const elapsed = Math.max(0, now - session.statusSince);
  return {
    id: session.sessionId,
    status: session.status,
    title: session.title?.trim() || session.name,
    statusLabel: STATUS_LABEL[session.status],
    since: IN_FLIGHT.has(session.status) ? `for ${formatDuration(elapsed)}` : formatAge(elapsed),
    attention: session.status === 'waiting' && !session.seen,
    unseen: isUnseen(session),
    distro: session.host.startsWith('wsl:') ? session.host.slice(4) : null,
    subagents: runningSubagents(session.subagents),
  };
}
