/**
 * The writer of an intake file: the second thing the app writes into a project. It creates one
 * new file in the project's intake folder and nothing else: a hostile id or title cannot take the
 * file out of the folder, an existing file is never rewritten, and a folder that is not the
 * project's intake (missing, without ai-scrum's README, outside the project) gets nothing.
 */

import { mkdir, readFile, readdir, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { intakeFile, parseIntake } from '../../src/core/scrum/parser.ts';
import { writeIntakeIdea, writeOrder } from '../../src/main/intake.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const idea = { id: 'idee-4', title: 'Vorratsliste', text: 'Mehl, Salz, Honig und Hefe.', source: 'Kingdom, the King', created: '2026-12-10', rank: 2 };

async function project(options: { readme?: boolean; folder?: string } = {}) {
  const root = await makeTempDir('sc-intake-');
  const folder = options.folder ?? 'docs/intake';
  await mkdir(join(root, folder), { recursive: true });
  if (options.readme !== false) await writeFile(join(root, folder, 'README.md'), '# Intake\n');
  return { root, folder };
}

const names = async (dir: string): Promise<string[]> => (await readdir(dir)).sort();

describe('writing an idea into the intake', () => {
  it('creates the file the parser builds, with the name and text of intakeFile', async () => {
    const { root, folder } = await project();
    const result = await writeIntakeIdea({ projectPath: root, folder }, idea);
    expect(result).toEqual({ ok: true, name: 'idee-4.md', written: true });
    const text = await readFile(join(root, folder, 'idee-4.md'), 'utf8');
    expect(text).toBe(intakeFile(idea).text);
    expect(parseIntake('docs/intake/idee-4.md', text)).toMatchObject({ id: 'idee-4', title: 'Vorratsliste', status: 'open', rank: 2, text: idea.text });
    expect(await names(join(root, folder))).toEqual(['README.md', 'idee-4.md']);
  });

  it('leaves an existing file as it is and says it was there', async () => {
    const { root, folder } = await project();
    const file = join(root, folder, 'idee-4.md');
    const edited = '---\nid: idee-4\ntitle: Vorratsliste\nstatus: taken\nstory: 7\n---\n\nChanged by the project.\n';
    await writeFile(file, edited);
    expect(await writeIntakeIdea({ projectPath: root, folder }, idea)).toEqual({ ok: true, name: 'idee-4.md', written: false });
    expect(await readFile(file, 'utf8')).toBe(edited);
    // A second delivery of a file the first call wrote is the same case.
    const second = await project();
    await writeIntakeIdea({ projectPath: second.root, folder: second.folder }, idea);
    expect(await writeIntakeIdea({ projectPath: second.root, folder: second.folder }, idea)).toEqual({ ok: true, name: 'idee-4.md', written: false });
    expect(await names(join(second.root, second.folder))).toEqual(['README.md', 'idee-4.md']);
  });

  it('keeps a hostile id and title inside the folder and inside one file', async () => {
    const { root, folder } = await project();
    const hostile = {
      ...idea,
      id: '../../../outside\n---\nstatus: dropped',
      title: '..\\..\\evil\n---\nstory: 9\nstatus: taken # x',
      source: 'a\n---\nrank: 1',
    };
    const result = await writeIntakeIdea({ projectPath: root, folder }, hostile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.name).toMatch(/^[a-z0-9][a-z0-9-]*\.md$/);
    expect(await names(root)).toEqual(['docs']);
    expect(await names(join(root, 'docs'))).toEqual(['intake']);
    expect(await names(join(root, folder))).toEqual(['README.md', result.name]);
    const item = parseIntake(`docs/intake/${result.name}`, await readFile(join(root, folder, result.name), 'utf8'));
    expect(item).toMatchObject({ status: 'open', story: null });
  });

  it('does not call a folder or another idea\'s file of the same name "there already"', async () => {
    const { root, folder } = await project();
    await mkdir(join(root, folder, 'idee-4.md'));
    expect(await writeIntakeIdea({ projectPath: root, folder }, idea)).toMatchObject({ ok: false, reason: 'unwritable' });
    const other = await project();
    await writeFile(join(other.root, other.folder, 'idee-4.md'), intakeFile({ ...idea, id: 'someone-else', title: 'Other' }).text);
    expect(await writeIntakeIdea({ projectPath: other.root, folder: other.folder }, idea)).toMatchObject({ ok: false, reason: 'unwritable' });
  });

  it('refuses a folder that leaves the project, by path or through a link', async () => {
    const { root } = await project();
    const other = await makeTempDir('sc-intake-other-');
    await writeFile(join(other, 'README.md'), '# not ours\n');
    const climbing = await writeIntakeIdea({ projectPath: root, folder: `../${other.split(/[\\/]/).pop()}` }, idea);
    expect(climbing).toMatchObject({ ok: false, reason: 'outside' });
    expect(await writeIntakeIdea({ projectPath: root, folder: other }, idea)).toMatchObject({ ok: false, reason: 'outside' });
    expect(await writeIntakeIdea({ projectPath: root, folder: '' }, idea)).toMatchObject({ ok: false, reason: 'outside' });

    // A junction (a directory link that needs no privilege on Windows) inside the project that points out of it.
    await symlink(other, join(root, 'linked'), 'junction');
    expect(await writeIntakeIdea({ projectPath: root, folder: 'linked' }, idea)).toMatchObject({ ok: false, reason: 'outside' });
    expect(await names(other)).toEqual(['README.md']);
  });

  it('writes nothing where ai-scrum does not know the intake, and never makes the folder', async () => {
    const without = await project({ readme: false });
    expect(await writeIntakeIdea({ projectPath: without.root, folder: without.folder }, idea)).toMatchObject({ ok: false, reason: 'unknown-intake' });
    expect(await names(join(without.root, without.folder))).toEqual([]);

    const bare = await makeTempDir('sc-intake-bare-');
    expect(await writeIntakeIdea({ projectPath: bare, folder: 'docs/intake' }, idea)).toMatchObject({ ok: false, reason: 'unknown-intake' });
    expect(await names(bare)).toEqual([]);
  });
});

describe('writing the order of the ideas', () => {
  it("writes the court's order of the ideas into ORDER.md and nothing else", async () => {
    const { root, folder } = await project({ folder: 'docs/ideas' });
    await writeFile(join(root, folder, 'wetter.md'), 'an idea file\n');
    expect(await writeOrder({ projectPath: root, folder }, ['wetter', 'idee-4'])).toEqual({ ok: true });
    expect(await writeOrder({ projectPath: root, folder }, ['idee-4', 'wetter'])).toEqual({ ok: true });
    const text = await readFile(join(root, folder, 'ORDER.md'), 'utf8');
    expect(text).toMatch(/do not edit/);
    expect(text.split('\n').filter((line) => /^\d+\. /.test(line))).toEqual(['1. idee-4', '2. wetter']);
    expect(await names(join(root, folder))).toEqual(['ORDER.md', 'README.md', 'wetter.md']);
    expect(await readFile(join(root, folder, 'wetter.md'), 'utf8')).toBe('an idea file\n');
  });

  it('does not rewrite ORDER.md when its content would be the same', async () => {
    const { root, folder } = await project({ folder: 'docs/ideas' });
    await writeOrder({ projectPath: root, folder }, ['a', 'b']);
    const file = join(root, folder, 'ORDER.md');
    const old = new Date('2020-01-01T00:00:00Z');
    await utimes(file, old, old);
    expect(await writeOrder({ projectPath: root, folder }, ['a', 'b'])).toEqual({ ok: true });
    expect((await stat(file)).mtime.getTime()).toBe(old.getTime());
    await writeOrder({ projectPath: root, folder }, ['b', 'a']);
    expect((await stat(file)).mtime.getTime()).not.toBe(old.getTime());
  });

  it('makes no folder, leaves a link alone and takes no id that is not a plain name', async () => {
    const { root, folder } = await project({ folder: 'docs/ideas' });
    expect((await writeOrder({ projectPath: root, folder: 'docs/none' }, ['a'])).ok).toBe(false);
    expect(await names(join(root, 'docs'))).toEqual(['ideas']);
    expect((await writeOrder({ projectPath: root, folder }, ['../x'])).ok).toBe(false);
    expect((await writeOrder({ projectPath: root, folder: '../elsewhere' }, ['a'])).ok).toBe(false);
    await writeFile(join(root, 'target.md'), 'mine');
    try {
      await symlink(join(root, 'target.md'), join(root, folder, 'ORDER.md'));
    } catch {
      return; // no symlink rights on this machine
    }
    expect((await writeOrder({ projectPath: root, folder }, ['a'])).ok).toBe(false);
    expect(await readFile(join(root, 'target.md'), 'utf8')).toBe('mine');
  });
});
