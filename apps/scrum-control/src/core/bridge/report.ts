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
  BRIDGE_MOMENT,
  type BridgeIdeaFile,
  type BridgeIdeaStory,
  type BridgeIntakeItem,
  type BridgePlan,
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

/** A day the contract accepts (`YYYY-MM-DD`, a real date), else null: one typed date must never make the court refuse the whole report. */
const dayOrNull = (value: string | null | undefined): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;

/** A moment the contract accepts (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`, a real one), else null, for the same reason. */
const momentOrNull = (value: string | null | undefined): string | null =>
  typeof value === 'string' && BRIDGE_MOMENT.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;

const storiesOf = (stories: Snapshot['intake'][number]['stories']): BridgeIdeaStory[] =>
  // What is not done yet first, so a long list never cuts off the stories the court still waits on.
  [...stories.filter((st) => st.status !== 'done'), ...stories.filter((st) => st.status === 'done')]
    .slice(0, BRIDGE_LIMITS.ideaStories)
    .map((st) => ({
      id: clip(st.id, BRIDGE_LIMITS.id),
      title: clip(st.title, BRIDGE_LIMITS.title),
      status: clip(st.status, BRIDGE_LIMITS.word),
      sprint: st.sprint === null ? null : clip(st.sprint, BRIDGE_LIMITS.id),
      doneOn: momentOrNull(st.doneOn),
    }));

/** The fates first (`taken`, `dropped`): they are what the court acts on, so a long list never cuts them off. */
function intakeOf(snap: Snapshot): BridgeIntakeItem[] {
  const fated = snap.intake.filter((item) => item.status !== 'open');
  const open = snap.intake.filter((item) => item.status === 'open');
  return [...fated, ...open].slice(0, BRIDGE_LIMITS.intake).map((item) => ({
    id: clip(item.id, BRIDGE_LIMITS.id),
    status: clip(item.status, BRIDGE_LIMITS.word),
    story: item.story === null ? null : clip(item.story, BRIDGE_LIMITS.id),
    stories: storiesOf(item.stories),
  }));
}

const IDEA_ID = /^[a-z0-9][a-z0-9-]*$/;

/** Only the contract's fields of an idea file: never its body or its path. */
function ideasOf(snap: Snapshot): BridgeIdeaFile[] {
  // An id outside the contract's pattern would make the court refuse the whole report, so the file is dropped.
  return (snap.ideas ?? []).filter((idea) => IDEA_ID.test(idea.id)).slice(0, BRIDGE_LIMITS.ideaFiles).map((idea) => ({
    id: clip(idea.id, BRIDGE_LIMITS.id),
    title: clip(idea.title, BRIDGE_LIMITS.name),
    summary: clip(idea.summary, BRIDGE_LIMITS.summary),
    date: dayOrNull(idea.date),
    stories: storiesOf(idea.stories),
    intake: idea.intake === null ? null : clip(idea.intake, BRIDGE_LIMITS.id),
  }));
}

/** Only the contract's fields of a plan result: never its path, its planned stamp or its phase. */
function plansOf(snap: Snapshot): BridgePlan[] {
  const L = BRIDGE_LIMITS;
  return (snap.plans ?? []).slice(0, L.plans).map((plan) => ({
    card: clip(plan.card, L.id),
    from: plan.from,
    choice: plan.choice,
    why: clip(plan.why, L.sentence),
    stories: plan.stories.slice(0, L.planStories).map((st) => ({ id: clip(st.id, L.id), title: clip(st.title, L.title), sentence: clip(st.sentence, L.sentence) })),
    phases: plan.phases.slice(0, L.planPhases).map((ph) => ({ number: ph.number, title: clip(ph.title, L.title), text: clip(ph.text, L.phaseText) })),
    assumptions: plan.assumptions.slice(0, L.planLines).map((a) => clip(a, L.sentence)),
    questions: plan.questions.slice(0, L.planLines).map((q) => ({ text: clip(q.text, L.question), card: q.card === null ? null : clip(q.card, L.id) })),
    concept: plan.concept === null ? null : clip(plan.concept, L.path),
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
    ...(ideasOf(snap).length > 0 ? { ideas: ideasOf(snap) } : {}),
    ...(snap.intakeKnown === true && (snap.plans ?? []).length > 0 ? { plans: plansOf(snap) } : {}),
    lastRelease: snap.lastRelease === null || snap.lastRelease === undefined ? null : { version: clip(snap.lastRelease.version, L.word), date: momentOrNull(snap.lastRelease.date) },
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
