import { describe, expect, it } from 'vitest';
import { cardAnswerLines } from '../../src/core/scrum/parser.ts';
import type { ProjectView } from '../../src/core/projects/types.ts';
import type { RepoProject, RepoState } from '../../src/core/repository/types.ts';
import type { ScrumCard } from '../../src/core/scrum/types.ts';
import {
  NO_FILTER,
  ageDays,
  ageLabel,
  answerNote,
  answerSummary,
  applyFilter,
  cardSources,
  inboxCounts,
  inboxItems,
  inboxKey,
  inboxLists,
  inboxProjects,
  inlineParts,
  isFiltered,
  keyAction,
  nextSelection,
  replyLines,
  type InboxItem,
} from '../../src/renderer/lib/inboxModel.ts';
import type { CardReply } from '../../src/shared/ipc.ts';
import { scrumSummary } from '../fixtures/projects.ts';

/** Noon on 2026-12-07, local time: card ages are counted by the local calendar. */
const NOW = new Date(2026, 11, 7, 12, 0, 0).getTime();

function card(over: Partial<ScrumCard> = {}): ScrumCard {
  return {
    id: 'A001',
    path: 'docs/asks/A001-x.md',
    kind: 'decide',
    status: 'open',
    title: 'Which format does the export write?',
    story: null,
    storyTitle: null,
    sprint: null,
    holds: null,
    assumed: null,
    created: '2026-12-07',
    context: [],
    options: [
      { number: 1, label: 'CSV only', text: 'covers the users the story names.' },
      { number: 2, label: 'JSON only', text: '' },
    ],
    steps: [],
    expect: null,
    evidence: [],
    answer: null,
    ...over,
  };
}

function project(name: string, cards: ScrumCard[], over: Partial<ProjectView> = {}): ProjectView {
  const path = `c:\\dev\\${name}`;
  return {
    key: `c:/dev/${name.toLowerCase()}`,
    path,
    name,
    section: 'scrum',
    hasWindow: true,
    windowPid: 1,
    hosts: [],
    sessions: [],
    statusCounts: [],
    worstStatus: null,
    scrum: scrumSummary(path, { cards }),
    needsAttention: false,
    attentionReasons: [],
    ...over,
  };
}

const EMPTY_REPO: RepoState = { roots: [], suggestions: [], projects: [], scanning: false, scannedAt: null, errors: [] };

function repoProject(name: string, cards: ScrumCard[]): RepoProject {
  const path = `c:\\dev\\${name}`;
  return {
    key: `c:/dev/${name.toLowerCase()}`,
    path,
    name,
    root: 'c:\\dev',
    group: '',
    hasGit: true,
    branch: 'main',
    hasScrum: true,
    scrum: scrumSummary(path, { cards }),
    storage: null,
    error: null,
  };
}

const PROJECTS = [
  project('wow-market', [
    card({ id: 'A008', created: '2026-12-01' }),
    card({ id: 'A003', kind: 'do', options: [], steps: ['push'], status: 'answered', answer: { option: null, isDone: true, note: [] } }),
  ]),
  project('Hantsch-MMO', [
    card({ id: 'A031', holds: 'story 118 stays blocked', created: '2026-12-05', story: '118' }),
    card({ id: 'A029', kind: 'look', options: [], steps: ['Open the map', 'Zoom out'], created: '2026-11-30', evidence: ['shots/map.png'] }),
    card({ id: 'A027', kind: 'do', options: [], steps: ['Add the secret'], created: '2026-11-30' }),
  ]),
  // A project without ai-scrum, and one whose summary has no cards.
  project('notes', [], { section: 'other', scrum: null }),
  project('claude', []),
];

const items = (later: Record<string, number> = {}): InboxItem[] => inboxItems(cardSources(PROJECTS, EMPTY_REPO), later, NOW);
const ids = (list: readonly InboxItem[]): string[] => list.map((item) => item.card.id);

describe('the sources of the inbox', () => {
  it('adds the cards of a project that only the repository knows, without a window', () => {
    const repo: RepoState = { ...EMPTY_REPO, projects: [repoProject('quiet', [card({ id: 'A100', title: 'Rename the branch?' })])] };
    const sources = cardSources(PROJECTS, repo);
    expect(sources.map((source) => source.name)).toEqual(['wow-market', 'Hantsch-MMO', 'notes', 'claude', 'quiet']);
    const listed = inboxItems(sources, {}, NOW).filter((item) => item.projectName === 'quiet');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ key: 'c:/dev/quiet#A100', hasWindow: false });
    expect(inboxProjects(inboxItems(sources, {}, NOW)).map((p) => p.name)).toContain('quiet');
  });

  it('counts a project in both lists once, and the active state wins', () => {
    const stale = repoProject('wow-market', [card({ id: 'A999', title: 'Only in the repository scan' })]);
    const sources = cardSources(PROJECTS, { ...EMPTY_REPO, projects: [stale] });
    expect(sources.filter((source) => source.key === 'c:/dev/wow-market')).toHaveLength(1);
    const listed = inboxItems(sources, {}, NOW).filter((item) => item.projectKey === 'c:/dev/wow-market');
    expect(ids(listed)).toEqual(['A008', 'A003']);
    expect(listed.every((item) => item.hasWindow)).toBe(true);
  });

  it('is empty without projects', () => {
    expect(cardSources([], EMPTY_REPO)).toEqual([]);
    expect(inboxItems([], {}, NOW)).toEqual([]);
  });
});

describe('the inbox lists', () => {
  it('collects the cards of every project, keyed by project and id', () => {
    const all = items();
    expect(all).toHaveLength(5);
    expect(all[0]).toMatchObject({ key: 'c:/dev/wow-market#A008', projectName: 'wow-market', hasWindow: true, isLater: false, ageDays: 6 });
    expect(inboxKey('c:/dev/x', 'A001')).toBe('c:/dev/x#A001');
    expect(inboxProjects(all)).toEqual([
      { key: 'c:/dev/hantsch-mmo', name: 'Hantsch-MMO' },
      { key: 'c:/dev/wow-market', name: 'wow-market' },
    ]);
  });

  it('puts the cards that hold work first, then the longest waiting', () => {
    const lists = inboxLists(items());
    // A031 holds work; A027 and A029 are the same age: project, then id.
    expect(ids(lists.open)).toEqual(['A031', 'A027', 'A029', 'A008']);
    expect(ids(lists.answered)).toEqual(['A003']);
    expect(lists.later).toEqual([]);
    expect(inboxCounts(lists)).toEqual({ open: 4, holding: 1 });
  });

  it('a snoozed card is in Later until its time is up, and never an answered one', () => {
    const later = {
      'c:/dev/hantsch-mmo#A031': NOW + 1,
      'c:/dev/wow-market#A008': NOW,
      'c:/dev/wow-market#A003': NOW + 60_000,
    };
    const lists = inboxLists(items(later));
    expect(ids(lists.later)).toEqual(['A031']);
    expect(ids(lists.open)).toEqual(['A027', 'A029', 'A008']);
    expect(ids(lists.answered)).toEqual(['A003']);
    // A snoozed card that holds work is out of the tab bar's count too.
    expect(inboxCounts(lists)).toEqual({ open: 3, holding: 0 });
  });

  it('filters by project, kind and "holds work"', () => {
    const open = inboxLists(items()).open;
    expect(isFiltered(NO_FILTER)).toBe(false);
    expect(ids(applyFilter(open, NO_FILTER))).toEqual(ids(open));
    expect(ids(applyFilter(open, { ...NO_FILTER, project: 'c:/dev/wow-market' }))).toEqual(['A008']);
    expect(ids(applyFilter(open, { ...NO_FILTER, kind: 'do' }))).toEqual(['A027']);
    expect(ids(applyFilter(open, { ...NO_FILTER, holdsOnly: true }))).toEqual(['A031']);
    expect(isFiltered({ ...NO_FILTER, holdsOnly: true })).toBe(true);
  });

  it('keeps the selection, and hands it to the card that took its place', () => {
    const open = inboxLists(items()).open;
    expect(nextSelection(open, 'c:/dev/hantsch-mmo#A029', 0)).toBe('c:/dev/hantsch-mmo#A029');
    // The selected card left the list: the one now at its place, or the last one.
    expect(nextSelection(open, 'gone', 1)).toBe('c:/dev/hantsch-mmo#A027');
    expect(nextSelection(open, 'gone', 9)).toBe('c:/dev/wow-market#A008');
    expect(nextSelection(open, null, 0)).toBe('c:/dev/hantsch-mmo#A031');
    expect(nextSelection([], 'gone', 0)).toBeNull();
  });
});

describe('a card on screen', () => {
  it('counts its age in days by the local calendar', () => {
    expect(ageDays('2026-12-07', NOW)).toBe(0);
    expect(ageDays('2026-12-06', NOW)).toBe(1);
    expect(ageDays('2026-11-30', NOW)).toBe(7);
    // A date in the future, or none: never negative, never a guess.
    expect(ageDays('2026-12-09', NOW)).toBe(0);
    expect(ageDays(null, NOW)).toBeNull();
    expect(ageDays('soon', NOW)).toBeNull();
    expect([ageLabel(0), ageLabel(3), ageLabel(null)]).toEqual(['today', '3d', '']);
  });

  it('sums up an answer: the option, Done, or the first line of the text', () => {
    const picked = card({ status: 'answered', answer: { option: 2, isDone: false, note: ['only on main'] } });
    expect(answerSummary(picked)).toBe('JSON only');
    expect(answerNote(picked)).toEqual(['only on main']);
    const done = card({ kind: 'do', options: [], answer: { option: null, isDone: true, note: ['the tag was missing'] } });
    expect(answerSummary(done)).toBe('Done');
    expect(answerNote(done)).toEqual(['the tag was missing']);
    const text = card({ answer: { option: null, isDone: false, note: ['Neither.', 'Wait for the partner.'] } });
    expect(answerSummary(text)).toBe('Neither.');
    expect(answerNote(text)).toEqual(['Wait for the partner.']);
    expect(answerSummary(card())).toBe('');
    // An option the card no longer lists is still named.
    expect(answerSummary(card({ answer: { option: 7, isDone: false, note: [] } }))).toBe('Option 7');
  });

  it('splits inline markdown into code, bold and text, and reduces a link to its text', () => {
    expect(inlineParts('In `engine/`: **push** and see [the log](docs/x.log).')).toEqual([
      { type: 'text', text: 'In ' },
      { type: 'code', text: 'engine/' },
      { type: 'text', text: ': ' },
      { type: 'bold', text: 'push' },
      { type: 'text', text: ' and see the log.' },
    ]);
    expect(inlineParts('~~Open: which one?~~ answered, a ~ b ~~ c')).toEqual([
      { type: 'strike', text: 'Open: which one?' },
      { type: 'text', text: ' answered, a ~ b ~~ c' },
    ]);
    expect(inlineParts('plain')).toEqual([{ type: 'text', text: 'plain' }]);
    expect(inlineParts('')).toEqual([]);
  });

  it('previews exactly the lines the parser writes', () => {
    const decide = card();
    const replies: CardReply[] = [
      { option: 2 },
      { option: 1, note: ' ## heading \n\n second line ' },
      { option: 9 },
      { isDone: true },
      { isDone: true, note: 'the tag was missing' },
      { text: 'Neither.\r\nWait for the partner.' },
      { text: '   ' },
    ];
    for (const reply of replies) expect(replyLines(decide, reply)).toEqual(cardAnswerLines(decide, reply));
    expect(replyLines(decide, { option: 1, note: 'x' })).toEqual(['1. CSV only', 'x']);
  });
});

describe('the keys of the inbox', () => {
  const lists = inboxLists(items());
  const decide = lists.open[0]!;
  const look = lists.open.find((item) => item.card.id === 'A029')!;
  const plain = lists.open.find((item) => item.card.id === 'A027')!;
  const answered = lists.answered[0]!;

  it('moves between cards with the arrows or J and K, from any card', () => {
    expect(keyAction('ArrowDown', decide)).toEqual({ type: 'move', delta: 1 });
    expect(keyAction('k', answered)).toEqual({ type: 'move', delta: -1 });
    expect(keyAction('J', null)).toEqual({ type: 'move', delta: 1 });
  });

  it('a number picks an option of a decide card and ticks a step of the others', () => {
    expect(keyAction('2', decide)).toEqual({ type: 'answer', reply: { option: 2 } });
    expect(keyAction('3', decide)).toBeNull();
    expect(keyAction('2', look)).toEqual({ type: 'tick', step: 2 });
    expect(keyAction('3', look)).toBeNull();
  });

  it('Enter takes the recommendation, or says Done; the note goes along', () => {
    expect(keyAction('Enter', decide)).toEqual({ type: 'answer', reply: { option: 1 } });
    expect(keyAction('Enter', look, 'the legend overlaps')).toEqual({
      type: 'answer',
      reply: { isDone: true, note: 'the legend overlaps' },
    });
    expect(keyAction('2', decide, ' but with a BOM ')).toEqual({ type: 'answer', reply: { option: 2, note: ' but with a BOM ' } });
  });

  it('L, D, E and N are later, discuss, evidence and the note field', () => {
    expect(keyAction('l', decide)).toEqual({ type: 'later' });
    expect(keyAction('D', decide)).toEqual({ type: 'discuss' });
    expect(keyAction('e', look)).toEqual({ type: 'evidence' });
    // No evidence, no key.
    expect(keyAction('e', plain)).toBeNull();
    expect(keyAction('n', decide)).toEqual({ type: 'note' });
  });

  it('an answered card takes only the way back', () => {
    expect(keyAction('z', answered)).toEqual({ type: 'undo' });
    expect(keyAction('z', null)).toEqual({ type: 'undo' });
    for (const key of ['1', 'Enter', 'l', 'd', 'n', 'e']) expect(keyAction(key, answered)).toBeNull();
    expect(keyAction('x', decide)).toBeNull();
  });
});
