/**
 * The inbox as data (CONCEPT §11): the cards of every known project - the active ones and those
 * of the repository folders - in one list, split into open, snoozed and answered, with the
 * filters, the order and the keyboard of the Inbox view. Pure: the projects, the snoozes and the
 * clock come in as arguments, so all of it is tested without a window.
 */

import type { ProjectView } from '../../core/projects/types.ts';
import type { RepoState } from '../../core/repository/types.ts';
import type { ProjectScrumSummary, ScrumCard, ScrumCardKind } from '../../core/scrum/types.ts';
import type { CardReply, InboxLater } from '../../shared/ipc.ts';

/** A project as the inbox sees it: where cards come from. */
export interface InboxSource {
  key: string;
  name: string;
  /** A VS Code window is open on the project. "Discuss" starts VS Code when there is none. */
  hasWindow: boolean;
  scrum: ProjectScrumSummary | null;
}

/**
 * Every project that can hold cards: the active ones first, then the repository projects they
 * do not already cover. A project in both lists counts once and the active state wins, because
 * that one is watched and therefore the fresher.
 */
export function cardSources(active: readonly ProjectView[], repo: Pick<RepoState, 'projects'>): InboxSource[] {
  const sources = new Map<string, InboxSource>();
  for (const project of active) {
    sources.set(project.key, { key: project.key, name: project.name, hasWindow: project.hasWindow, scrum: project.scrum });
  }
  for (const project of repo.projects) {
    if (!sources.has(project.key)) {
      sources.set(project.key, { key: project.key, name: project.name, hasWindow: false, scrum: project.scrum });
    }
  }
  return [...sources.values()];
}

export interface InboxItem {
  /** `<projectKey>#<cardId>`: card ids run per project. */
  key: string;
  projectKey: string;
  projectName: string;
  /** A VS Code window is open on the project: "Discuss" brings it forward, else main starts VS Code. */
  hasWindow: boolean;
  card: ScrumCard;
  /** Snoozed with "Later", in the app only. */
  isLater: boolean;
  /** Days since the card was created; null when it carries no date. */
  ageDays: number | null;
}

export type InboxViewId = 'open' | 'later' | 'answered';

export interface InboxFilter {
  /** A project key, or '' for all projects. */
  project: string;
  kind: ScrumCardKind | '';
  /** Only cards that hold work. */
  holdsOnly: boolean;
}

export const NO_FILTER: InboxFilter = { project: '', kind: '', holdsOnly: false };

export const inboxKey = (projectKey: string, cardId: string): string => `${projectKey}#${cardId}`;

/** Whole days from the card's `created` date (`2026-12-07`) to today, by the local calendar. */
export function ageDays(created: string | null, now: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(created ?? '');
  if (m === null) return null;
  const today = new Date(now);
  const from = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const to = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

export const ageLabel = (days: number | null): string => (days === null ? '' : days === 0 ? 'today' : `${days}d`);

/** Every card of every project that has any, with what the app knows beside the card. */
export function inboxItems(sources: readonly InboxSource[], later: InboxLater, now: number): InboxItem[] {
  return sources.flatMap((project) =>
    (project.scrum?.cards ?? []).map((card): InboxItem => {
      const key = inboxKey(project.key, card.id);
      return {
        key,
        projectKey: project.key,
        projectName: project.name,
        hasWindow: project.hasWindow,
        card,
        isLater: card.status === 'open' && (later[key] ?? 0) > now,
        ageDays: ageDays(card.created, now),
      };
    }),
  );
}

/** Cards that hold work first, then the longest waiting. */
function byUrgency(a: InboxItem, b: InboxItem): number {
  return (
    (a.card.holds === null ? 1 : 0) - (b.card.holds === null ? 1 : 0) ||
    (b.ageDays ?? -1) - (a.ageDays ?? -1) ||
    a.projectName.localeCompare(b.projectName) ||
    a.card.id.localeCompare(b.card.id, undefined, { numeric: true })
  );
}

export interface InboxLists {
  open: InboxItem[];
  later: InboxItem[];
  answered: InboxItem[];
}

export function inboxLists(items: readonly InboxItem[]): InboxLists {
  const open = items.filter((item) => item.card.status === 'open');
  return {
    open: open.filter((item) => !item.isLater).sort(byUrgency),
    later: open.filter((item) => item.isLater).sort(byUrgency),
    answered: items
      .filter((item) => item.card.status === 'answered')
      .sort(
        (a, b) =>
          a.projectName.localeCompare(b.projectName) || a.card.id.localeCompare(b.card.id, undefined, { numeric: true }),
      ),
  };
}

export const isFiltered = (filter: InboxFilter): boolean =>
  filter.project !== '' || filter.kind !== '' || filter.holdsOnly;

export function applyFilter(list: readonly InboxItem[], filter: InboxFilter): InboxItem[] {
  return list.filter(
    (item) =>
      (filter.project === '' || item.projectKey === filter.project) &&
      (filter.kind === '' || item.card.kind === filter.kind) &&
      (!filter.holdsOnly || item.card.holds !== null),
  );
}

/** What the rail shows from every view: the open cards, and those among them that hold work. */
export function inboxCounts(lists: InboxLists): { open: number; holding: number } {
  return { open: lists.open.length, holding: lists.open.filter((item) => item.card.holds !== null).length };
}

/** The projects that have a card, for the filter, by name. */
export function inboxProjects(items: readonly InboxItem[]): { key: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const item of items) seen.set(item.projectKey, item.projectName);
  return [...seen].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The selection after the list changed: the same card, else the one that took its place. */
export function nextSelection(list: readonly InboxItem[], selected: string | null, index: number): string | null {
  if (selected !== null && list.some((item) => item.key === selected)) return selected;
  return list[Math.min(Math.max(index, 0), list.length - 1)]?.key ?? null;
}

/** The answer in a few words: the chosen option's label, `Done`, or the first line of the text. */
export function answerSummary(card: ScrumCard): string {
  const answer = card.answer;
  if (answer === null) return '';
  if (answer.option !== null) return card.options.find((o) => o.number === answer.option)?.label ?? `Option ${answer.option}`;
  return answer.isDone ? 'Done' : (answer.note[0] ?? '');
}

/** The note under an answer: every line but the one `answerSummary` already shows. */
export function answerNote(card: ScrumCard): string[] {
  const answer = card.answer;
  if (answer === null) return [];
  return answer.option !== null || answer.isDone ? answer.note : answer.note.slice(1);
}

/**
 * The lines the app writes under `## Answer` for a reply, for the preview and the status line.
 * The parser's `cardAnswerLines`, which the renderer cannot import; a test holds the two equal.
 */
export function replyLines(card: ScrumCard, reply: CardReply): string[] {
  const text = (value: string | undefined): string[] =>
    (value ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^#+\s*/, ''))
      .filter((line) => line !== '');
  if ('text' in reply) return text(reply.text);
  if ('option' in reply) {
    const option = card.options.find((o) => o.number === reply.option);
    return option === undefined ? [] : [`${option.number}. ${option.label}`, ...text(reply.note)];
  }
  return ['Done', ...text(reply.note)];
}

// --- Inline markdown ---

export interface InlinePart {
  type: 'text' | 'code' | 'bold' | 'strike';
  text: string;
}

/**
 * A card's text as parts: `code`, **bold**, ~~struck~~ and plain text. A link is reduced to its
 * text: the window opens nothing a card names.
 */
export function inlineParts(text: string): InlinePart[] {
  const plain = text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
  const parts: InlinePart[] = [];
  let last = 0;
  for (const m of plain.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*|~~(?=\S)(.+?)~~/g)) {
    if (m.index > last) parts.push({ type: 'text', text: plain.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ type: 'code', text: m[1] });
    else if (m[2] !== undefined) parts.push({ type: 'bold', text: m[2] });
    else parts.push({ type: 'strike', text: (m[3] ?? '').trim() });
    last = m.index + m[0].length;
  }
  if (last < plain.length) parts.push({ type: 'text', text: plain.slice(last) });
  return parts;
}

// --- Keyboard ---

export type InboxAction =
  | { type: 'move'; delta: 1 | -1 }
  | { type: 'answer'; reply: CardReply }
  | { type: 'tick'; step: number }
  | { type: 'later' }
  | { type: 'discuss' }
  | { type: 'evidence' }
  | { type: 'note' }
  | { type: 'undo' };

/**
 * What a key does for the card in view. `note` is the text in the note field: it goes along
 * with an option or with Done. Null when the key means nothing here.
 */
export function keyAction(key: string, item: InboxItem | null, note = ''): InboxAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === 'ArrowDown' || k === 'j') return { type: 'move', delta: 1 };
  if (k === 'ArrowUp' || k === 'k') return { type: 'move', delta: -1 };
  if (k === 'z') return { type: 'undo' };
  if (item === null || item.card.status !== 'open') return null;
  const card = item.card;
  const withNote = note.trim() === '' ? {} : { note };
  if (/^[1-9]$/.test(k)) {
    const n = Number(k);
    if (card.kind === 'decide') return n <= card.options.length ? { type: 'answer', reply: { option: n, ...withNote } } : null;
    return n <= card.steps.length ? { type: 'tick', step: n } : null;
  }
  if (k === 'Enter') {
    if (card.kind !== 'decide') return { type: 'answer', reply: { isDone: true, ...withNote } };
    return card.options.length > 0 ? { type: 'answer', reply: { option: 1, ...withNote } } : null;
  }
  if (k === 'l') return { type: 'later' };
  if (k === 'd') return { type: 'discuss' };
  if (k === 'e') return card.evidence.length > 0 ? { type: 'evidence' } : null;
  if (k === 'n') return { type: 'note' };
  return null;
}
