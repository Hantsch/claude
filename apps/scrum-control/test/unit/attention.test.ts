import { describe, expect, it } from 'vitest';
import { needsYouCount } from '../../src/core/projects/attention.ts';
import type { ProjectView } from '../../src/core/projects/types.ts';
import type { RepoProject } from '../../src/core/repository/types.ts';
import type { ProjectScrumSummary, ScrumCard } from '../../src/core/scrum/types.ts';
import { scrumSummary } from '../fixtures/projects.ts';

const card = (id: string, over: Partial<ScrumCard> = {}): ScrumCard =>
  ({ id, status: 'open', holds: 'S14 story 026', kind: 'decide', ...over }) as ScrumCard;

const summary = (path: string, cards: ScrumCard[]): ProjectScrumSummary => ({ ...scrumSummary(path), cards });

const active = (key: string, cards: ScrumCard[] | null, needsAttention = false): ProjectView =>
  ({ key, path: key, name: key, scrum: cards === null ? null : summary(key, cards), needsAttention }) as unknown as ProjectView;

const repo = (key: string, cards: ScrumCard[] | null): RepoProject =>
  ({ key, path: key, name: key, scrum: cards === null ? null : summary(key, cards) }) as unknown as RepoProject;

const never = () => false;

describe('needsYouCount', () => {
  it('is 0 for nothing', () => {
    expect(needsYouCount({ active: [], repo: [], isSnoozed: never })).toBe(0);
  });

  it('counts open cards that hold work, not answered ones and not cards holding nothing', () => {
    const cards = [
      card('A1'),
      card('A2', { holds: null }),
      card('A3', { status: 'answered' }),
      card('A4'),
    ];
    expect(needsYouCount({ active: [], repo: [repo('p', cards)], isSnoozed: never })).toBe(2);
  });

  it('leaves out the cards snoozed with Later, by project and card', () => {
    const snoozed = (key: string, id: string) => key === 'p' && id === 'A1';
    expect(needsYouCount({ active: [], repo: [repo('p', [card('A1'), card('A2')]), repo('q', [card('A1')])], isSnoozed: snoozed })).toBe(2);
  });

  it('counts a project that is both active and in the repository once, the active state winning', () => {
    const n = needsYouCount({
      active: [active('p', [card('A1')])],
      repo: [repo('p', [card('A1'), card('A2'), card('A3')])],
      isSnoozed: never,
    });
    expect(n).toBe(1);
    expect(
      needsYouCount({ active: [active('p', null)], repo: [repo('p', [card('A1')])], isSnoozed: never }),
    ).toBe(0);
  });

  it('adds one per active project that needs attention', () => {
    expect(
      needsYouCount({
        active: [active('p', [card('A1')], true), active('q', null, true), active('r', null, false)],
        repo: [repo('s', [card('B1')]), repo('t', null)],
        isSnoozed: never,
      }),
    ).toBe(1 + 2 + 1);
  });
});
