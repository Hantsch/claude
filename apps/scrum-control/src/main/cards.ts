/**
 * One of the two things the app writes into a project: the answer of a card (CONCEPT §11); the other is the intake file (main/intake.ts).
 *
 * A card is a file in the project's cards folder that waits on the user. Answering it sets
 * `status: answered` and writes the lines under `## Answer`; taking the answer back sets
 * `status: open` and empties that section. Nothing else in the file changes, and no other file
 * is touched: no story, no code, nothing of Claude Code's. The text transform itself is the
 * parser's (`plugins/scrum-cockpit/hooks/scan.ts`), so the format is known in one place.
 *
 * The file is read again right before it is written: the snapshot the window shows may be a
 * few seconds old, and a card that was answered, closed or moved in the meantime is refused
 * instead of overwritten. Every path is resolved against the project root and must stay
 * inside it. No runtime electron import: unit-testable in plain Node.
 */

import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative, resolve } from 'node:path';
import {
  cardAnswerLines,
  parseCard,
  withCardAnswer,
  withoutCardAnswer,
  type CardReply,
} from '../core/scrum/parser.ts';
import type { CardActionResult } from '../shared/ipc.ts';

/** A card as the app's own project list names it. Never built from renderer input. */
export interface CardTarget {
  /** The project root. */
  projectPath: string;
  /** The card file, from the project root: `docs/asks/A007-export-format.md`. */
  cardPath: string;
  cardId: string;
}

const CARD_FILE = /^A\d+.*\.md$/i;

/** A note or a free-text answer longer than this is refused: a card is a small file. */
export const REPLY_MAX_CHARS = 4000;

/** Screenshots above this size are not loaded into the window. */
export const EVIDENCE_MAX_BYTES = 8 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export const isImagePath = (path: string): boolean => extname(path).toLowerCase() in IMAGE_TYPES;

/** `relativePath` under `root` as an absolute path, or null when it would leave the root. */
export function insideProject(root: string, relativePath: string): string | null {
  if (relativePath === '' || isAbsolute(relativePath)) return null;
  const base = resolve(root);
  const full = resolve(base, relativePath);
  const back = relative(base, full);
  return back === '' || back.startsWith('..') || isAbsolute(back) ? null : full;
}

/** What the renderer sent, checked: a reply in exactly one of its three shapes, or null. */
export function toReply(raw: unknown): CardReply | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  const text = (input: unknown): string | null =>
    typeof input === 'string' && input.length <= REPLY_MAX_CHARS ? input : null;
  const note = value['note'] === undefined ? '' : text(value['note']);
  if (note === null) return null;
  if (typeof value['text'] === 'string') {
    const body = text(value['text']);
    return body === null || body.trim() === '' ? null : { text: body };
  }
  if (typeof value['option'] === 'number') {
    return Number.isInteger(value['option']) && value['option'] >= 1 ? { option: value['option'], note } : null;
  }
  return value['isDone'] === true ? { isDone: true, note } : null;
}

function fail(message: string): CardActionResult {
  return { ok: false, message };
}

function cardFile(target: CardTarget): string | null {
  return CARD_FILE.test(basename(target.cardPath)) ? insideProject(target.projectPath, target.cardPath) : null;
}

async function rewrite(
  target: CardTarget,
  expected: 'open' | 'answered',
  change: (text: string, options: { number: number; label: string; text: string }[]) => string | null,
  done: string,
): Promise<CardActionResult> {
  const file = cardFile(target);
  if (file === null) return fail(`${target.cardId} is not a card of this project.`);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return fail(`${target.cardId} is gone: its file was closed or moved.`);
  }
  const card = parseCard(target.cardPath, text);
  if (card === null) return fail(`${target.cardId} was closed in the meantime.`);
  if (card.id !== target.cardId) return fail(`${target.cardPath} is no longer card ${target.cardId}.`);
  if (card.status !== expected) {
    return fail(expected === 'open' ? `${target.cardId} is already answered.` : `${target.cardId} is open: there is no answer to take back.`);
  }
  const next = change(text, card.options);
  if (next === null) return fail('Nothing to write: the answer is empty or names no option of this card.');
  try {
    await writeFile(file, next, 'utf8');
  } catch (error) {
    return fail(`Could not write ${target.cardPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { ok: true, message: done };
}

/** Writes the reply under `## Answer` and sets `status: answered`. */
export function answerCard(target: CardTarget, reply: CardReply): Promise<CardActionResult> {
  return rewrite(
    target,
    'open',
    (text, options) => {
      const lines = cardAnswerLines({ options }, reply);
      return lines.length === 0 ? null : withCardAnswer(text, lines);
    },
    `${target.cardId} answered, written to ${target.cardPath}.`,
  );
}

/** Takes an answer back: `status: open`, `## Answer` empty. */
export function reopenCard(target: CardTarget): Promise<CardActionResult> {
  return rewrite(target, 'answered', (text) => withoutCardAnswer(text), `${target.cardId} is open again.`);
}

/** The evidence file a card names, as an absolute path inside the project; null otherwise. */
export function evidenceFile(projectPath: string, evidencePath: string): string | null {
  return insideProject(projectPath, evidencePath.replace(/^\.[\\/]/, ''));
}

/** A screenshot a card names, as a data URL the window can show; null when it is none or too large. */
export async function readEvidenceImage(projectPath: string, evidencePath: string): Promise<string | null> {
  const type = IMAGE_TYPES[extname(evidencePath).toLowerCase()];
  const file = evidenceFile(projectPath, evidencePath);
  if (type === undefined || file === null) return null;
  try {
    if ((await stat(file)).size > EVIDENCE_MAX_BYTES) return null;
    return `data:${type};base64,${(await readFile(file)).toString('base64')}`;
  } catch {
    return null;
  }
}
