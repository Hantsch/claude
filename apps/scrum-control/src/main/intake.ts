/**
 * The second thing the app writes into a project: one intake file for an idea the court released
 * (CONCEPT §15). A new file only, in the project's intake folder: it is created exclusively
 * (`wx`), so an existing file is never touched, and nothing is ever changed, moved or deleted. No
 * git, no program, no other folder: the folder must already exist and hold ai-scrum's README (a
 * project whose ai-scrum does not know the intake gets nothing), and the file's name comes from
 * the parser's `intakeFile`, which only ever builds `<letters, digits, dashes>.md`.
 *
 * One change is allowed to such a file afterwards, by `setIntakeColumn`: its `column:` line, so
 * the card's place at court follows it. Only in a file the app wrote (this id, a `Kingdom,`
 * source, a plain file, no link), and only that line: `status` and `story`, which the project's
 * own workflow writes, and every other byte stay as they are.
 *
 * The third write is `writeOrder`: the one file `ORDER.md` in the project's `ideas-path` folder, rewritten
 * whole with the court's order of the ideas and nothing else; the folder must exist, a link is refused.
 *
 * The project is named by the caller (`bridge.ts`, which resolves a key among the projects the
 * owner ticked); the folder is the one the last scan read from the project's profile, checked
 * here to lie inside the project, symlinks resolved, before anything is written. No Electron
 * import: unit-testable in plain Node.
 */

import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { intakeFile, orderText, parseIntake, withIntakeColumn, type IntakeIdea } from '../core/scrum/parser.ts';
import { projectFolder, within } from './projectFolder.ts';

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

type FolderRefusal = { ok: false; reason: 'unknown-intake' | 'outside' | 'unwritable'; message: string };

const outsideIntake = (): FolderRefusal => ({ ok: false, reason: 'outside', message: 'The intake folder lies outside the project.' });

/** The real intake folder: inside the project with links resolved, and holding ai-scrum's README. */
async function intakeFolder(target: IntakeTarget): Promise<{ ok: true; folder: string } | FolderRefusal> {
  const real = await projectFolder(target.projectPath, target.folder);
  if (!real.ok) return real.reason === 'outside' ? outsideIntake() : { ok: false, reason: 'unknown-intake', message: 'The intake folder does not exist.' };
  const folder = real.folder;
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
  return { ok: true, folder };
}

/** Creates the idea's file in the intake folder, or finds it there already. Never overwrites. */
export async function writeIntakeIdea(target: IntakeTarget, idea: IntakeIdea): Promise<IntakeWrite> {
  const { name, text } = intakeFile(idea);
  if (!PLAIN_NAME.test(name)) return outsideIntake();
  const resolved = await intakeFolder(target);
  if (!resolved.ok) return resolved;
  const { folder } = resolved;

  const file = join(folder, name);
  if (!within(folder, file) || relative(folder, file) !== name) return outsideIntake();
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

export type ColumnWrite =
  /** `changed` is false when the file is not there or already says this column. */
  | { ok: true; changed: boolean }
  | { ok: false; reason: 'unknown-intake' | 'outside' | 'unwritable' | 'foreign'; message: string };

/**
 * Sets the `column:` line of the intake file the app wrote for this id, and nothing else. A file
 * the app did not write (another id, a source not from the court, a link or folder) is refused; a
 * missing file is no error, since the project may have removed it.
 */
export async function setIntakeColumn(target: IntakeTarget, id: string, column: 'konzept' | 'bereit'): Promise<ColumnWrite> {
  if (column !== 'konzept' && column !== 'bereit') return { ok: false, reason: 'unwritable', message: 'Not a column of an intake file.' };
  const { name } = intakeFile({ id, title: '', text: '', source: '', created: '' });
  if (!PLAIN_NAME.test(name)) return outsideIntake();
  const resolved = await intakeFolder(target);
  if (!resolved.ok) return resolved;
  const { folder } = resolved;
  const file = join(folder, name);
  if (!within(folder, file) || relative(folder, file) !== name) return outsideIntake();
  const foreign = (why: string): ColumnWrite => ({ ok: false, reason: 'foreign', message: `${name} ${why}; it is left as it is.` });

  // Read right before the write, so the line the project's workflow last wrote is what is kept.
  let old: string;
  try {
    if (!(await lstat(file)).isFile()) return foreign('is a link or folder');
    old = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, changed: false };
    return { ok: false, reason: 'unwritable', message: `${name} cannot be read.` };
  }
  const found = parseIntake(`${target.folder}/${name}`, old);
  if (typeof found === 'string' || found.id !== id) return foreign('is not this idea\'s file');
  if (!found.source.startsWith('Kingdom,')) return foreign('was not written by the court');
  const next = withIntakeColumn(old, column);
  if (next === old) return { ok: true, changed: false };
  try {
    await writeFile(file, next, 'utf8');
  } catch (error) {
    return { ok: false, reason: 'unwritable', message: `${name} could not be written: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { ok: true, changed: true };
}

const ORDER_FILE = 'ORDER.md';
const ORDER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** One id of the order and the court's column for it; null when an older court sent no columns. */
export type OrderEntry = Parameters<typeof orderText>[0][number];
const ORDER_COLUMNS: readonly (OrderEntry['column'])[] = ['bereit', 'konzept', 'offen', null];

export type OrderWrite = { ok: true } | { ok: false; reason: 'unknown-folder' | 'outside' | 'unwritable'; message: string };

/** Rewrites ORDER.md in the project's idea folder. Never makes a folder, never touches another file, refuses a link. */
export async function writeOrder(target: IntakeTarget, entries: readonly OrderEntry[]): Promise<OrderWrite> {
  const outside = (): OrderWrite => ({ ok: false, reason: 'outside', message: 'The ideas folder lies outside the project.' });
  if (!entries.every(({ id, column }) => ORDER_ID.test(id) && ORDER_COLUMNS.includes(column))) return { ok: false, reason: 'unwritable', message: 'An id in the order is not a plain name.' };
  const real = await projectFolder(target.projectPath, target.folder);
  if (!real.ok) return real.reason === 'outside' ? outside() : { ok: false, reason: 'unknown-folder', message: 'The ideas folder does not exist.' };
  const folder = real.folder;
  const file = join(folder, ORDER_FILE);
  try {
    const info = await lstat(file);
    if (!info.isFile()) return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} is a link or folder and is left alone.` };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} cannot be read.` };
  }
  const next = orderText(entries.map(({ id, column }) => ({ id, column })));
  // Same content: no write, so the file's time and a watcher do not churn.
  if ((await readFile(file, 'utf8').catch(() => null)) === next) return { ok: true };
  try {
    await writeFile(file, next, 'utf8');
  } catch (error) {
    return { ok: false, reason: 'unwritable', message: `${ORDER_FILE} could not be written: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { ok: true };
}
