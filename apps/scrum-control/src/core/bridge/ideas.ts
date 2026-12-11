/**
 * The released ideas the court hands over (CONCEPT §15), as pure functions: what arrived is checked
 * field by field (an idea that does not fit is dropped and counted, never written), and an idea is
 * turned into the input of the parser's `intakeFile`. Nothing here touches a disk or the network.
 */

import { intakeFile, type IntakeIdea } from '../scrum/parser.ts';
import { BRIDGE_LIMITS, checkBridgeConfirm, type BridgeIdea } from './contract.ts';

/** More ideas than this in one answer are left for the next fetch: a bound on what one request can make the app write. */
export const IDEAS_PER_FETCH = 50;
/** Characters of an idea's text the app is willing to write into a project. */
export const IDEA_TEXT_MAX = 20_000;

const chars = (text: string): number => [...text].length;

function idea(raw: unknown): BridgeIdea | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim() !== '' && chars(value) <= max;
  if (!text(o.id, BRIDGE_LIMITS.id) || !text(o.project, BRIDGE_LIMITS.id) || !text(o.title, BRIDGE_LIMITS.title)) return null;
  if (typeof o.text !== 'string' || chars(o.text) > IDEA_TEXT_MAX) return null;
  if (o.teller !== 'king' && o.teller !== 'queen' && o.teller !== null) return null;
  if (typeof o.proposal !== 'boolean') return null;
  if (typeof o.at !== 'string' || typeof o.releasedAt !== 'string') return null;
  if (typeof o.place !== 'number' || !Number.isInteger(o.place) || o.place < 1) return null;
  return {
    id: o.id,
    project: o.project,
    title: o.title,
    text: o.text,
    teller: o.teller,
    proposal: o.proposal,
    at: o.at,
    releasedAt: o.releasedAt,
    place: o.place,
  };
}

/** The ideas of the court's answer that fit, in the order sent, at most `IDEAS_PER_FETCH`; `dropped` counts the rest that did not fit. */
export function readIdeas(raw: unknown): { ideas: BridgeIdea[]; dropped: number } | null {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { ideas?: unknown }).ideas)) return null;
  const all = (raw as { ideas: unknown[] }).ideas;
  const ideas: BridgeIdea[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const entry of all) {
    const one = idea(entry);
    if (one === null || seen.has(one.id)) dropped += 1;
    else if (ideas.length < IDEAS_PER_FETCH) {
      seen.add(one.id);
      ideas.push(one);
    }
  }
  return { ideas, dropped };
}

/** Who told it, as the intake file's `source` line says it. */
function sourceOf(one: BridgeIdea): string {
  if (one.proposal || one.teller === null) return 'Kingdom, the Projektmeister';
  return one.teller === 'queen' ? 'Kingdom, the Queen' : 'Kingdom, the King';
}

/** What `intakeFile` needs: the court's id, title and text, the date it was told, and the order the King gave. */
export function intakeIdeaOf(one: BridgeIdea): IntakeIdea {
  return { id: one.id, title: one.title, text: one.text, source: sourceOf(one), created: one.at.slice(0, 10), rank: one.place };
}

/** The file name the idea will get; the same for the same id (the parser's rule). */
export const intakeNameOf = (one: BridgeIdea): string => intakeFile(intakeIdeaOf(one)).name;

/**
 * The path the court is told: the intake folder from the project root and the file name, with
 * forward slashes. Null when the contract would refuse it (too long, climbing, absolute): then the
 * file must not be written either, because the confirmation could never be made.
 */
export function confirmPathOf(folder: string, name: string): string | null {
  const path = `${folder.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')}/${name}`;
  return checkBridgeConfirm({ id: 'x', path }).ok ? path : null;
}
