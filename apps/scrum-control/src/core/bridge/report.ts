/**
 * The bridge's report, built from what the app has already read (CONCEPT §15). Pure: a `Snapshot`
 * of each ticked project goes in, a `BridgeReport` of the contract (`contract.ts`) comes out, and
 * nothing else about the PC does. The contract's optional `intake` is the state of the ideas in a
 * project's intake folder (id, status, story) and is left out while that project's ai-scrum does
 * not know the intake: absent means "not reported", an empty list means "reported, none". Fields
 * are picked one by one, never spread, so a field the
 * parser learns later cannot leak into a report: no path, no code, no story text, no session data.
 */

import { currentMilestone } from '../scrum/parser.ts';
import type { Snapshot } from '../scrum/parser.ts';
import {
  BRIDGE_CONTRACT_VERSION,
  BRIDGE_LIMITS,
  type BridgeIntakeItem,
  type BridgeProject,
  type BridgeReleaseVerdict,
  type BridgeReport,
} from './contract.ts';

/** One project the owner ticked, as the report needs it. `pathKey` only seeds a stable name; it never leaves the PC. */
export interface BridgeSource {
  pathKey: string;
  name: string;
  sensitive: boolean;
  snapshot: Snapshot;
}

/** At most `max` characters (not UTF-16 units), never empty: the contract refuses an empty text. */
function clip(text: string, max: number): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return (chars.length > max ? chars.slice(0, max).join('').trim() : chars.join('')) || '-';
}

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0').slice(0, 6);
}

function slug(name: string): string {
  // A character that is no letter or digit is dropped ("T&T" is "tt"); spaces, dashes and underscores become one dash.
  const plain = name.toLowerCase().replace(/[^a-z0-9\s_-]+/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');
  return plain.slice(0, 60).replace(/-+$/, '') || 'project';
}

/**
 * The register's key of each project: its folder name as a slug. Two projects that would share one
 * get a short hash of their (PC-side) path key behind it, so the key stays the same while the
 * project stays where it is. The path itself is never sent.
 */
export function bridgeKeys(items: readonly { pathKey: string; name: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(slug(item.name), (counts.get(slug(item.name)) ?? 0) + 1);
  const keys = new Map<string, string>();
  for (const item of items) {
    const base = slug(item.name);
    keys.set(item.pathKey, (counts.get(base) ?? 0) > 1 ? `${base}-${hash(item.pathKey)}` : base);
  }
  return keys;
}

function verdict(kind: string | null | undefined): BridgeReleaseVerdict {
  return kind === 'yes' || kind === 'NO' || kind === 'UNVERIFIED' ? kind : 'unknown';
}

/** The fates first (`taken`, `dropped`): they are what the court acts on, so a long list never cuts them off. */
function intakeOf(snap: Snapshot): BridgeIntakeItem[] {
  const fated = snap.intake.filter((item) => item.status !== 'open');
  const open = snap.intake.filter((item) => item.status === 'open');
  return [...fated, ...open].slice(0, BRIDGE_LIMITS.intake).map((item) => ({
    id: clip(item.id, BRIDGE_LIMITS.id),
    status: clip(item.status, BRIDGE_LIMITS.word),
    story: item.story === null ? null : clip(item.story, BRIDGE_LIMITS.id),
  }));
}

function projectOf(key: string, source: BridgeSource): BridgeProject {
  const { snapshot: snap } = source;
  const L = BRIDGE_LIMITS;
  const milestone = currentMilestone(snap);
  return {
    key,
    name: clip(source.name, L.name),
    sensitive: source.sensitive,
    stage: clip(snap.stage.name, L.word),
    milestone: milestone === null ? null : clip(milestone.id, L.word),
    sprints: snap.sprints.slice(0, L.sprints).map((sprint) => ({
      id: clip(sprint.id, L.id),
      title: clip(sprint.title, L.title),
      status: clip(sprint.status, L.word),
      storiesDone: Math.min(sprint.stories.filter((story) => story.isDone).length, L.stories),
      storiesTotal: Math.min(sprint.stories.length, L.stories),
    })),
    stories: snap.stories.slice(0, L.stories).map((story) => ({
      id: clip(story.id, L.id),
      title: clip(story.title, L.title),
      status: clip(story.status, L.word),
    })),
    cards: snap.cards.slice(0, L.cards).map((card) => ({
      id: clip(card.id, L.id),
      kind: card.kind === 'decide' || card.kind === 'do' ? card.kind : 'look',
      title: clip(card.title, L.title),
      holdsWork: card.holds !== null,
    })),
    techDebt: Math.min(snap.techDebt.count, L.techDebt),
    release: verdict(snap.release?.kind),
    readAt: new Date(Number.isFinite(snap.readAt) ? snap.readAt : 0).toISOString(),
    ...(snap.intakeKnown === true ? { intake: intakeOf(snap) } : {}),
  };
}

/** The report of the ticked projects (the caller passes only those), in the order given (the repository's order, which is stable). */
export function buildReport(sources: readonly BridgeSource[], keyedAmong: readonly { pathKey: string; name: string }[] = sources): BridgeReport {
  // Keys are made among every project that could be ticked, so ticking a namesake never renames one already reported.
  const keys = bridgeKeys(keyedAmong);
  const projects = sources
    .map((source) => projectOf(keys.get(source.pathKey) as string, source))
    .slice(0, BRIDGE_LIMITS.projects);
  return { contract: BRIDGE_CONTRACT_VERSION, projects };
}

/** What counts as "changed": any difference in the report's fields, except the time the PC read the project, which moves on every scan. */
export function reportFingerprint(report: BridgeReport): string {
  return JSON.stringify({ ...report, projects: report.projects.map((project) => ({ ...project, readAt: '' })) });
}
