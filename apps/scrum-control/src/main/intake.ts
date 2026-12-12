/**
 * The second thing the app writes into a project: one intake file for an idea the court released
 * (CONCEPT §15). A new file only, in the project's intake folder: it is created exclusively
 * (`wx`), so an existing file is never touched, and nothing is ever changed, moved or deleted. No
 * git, no program, no other folder: the folder must already exist and hold ai-scrum's README (a
 * project whose ai-scrum does not know the intake gets nothing), and the file's name comes from
 * the parser's `intakeFile`, which only ever builds `<letters, digits, dashes>.md`.
 *
 *
 * The third write is `writeOrder`: the one file `ORDER.md` in the project's `ideas-path` folder, rewritten
 * whole with the court's order of the ideas and nothing else; the folder must exist, a link is refused.
 *
 * The project is named by the caller (`bridge.ts`, which resolves a key among the projects the
 * owner ticked); the folder is the one the last scan read from the project's profile, checked
 * here to lie inside the project, symlinks resolved, before anything is written. No Electron
 * import: unit-testable in plain Node.
 */

import { lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { intakeFile, parseIntake, type IntakeIdea } from '../core/scrum/parser.ts';
import { insideProject } from './cards.ts';

/** Where an idea goes: the project root and its intake folder from the root (`docs/intake`). */
export interface IntakeTarget {
  projectPath: string;
  folder: string;
}

export type IntakeWrite =
  /** `written` is false when the file was there already: it was left as it was. */
  | { ok: true; name: string; written: boolean }
  | { ok: false; reason: 'unknown-intake' | 'outside' | 'unwritable'; message: string };

const PLAIN_NAME = /^[a-z0-9][a-z0-9-]*\.md$/;

const within = (root: string, path: string): boolean => {
  const back = relative(root, path);
  return back !== '' && back !== '..' && !back.startsWith(`..${sep}`) && !isAbsolute(back);
};

/** Creates the idea's file in the intake folder, or finds it there already. Never overwrites. */
export async function writeIntakeIdea(target: IntakeTarget, idea: IntakeIdea): Promise<IntakeWrite> {
  const { name, text } = intakeFile(idea);
  const outside = (): IntakeWrite => ({ ok: false, reason: 'outside', message: 'The intake folder lies outside the project.' });
  if (!PLAIN_NAME.test(name)) return outside();

  const lexical = insideProject(target.projectPath, target.folder);
  if (lexical === null) return outside();
  let folder: string;
  try {
    const root = await realpath(target.projectPath);
    folder = await realpath(lexical);
    if (!within(root, folder)) return outside();
  } catch {
    return { ok: false, reason: 'unknown-intake', message: 'The intake folder does not exist.' };
  }
  let entries: string[];
  try {
    entries = await readdir(folder);
  } catch {
    return { ok: false, reason: 'unwritable', message: 'The intake folder cannot be read.' };
  }
  // The README is what ai-scrum's setup puts there; without it this project does not know the intake.
  if (!entries.some((entry) => entry.toLowerCase() === 'readme.md')) {
    return { ok: false, reason: 'unknown-intake', message: 'Its ai-scrum does not know the intake yet.' };
  }

  const file = join(folder, name);
  if (!within(folder, file) || relative(folder, file) !== name) return outside();
  try {
    await writeFile(file, text, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      return { ok: false, reason: 'unwritable', message: `The file could not be written: ${error instanceof Error ? error.message : String(error)}` };
    }
    // `wx` also fails on a folder, a dangling link or another idea's file (a name clash): only this idea's own file counts as "there already".
    try {
      const found = (await lstat(file)).isFile() ? parseIntake(`${target.folder}/${name}`, await readFile(file, 'utf8')) : null;
      if (found !== null && typeof found !== 'string' && found.id === idea.id) return { ok: true, name, written: false };
    } catch {
      /* unreadable: treated like any other file that is not this idea's */
    }
    return { ok: false, reason: 'unwritable', message: `A file named ${name} is in the way and is not this idea's.` };
  }
  return { ok: true, name, written: true };
}

const ORDER_FILE = 'ORDER.md';
const ORDER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export type OrderWrite = { ok: true } | { ok: false; reason: 'unknown-folder' | 'outside' | 'unwritable'; message: string };

/** The text of ORDER.md: a header that says whose it is, then the ids as a numbered list. */
export const orderText = (ids: readonly string[]): string =>
  `# Order of the ideas\n\nWritten by the court (the Kingdom), do not edit: it is rewritten whenever the King changes the order.\nIdeas not named here come after these, by date.\n\n${ids.map((id, i) => `${i + 1}. ${id}`).join('\n')}\n`;

/** Rewrites ORDER.md in the project's idea folder. Never makes a folder, never touches another file, refuses a link. */
export async function writeOrder(target: IntakeTarget, ids: readonly string[]): Promise<OrderWrite> {
  const outside = (): OrderWrite => ({ ok: false, reason: 'outside', message: 'The ideas folder lies outside the project.' });
  if (!ids.every((id) => ORDER_ID.test(id))) return { ok: false, reason: 'unwritable', message: 'An id in the order is not a plain name.' };
  const lexical = insideProject(target.projectPath, target.folder);
  if (lexical === null) return outside();
  let folder: string;
  try {
    const root = await realpath(target.projectPath);
    folder = await realpath(lexical);
    if (!within(root, folder)) return outside();
  } catch {
    return { ok: false, reason: 'unknown-folder', message: 'The ideas folder does not exist.' };
  }
  const file = join(folder, ORDER_FILE);
  try {
    const info = await lstat(file);
    if (!info.isFile()) return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} is a link or folder and is left alone.` };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} cannot be read.` };
  }
  const next = orderText(ids);
  // Same content: no write, so the file's time and a watcher do not churn.
  if ((await readFile(file, 'utf8').catch(() => null)) === next) return { ok: true };
  try {
    await writeFile(file, next, 'utf8');
  } catch (error) {
    return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} could not be written: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { ok: true };
}
