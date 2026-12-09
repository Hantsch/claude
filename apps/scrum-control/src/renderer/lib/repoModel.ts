/**
 * The Projects view as data (CONCEPT section 3): every project of the repository folders joined
 * with its active counterpart, the filters, the search, the orders and the grouping of the hub,
 * and what the project page derives from one project's state. Pure: the projects, the snoozes,
 * the stars, the last activity and the clock come in as arguments, so all of it is tested without
 * a window.
 */

import type { ProjectView } from '../../core/projects/types.ts';
import type { RepoProject, SprintView, StorageSummary, StoryView } from '../../core/repository/types.ts';
import type { ProjectScrumSummary, ScrumCard } from '../../core/scrum/types.ts';
import type { InboxLater } from '../../shared/ipc.ts';
import { formatAge, formatBytes } from './format.ts';
import { ageDays, inboxKey } from './inboxModel.ts';

/** The heading of the active projects that sit in no repository folder. */
export const ELSEWHERE = 'Open elsewhere';

export interface HubProgress {
  done: number;
  total: number;
  /** `S14 4/12 stories`, `3/10 milestones`. */
  label: string;
}

/** One project as a tile and the filters see it. */
export interface HubProject {
  key: string;
  name: string;
  path: string;
  /** The heading it is listed under: the group, the root's folder name, or "Open elsewhere". */
  group: string;
  /** The project is in no repository folder. */
  elsewhere: boolean;
  branch: string | null;
  hasScrum: boolean;
  scrum: ProjectScrumSummary | null;
  /** The active counterpart, null when no window or session is open on the project. */
  active: ProjectView | null;
  isActive: boolean;
  hasWindow: boolean;
  /** Runs on WSL: a WSL host, or a `\\wsl` path. */
  isWsl: boolean;
  sessionCount: number;
  workingSessions: number;
  /** A card holds work, or the project needs attention. */
  needsMe: boolean;
  /** A sprint or a release check is in progress. */
  isRunning: boolean;
  cards: { open: number; holding: number };
  stories: { open: number; unassigned: number };
  progress: HubProgress | null;
  /** `M2 Payments`, the roadmap's current milestone. */
  milestone: string | null;
  error: string | null;
  /** The owner starred it. */
  isFavourite: boolean;
  /** When a session last worked on it (ms): from the session logs and the live sessions; null = never seen. */
  lastActivityAt: number | null;
  /** What its ai-scrum files weigh; null without ai-scrum, outside the project folders, or before they were measured. */
  storage: StorageSummary | null;
}

/** What the hub knows beyond the projects themselves: the stars and the session logs. */
export interface HubExtras {
  /** The keys of the starred projects. */
  favourites?: Iterable<string>;
  /** When each project was last worked on, by project key. */
  lastActivity?: ReadonlyMap<string, number>;
}

export type HubFilter = 'all' | 'favourites' | 'scrum' | 'needs-me' | 'running' | 'open';

export const HUB_FILTERS: readonly { id: HubFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'scrum', label: 'ai-scrum' },
  { id: 'needs-me', label: 'Needs me' },
  { id: 'running', label: 'Running' },
  { id: 'open', label: 'Open' },
];

/** The order of the tiles. */
export type HubSort = 'urgency' | 'latest' | 'name';

export const HUB_SORTS: readonly { id: HubSort; label: string }[] = [
  { id: 'urgency', label: 'Needs me first' },
  { id: 'latest', label: 'Last worked on' },
  { id: 'name', label: 'Name' },
];

const lastSegment = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path;

const isSnoozed = (project: string, card: ScrumCard, later: InboxLater, now: number): boolean =>
  card.status === 'open' && (later[inboxKey(project, card.id)] ?? 0) > now;

/** The open cards of a project that are not snoozed, and those among them that hold work. */
export function cardCounts(
  key: string,
  scrum: ProjectScrumSummary | null,
  later: InboxLater,
  now: number,
): { open: number; holding: number } {
  const open = (scrum?.cards ?? []).filter((card) => card.status === 'open' && !isSnoozed(key, card, later, now));
  return { open: open.length, holding: open.filter((card) => card.holds !== null).length };
}

/** A scrum attention flag is raised: stalled, blocked, or a release that is not green. */
export function scrumNeedsAttention(scrum: ProjectScrumSummary | null): boolean {
  const a = scrum?.attention;
  return a !== undefined && (a.stalled || a.blocked || a.releaseNo || a.releaseMissed);
}

/** A sprint or a release check is in progress. */
export function scrumIsRunning(scrum: ProjectScrumSummary | null): boolean {
  return scrum !== null && (scrum.sprint !== null || scrum.releasing !== null || scrum.release?.isRunning === true);
}

/** The running sprint's progress, else the milestones done of the roadmap, else nothing. */
export function progressOf(scrum: ProjectScrumSummary | null): HubProgress | null {
  if (scrum === null) return null;
  if (scrum.sprint !== null) {
    const { done, total, unit } = scrum.sprint.progress;
    return { done, total, label: `${scrum.sprint.id} ${done}/${total} ${unit}` };
  }
  if (scrum.milestonesTotal > 0) {
    const noun = scrum.milestonesTotal === 1 ? 'milestone' : 'milestones';
    return {
      done: scrum.milestonesDone,
      total: scrum.milestonesTotal,
      label: `${scrum.milestonesDone}/${scrum.milestonesTotal} ${noun}`,
    };
  }
  return null;
}

/** `M2 Payments`; the id is not repeated when the name already starts with it. */
function milestoneLabel(scrum: ProjectScrumSummary | null): string | null {
  const milestone = scrum?.milestone;
  if (milestone === null || milestone === undefined) return null;
  const id = milestone.id.trim();
  const name = milestone.name.trim();
  if (name === '') return id === '' ? null : id;
  return id === '' || name.toLowerCase().startsWith(id.toLowerCase()) ? name : `${id} ${name}`;
}

/** Group labels of the roots' own projects: the root's folder name, the full path when two roots share it. */
function rootLabels(repo: readonly RepoProject[]): Map<string, string> {
  const roots = [...new Set(repo.filter((p) => p.root !== '').map((p) => p.root))];
  const byName = new Map<string, number>();
  for (const root of roots) byName.set(lastSegment(root).toLowerCase(), (byName.get(lastSegment(root).toLowerCase()) ?? 0) + 1);
  return new Map(
    roots.map((root) => [root, (byName.get(lastSegment(root).toLowerCase()) ?? 0) > 1 ? root : lastSegment(root)]),
  );
}

/**
 * One entry per project key: the repository projects joined with their active counterpart (the
 * active one's scrum state wins, it is watched), then the active projects that are in no
 * repository folder.
 */
export function hubProjects(
  active: readonly ProjectView[],
  repo: readonly RepoProject[],
  later: InboxLater = {},
  now = 0,
  extras: HubExtras = {},
): HubProject[] {
  const activeByKey = new Map(active.map((project) => [project.key, project]));
  const labels = rootLabels(repo);
  const favourites = new Set(extras.favourites ?? []);
  // A live session is newer than what the logs were last read to.
  const lastActivity = (key: string, view: ProjectView | null): number | null => {
    const times = [extras.lastActivity?.get(key) ?? null, ...(view?.sessions ?? []).map((session) => session.lastActivityAt)];
    return times.reduce<number | null>((latest, at) => (at !== null && (latest === null || at > latest) ? at : latest), null);
  };

  const build = (
    base: {
      key: string;
      name: string;
      path: string;
      group: string;
      elsewhere: boolean;
      branch: string | null;
      hasScrum: boolean;
      error: string | null;
      storage: StorageSummary | null;
    },
    scrum: ProjectScrumSummary | null,
    view: ProjectView | null,
  ): HubProject => {
    const cards = cardCounts(base.key, scrum, later, now);
    const sessions = view?.sessions ?? [];
    return {
      ...base,
      scrum,
      active: view,
      isActive: view !== null,
      hasWindow: view?.hasWindow ?? false,
      isWsl: /^\\\\wsl/i.test(base.path) || (view?.hosts ?? []).some((host) => host.startsWith('wsl:')),
      sessionCount: sessions.length,
      workingSessions: sessions.filter((session) => session.status === 'working').length,
      needsMe: cards.holding > 0 || view?.needsAttention === true || scrumNeedsAttention(scrum),
      isRunning: scrumIsRunning(scrum),
      cards,
      stories: { open: scrum?.backlog.open ?? 0, unassigned: scrum?.backlog.unplanned ?? 0 },
      progress: progressOf(scrum),
      milestone: milestoneLabel(scrum),
      isFavourite: favourites.has(base.key),
      lastActivityAt: lastActivity(base.key, view),
    };
  };

  const seen = new Set<string>();
  const list: HubProject[] = [];
  for (const project of repo) {
    if (seen.has(project.key)) continue;
    seen.add(project.key);
    const view = activeByKey.get(project.key) ?? null;
    const scrum = view?.scrum ?? project.scrum;
    const group = project.group !== '' ? project.group : (labels.get(project.root) ?? lastSegment(project.root));
    list.push(
      build(
        {
          key: project.key,
          name: project.name,
          path: project.path,
          group,
          elsewhere: false,
          branch: project.branch,
          hasScrum: project.hasScrum || (scrum?.hasScrum ?? false),
          error: project.error,
          storage: project.storage,
        },
        scrum,
        view,
      ),
    );
  }
  for (const view of active) {
    if (seen.has(view.key)) continue;
    seen.add(view.key);
    list.push(
      build(
        {
          key: view.key,
          name: view.name,
          path: view.path,
          group: ELSEWHERE,
          elsewhere: true,
          branch: view.sessions[0]?.branch ?? null,
          hasScrum: view.scrum?.hasScrum ?? false,
          error: null,
          storage: null,
        },
        view.scrum,
        view,
      ),
    );
  }
  return list;
}

// --- Filter and search ---

const matchesFilter = (project: HubProject, filter: HubFilter): boolean => {
  switch (filter) {
    case 'all':
      return true;
    case 'favourites':
      return project.isFavourite;
    case 'scrum':
      return project.hasScrum;
    case 'needs-me':
      return project.needsMe;
    case 'running':
      return project.isRunning;
    case 'open':
      return project.isActive;
  }
};

/** Every word of the query must appear in the name, group, branch, milestone or sprint title. */
export function matchesSearch(project: HubProject, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return true;
  const sprint = project.scrum?.sprint;
  const haystack = [
    project.name,
    project.group,
    project.branch ?? '',
    project.milestone ?? '',
    sprint === null || sprint === undefined ? '' : `${sprint.id} ${sprint.title}`,
  ]
    .join('\n')
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function filterProjects(list: readonly HubProject[], filter: HubFilter, query: string): HubProject[] {
  return list.filter((project) => matchesFilter(project, filter) && matchesSearch(project, query));
}

/** How many projects each filter would show for the current search. */
export function filterCounts(list: readonly HubProject[], query: string): Record<HubFilter, number> {
  const searched = list.filter((project) => matchesSearch(project, query));
  const count = (filter: HubFilter): number => searched.filter((project) => matchesFilter(project, filter)).length;
  return {
    all: count('all'),
    favourites: count('favourites'),
    scrum: count('scrum'),
    'needs-me': count('needs-me'),
    running: count('running'),
    open: count('open'),
  };
}

// --- Groups ---

export interface HubGroup {
  label: string;
  projects: HubProject[];
  /** How many of them need the owner. */
  needsMe: number;
}

const byName = (a: HubProject, b: HubProject): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** Needs me first, then the starred ones, then the active ones, then by name. */
function byUrgency(a: HubProject, b: HubProject): number {
  return (
    Number(b.needsMe) - Number(a.needsMe) ||
    Number(b.isFavourite) - Number(a.isFavourite) ||
    Number(b.isActive) - Number(a.isActive) ||
    byName(a, b)
  );
}

/** The most recently worked on first; a project no session ever ran in comes last. */
function byLatest(a: HubProject, b: HubProject): number {
  return (b.lastActivityAt ?? -Infinity) - (a.lastActivityAt ?? -Infinity) || byName(a, b);
}

/** The headings of the "Last worked on" order, newest first. */
export const RECENCY_GROUPS = ['Today', 'Last 7 days', 'Last 30 days', 'Longer ago', 'No sessions yet'] as const;

const DAY_MS = 86_400_000;

/** Which of `RECENCY_GROUPS` a last activity falls under. */
export function recencyGroup(lastActivityAt: number | null, now: number): (typeof RECENCY_GROUPS)[number] {
  if (lastActivityAt === null) return 'No sessions yet';
  const today = new Date(now);
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (lastActivityAt >= midnight) return 'Today';
  if (lastActivityAt >= midnight - 6 * DAY_MS) return 'Last 7 days';
  if (lastActivityAt >= midnight - 29 * DAY_MS) return 'Last 30 days';
  return 'Longer ago';
}

/**
 * The groups in display order. By urgency and by name the projects stay under their folder (by
 * label, "Open elsewhere" last); by last activity the folders give way to how long ago it was,
 * so the list reads from "today" down.
 */
export function groupProjects(list: readonly HubProject[], sort: HubSort = 'urgency', now = 0): HubGroup[] {
  const toGroup = (label: string, projects: HubProject[]): HubGroup => ({
    label,
    projects,
    needsMe: projects.filter((project) => project.needsMe).length,
  });

  if (sort === 'latest') {
    const sorted = [...list].sort(byLatest);
    return RECENCY_GROUPS.map((label) =>
      toGroup(label, sorted.filter((project) => recencyGroup(project.lastActivityAt, now) === label)),
    ).filter((group) => group.projects.length > 0);
  }

  const groups = new Map<string, HubProject[]>();
  for (const project of list) {
    const members = groups.get(project.group);
    if (members === undefined) groups.set(project.group, [project]);
    else members.push(project);
  }
  return [...groups]
    .map(([label, projects]) => toGroup(label, [...projects].sort(sort === 'name' ? byName : byUrgency)))
    .sort(
      (a, b) =>
        Number(a.label === ELSEWHERE) - Number(b.label === ELSEWHERE) ||
        a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
    );
}

/** `3h ago`, `12d ago`; null when no session was ever seen on the project. */
export function lastWorkedText(lastActivityAt: number | null, now: number): string | null {
  return lastActivityAt === null ? null : formatAge(Math.max(0, now - lastActivityAt));
}

/** `42 projects in 3 folders - scanned 2m ago`. */
export function hubSubtitle(list: readonly HubProject[], scannedAt: number | null, now: number): string {
  const folders = new Set(list.map((project) => project.group)).size;
  const projects = `${list.length} project${list.length === 1 ? '' : 's'}`;
  const where = folders === 0 ? '' : ` in ${folders} folder${folders === 1 ? '' : 's'}`;
  const scanned = scannedAt === null ? '' : ` - scanned ${formatAge(Math.max(0, now - scannedAt))}`;
  // What the ai-scrum files of all of them weigh, once at least one was measured.
  const measured = list.filter((project) => project.storage !== null);
  const bytes = measured.reduce((sum, project) => sum + (project.storage?.bytes ?? 0), 0);
  const storage = measured.length === 0 ? '' : ` - ai-scrum files ${formatBytes(bytes)}`;
  return `${projects}${where}${scanned}${storage}`;
}

/** A tile's size figure and what stands behind it: `7.7 MB`, `ai-scrum files: 7.7 MB in 512 files, 6.8 MB of it history`. */
export function storageText(storage: StorageSummary | null): { short: string; long: string } | null {
  if (storage === null || storage.files === 0) return null;
  const history = storage.historyBytes > 0 ? `, ${formatBytes(storage.historyBytes)} of it history that can be cleaned up` : '';
  return {
    short: formatBytes(storage.bytes),
    long: `ai-scrum files: ${formatBytes(storage.bytes)} in ${storage.files} ${storage.files === 1 ? 'file' : 'files'}${history}`,
  };
}

// --- Live state ---

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** `window open - 2 sessions working`; null for a project that is not active. */
export function liveText(project: Pick<HubProject, 'active' | 'hasWindow' | 'sessionCount' | 'workingSessions'>): string | null {
  if (project.active === null) return null;
  const waiting = project.active.sessions.filter((session) => session.status === 'waiting').length;
  const parts: string[] = [];
  if (project.hasWindow) parts.push('window open');
  if (project.workingSessions > 0) parts.push(`${plural(project.workingSessions, 'session')} working`);
  else if (waiting > 0) parts.push(`${plural(waiting, 'session')} waiting`);
  else if (project.sessionCount > 0) parts.push(plural(project.sessionCount, 'session'));
  return parts.length === 0 ? 'active' : parts.join(' - ');
}

// --- The project page ---

export interface StatTile {
  id: 'milestones' | 'sprints' | 'stories' | 'unassigned' | 'cards' | 'debt';
  label: string;
  value: string;
  sub: string;
  /** Amber: it needs the owner. */
  warn: boolean;
}

/**
 * The six figures under the header. Without ai-scrum the tiles are not shown. The open stories'
 * line counts the statuses of the detail's stories once they are read (a count of 0 is left
 * out); the summary alone knows only how many are ready.
 */
export function statTiles(
  scrum: ProjectScrumSummary,
  cards: { open: number; holding: number },
  stories: readonly Pick<StoryView, 'status'>[] | null = null,
): StatTile[] {
  const debt = scrum.techDebt;
  let storiesSub = `${scrum.backlog.ready} ready`;
  if (stories !== null) {
    const count = (status: string): number => stories.filter((story) => story.status === status).length;
    const other = stories.length - count('ready') - count('draft');
    const parts = [
      [count('ready'), 'ready'],
      [count('draft'), 'draft'],
      [other, 'in work'],
    ].filter(([n]) => n !== 0);
    storiesSub = parts.length === 0 ? 'none' : parts.map(([n, label]) => `${n} ${label}`).join(', ');
  }
  return [
    {
      id: 'milestones',
      label: 'Milestones',
      value: `${scrum.milestonesDone}/${scrum.milestonesTotal}`,
      sub: scrum.milestone === null ? 'done' : `now ${scrum.milestone.id}`,
      warn: false,
    },
    {
      id: 'sprints',
      label: 'Sprints done',
      value: String(scrum.sprintsDone),
      sub: scrum.sprint !== null ? `${scrum.sprint.id} running` : 'none running',
      warn: false,
    },
    {
      id: 'stories',
      label: 'Open stories',
      value: String(scrum.backlog.open),
      sub: storiesSub,
      warn: false,
    },
    {
      id: 'unassigned',
      label: 'Unassigned',
      value: String(scrum.backlog.unplanned),
      sub: scrum.backlog.unplanned === 0 ? 'all in a sprint' : 'not in any sprint',
      warn: false,
    },
    {
      id: 'cards',
      label: 'Open cards',
      value: String(cards.open),
      sub: cards.holding > 0 ? `${cards.holding} hold work` : 'none hold work',
      warn: cards.holding > 0,
    },
    {
      id: 'debt',
      label: 'Tech debt',
      value: debt.limit > 0 ? `${debt.count}/${debt.limit}` : String(debt.count),
      sub: debt.due ? 'review due' : debt.limit > 0 ? 'within limit' : 'no limit set',
      warn: false,
    },
  ];
}

export type StoryFilter = 'all' | 'unassigned' | 'in-sprint';

export const STORY_FILTERS: readonly { id: StoryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unassigned', label: 'Unassigned' },
  { id: 'in-sprint', label: 'In a sprint' },
];

export const isAssigned = (story: Pick<StoryView, 'sprintId'>): boolean => story.sprintId !== null;

export function filterStories<T extends Pick<StoryView, 'sprintId'>>(stories: readonly T[], filter: StoryFilter): T[] {
  return stories.filter((story) => filter === 'all' || (filter === 'unassigned') !== isAssigned(story));
}

export function storyCounts(stories: readonly Pick<StoryView, 'sprintId'>[]): Record<StoryFilter, number> {
  const assigned = stories.filter(isAssigned).length;
  return { all: stories.length, unassigned: stories.length - assigned, 'in-sprint': assigned };
}

export type ChipTone = 'ok' | 'warn' | 'bad' | 'info' | 'muted';

/** Story status as written in the story file to a chip tone; unknown words stay neutral. */
export function storyTone(status: string): ChipTone | undefined {
  switch (status.trim().toLowerCase()) {
    case 'blocked':
      return 'bad';
    case 'in-progress':
    case 'in progress':
    case 'review':
    case 'verify':
      return 'info';
    case 'ready':
    case 'done':
      return 'ok';
    case 'draft':
      return 'muted';
    default:
      return undefined;
  }
}

export function sprintTone(state: 'planned' | 'running' | 'done'): ChipTone {
  return state === 'running' ? 'info' : state === 'done' ? 'ok' : 'muted';
}

/**
 * What comes after the sprint that runs: the planned sprints in their order, then the ones that
 * are done but not filed under done/ yet. The running sprint is not listed, "Now" shows it.
 */
export function upcomingSprints<T extends Pick<SprintView, 'state'>>(sprints: readonly T[]): { planned: T[]; finished: T[] } {
  return {
    planned: sprints.filter((sprint) => sprint.state === 'planned'),
    finished: sprints.filter((sprint) => sprint.state === 'done'),
  };
}

/** `No sprint running - next S10 planned (5 stories)`; null while a sprint runs or is releasing. */
export function nextLine(scrum: ProjectScrumSummary): string | null {
  if (scrum.sprint !== null || scrum.releasing !== null) return null;
  const next = scrum.nextPlanned;
  if (next === null) return 'No sprint running';
  return `No sprint running - next ${next.id} planned (${plural(next.storyCount, 'story').replace('storys', 'stories')})`;
}

/** Why the project needs the owner: the active project's reasons, else derived from the scrum flags. */
export function attentionNotes(scrum: ProjectScrumSummary | null, active: ProjectView | null): string[] {
  if (active !== null && active.attentionReasons.length > 0) return active.attentionReasons;
  const a = scrum?.attention;
  if (a === undefined) return [];
  const notes: string[] = [];
  if (a.stalled) notes.push(`stalled ${a.stalledMinutes}m`);
  if (a.blocked) notes.push(a.blockedStory === null ? 'blocked' : `blocked on ${a.blockedStory}`);
  if (a.releaseNo) notes.push('release verdict is NO');
  if (a.releaseMissed) notes.push('release went red after a yes');
  return notes;
}

export interface WaitingCard {
  card: ScrumCard;
  isLater: boolean;
  ageDays: number | null;
}

/** The project's open cards: holding work first, then the longest waiting; snoozed ones last. */
export function waitingCards(
  key: string,
  scrum: ProjectScrumSummary | null,
  later: InboxLater,
  now: number,
): { open: WaitingCard[]; answered: number } {
  const cards = scrum?.cards ?? [];
  const open = cards
    .filter((card) => card.status === 'open')
    .map((card): WaitingCard => ({ card, isLater: isSnoozed(key, card, later, now), ageDays: ageDays(card.created, now) }))
    .sort(
      (a, b) =>
        Number(a.isLater) - Number(b.isLater) ||
        (a.card.holds === null ? 1 : 0) - (b.card.holds === null ? 1 : 0) ||
        (b.ageDays ?? -1) - (a.ageDays ?? -1) ||
        a.card.id.localeCompare(b.card.id, undefined, { numeric: true }),
    );
  return { open, answered: cards.filter((card) => card.status === 'answered').length };
}

/**
 * A cheap fingerprint of what the page shows from the project's summary: when it changes the
 * page reads the detail again; the clock and the trail's heartbeat are left out on purpose.
 */
export function projectFingerprint(project: HubProject | null): string {
  if (project === null) return '';
  const s = project.scrum;
  return [
    s?.bandLine ?? '',
    s?.milestonesDone ?? 0,
    s?.sprintsDone ?? 0,
    s?.backlog.open ?? 0,
    s?.backlog.unplanned ?? 0,
    s?.sprint?.storiesDone ?? 0,
    s?.sprint?.phase ?? '',
    (s?.cards ?? []).map((card) => `${card.id}${card.status[0]}`).join(','),
    project.needsMe ? 1 : 0,
    project.sessionCount,
  ].join('|');
}
