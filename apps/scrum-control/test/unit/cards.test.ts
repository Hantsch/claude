/**
 * The one write the app makes into a project (CONCEPT §11): a card's answer. These tests work
 * on real files in a temp project, because the promise is about bytes on disk - which file
 * changes, which lines, and that nothing else does.
 */

import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EVIDENCE_MAX_BYTES,
  REPLY_MAX_CHARS,
  answerCard,
  answerFromCourt,
  evidenceFile,
  insideProject,
  isImagePath,
  readEvidenceImage,
  reopenCard,
  toReply,
  type CardTarget,
} from '../../src/main/cards.ts';
import { InboxStore, inboxKey, laterUntil } from '../../src/main/inboxStore.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const DECIDE = [
  '---',
  'id: A007',
  'kind: decide',
  'status: open',
  'story: 042',
  'sprint: none',
  'holds: story 042 stays draft',
  'assumed: none',
  'created: 2026-12-07',
  '---',
  '',
  '# Which format does the export write?',
  '',
  '## Context',
  '',
  'Story 042 adds an export, and the requirement does not say for whom.',
  '',
  '## Task',
  '',
  '1. **CSV only**: covers the users the story names.',
  '2. **JSON only**: what the partner tool imports.',
  '',
  '## Evidence',
  '',
  'none',
  '',
  '## Answer',
  '',
].join('\n');

const DO = DECIDE.replace('id: A007', 'id: A008')
  .replace('kind: decide', 'kind: do')
  .replace(/1\. \*\*CSV[\s\S]*imports\./, '1. In `engine/`: `git push`\n\nExpect: the deploy runs through.');

const STORY = '---\nid: 042\ntitle: Export\nstatus: draft\n---\n';

async function projectWith(files: Record<string, string>): Promise<string> {
  const root = join(await makeTempDir('sc-cards-'), 'proj');
  for (const [path, content] of Object.entries({ 'docs/requirements/042-export.md': STORY, ...files })) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

/** Every file under `dir` with its content, so "nothing else changed" can be compared. */
async function tree(dir: string, prefix = ''): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) Object.assign(out, await tree(dir, path));
    else out[path] = await readFile(join(dir, path), 'utf8');
  }
  return out;
}

const target = (root: string, cardPath: string, cardId: string): CardTarget => ({ projectPath: root, cardPath, cardId });

describe('answering a card', () => {
  it('writes the status and the lines under Answer, and nothing else in the project', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE, 'docs/asks/A008-push.md': DO });
    const before = await tree(root);

    const result = await answerCard(target(root, 'docs/asks/A007-export-format.md', 'A007'), {
      option: 2,
      note: 'and name the story for CSV',
    });
    expect(result).toEqual({ ok: true, message: 'A007 answered, written to docs/asks/A007-export-format.md.' });

    const after = await tree(root);
    expect(after['docs/asks/A007-export-format.md']).toBe(
      DECIDE.replace('status: open', 'status: answered').replace(
        /## Answer\n$/,
        '## Answer\n\n2. JSON only\nand name the story for CSV\n',
      ),
    );
    // One file changed; no file was added or removed.
    expect({ ...after, 'docs/asks/A007-export-format.md': '' }).toEqual({ ...before, 'docs/asks/A007-export-format.md': '' });
  });

  it('says Done for a do card, and takes free text as it is', async () => {
    const root = await projectWith({ 'docs/asks/A008-push.md': DO, 'docs/asks/A007-export-format.md': DECIDE });
    expect((await answerCard(target(root, 'docs/asks/A008-push.md', 'A008'), { isDone: true })).ok).toBe(true);
    expect(await readFile(join(root, 'docs/asks/A008-push.md'), 'utf8')).toMatch(/status: answered[\s\S]*## Answer\n\nDone\n$/);

    await answerCard(target(root, 'docs/asks/A007-export-format.md', 'A007'), { text: 'Neither.\nWait for the partner.' });
    expect(await readFile(join(root, 'docs/asks/A007-export-format.md'), 'utf8')).toMatch(
      /## Answer\n\nNeither\.\nWait for the partner\.\n$/,
    );
  });

  it('taking the answer back restores the card byte for byte', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE });
    const card = target(root, 'docs/asks/A007-export-format.md', 'A007');
    await answerCard(card, { option: 1 });
    expect(await reopenCard(card)).toEqual({ ok: true, message: 'A007 is open again.' });
    expect(await readFile(join(root, 'docs/asks/A007-export-format.md'), 'utf8')).toBe(DECIDE);
    // Nothing to take back twice.
    expect(await reopenCard(card)).toEqual({ ok: false, message: 'A007 is open: there is no answer to take back.' });
  });

  it('refuses a card that changed since the window read it, and writes nothing', async () => {
    const answered = DECIDE.replace('status: open', 'status: answered').replace(/## Answer\n$/, '## Answer\n\n1. CSV only\n');
    const root = await projectWith({
      'docs/asks/A007-export-format.md': answered,
      'docs/asks/A009-closed.md': DECIDE.replace('id: A007', 'id: A009').replace('status: open', 'status: closed'),
      'docs/asks/A010-other.md': DECIDE.replace('id: A007', 'id: A011'),
    });
    const before = await tree(root);

    expect(await answerCard(target(root, 'docs/asks/A007-export-format.md', 'A007'), { option: 2 })).toEqual({
      ok: false,
      message: 'A007 is already answered.',
    });
    expect((await answerCard(target(root, 'docs/asks/A009-closed.md', 'A009'), { option: 1 })).message).toBe(
      'A009 was closed in the meantime.',
    );
    // The file is there, but it is a different card now.
    expect((await answerCard(target(root, 'docs/asks/A010-other.md', 'A010'), { option: 1 })).message).toBe(
      'docs/asks/A010-other.md is no longer card A010.',
    );
    // Moved to done/ by a workflow command.
    expect((await answerCard(target(root, 'docs/asks/A012-gone.md', 'A012'), { option: 1 })).message).toBe(
      'A012 is gone: its file was closed or moved.',
    );
    expect(await tree(root)).toEqual(before);
  });

  it('refuses an answer that says nothing or names no option', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE });
    const card = target(root, 'docs/asks/A007-export-format.md', 'A007');
    const refused = 'Nothing to write: the answer is empty or names no option of this card.';
    expect((await answerCard(card, { option: 3 })).message).toBe(refused);
    expect((await answerCard(card, { text: ' \n ' })).message).toBe(refused);
    expect(await readFile(join(root, 'docs/asks/A007-export-format.md'), 'utf8')).toBe(DECIDE);
  });

  it('writes only a card file inside the project', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE, 'docs/asks/README.md': DECIDE });
    await writeFile(join(root, '..', 'A007-outside.md'), DECIDE);
    const before = await tree(join(root, '..'));
    const refused = 'A007 is not a card of this project.';

    // Outside the project root, an absolute path, a story, the README: none of them is a card.
    for (const path of ['../A007-outside.md', join(root, 'docs/asks/A007-export-format.md'), 'docs/requirements/042-export.md', 'docs/asks/README.md']) {
      expect((await answerCard(target(root, path, 'A007'), { option: 1 })).message).toBe(refused);
      expect((await reopenCard(target(root, path, 'A007'))).message).toBe(refused);
    }
    expect(await tree(join(root, '..'))).toEqual(before);
  });
});

describe('what the window may send', () => {
  it('a reply is an option, Done or text, and nothing else', () => {
    expect(toReply({ option: 2 })).toEqual({ option: 2, note: '' });
    expect(toReply({ option: 1, note: 'x' })).toEqual({ option: 1, note: 'x' });
    expect(toReply({ isDone: true, note: 'x' })).toEqual({ isDone: true, note: 'x' });
    expect(toReply({ text: 'Neither.' })).toEqual({ text: 'Neither.' });

    for (const bad of [null, 'Done', 7, {}, { option: 0 }, { option: 1.5 }, { option: '1' }, { isDone: false }, { text: '  ' }, { text: 7 }, { option: 1, note: 7 }]) {
      expect(toReply(bad)).toBeNull();
    }
    // A card is a small file: no essay as a note or as the answer.
    expect(toReply({ text: 'x'.repeat(REPLY_MAX_CHARS) })).not.toBeNull();
    expect(toReply({ text: 'x'.repeat(REPLY_MAX_CHARS + 1) })).toBeNull();
    expect(toReply({ isDone: true, note: 'x'.repeat(REPLY_MAX_CHARS + 1) })).toBeNull();
  });

  it('a path stays inside the project', async () => {
    const root = await projectWith({});
    expect(insideProject(root, 'docs/asks/A001-a.md')).toBe(join(root, 'docs', 'asks', 'A001-a.md'));
    for (const path of ['', '..', '../x.md', 'docs/../../x.md', join(root, 'x.md'), 'C:/Windows/win.ini', '/etc/passwd']) {
      expect(insideProject(root, path)).toBeNull();
    }
  });
});

describe('evidence', () => {
  it('reads a screenshot the card names as a data URL, and nothing outside the project', async () => {
    const root = await projectWith({ 'docs/shots/map.png': 'PNG', 'docs/shots/run.log': 'log' });
    await writeFile(join(root, '..', 'secret.png'), 'PNG');

    expect(await readEvidenceImage(root, 'docs/shots/map.png')).toBe(`data:image/png;base64,${Buffer.from('PNG').toString('base64')}`);
    expect(await readEvidenceImage(root, './docs/shots/map.png')).not.toBeNull();
    // A log is opened by its app, not loaded; a missing file and a file outside are nothing.
    expect(await readEvidenceImage(root, 'docs/shots/run.log')).toBeNull();
    expect(await readEvidenceImage(root, 'docs/shots/none.png')).toBeNull();
    expect(await readEvidenceImage(root, '../secret.png')).toBeNull();
    expect(evidenceFile(root, '../secret.png')).toBeNull();
    expect(evidenceFile(root, 'docs/shots/run.log')).toBe(join(root, 'docs', 'shots', 'run.log'));
    expect([isImagePath('a/b.PNG'), isImagePath('a/b.jpeg'), isImagePath('a/b.svg'), isImagePath('a/b.log')]).toEqual([true, true, false, false]);
  });

  it('does not load a screenshot above the size limit', async () => {
    const root = await projectWith({});
    await mkdir(join(root, 'docs'), { recursive: true });
    await writeFile(join(root, 'docs', 'huge.png'), Buffer.alloc(EVIDENCE_MAX_BYTES + 1));
    expect(await readEvidenceImage(root, 'docs/huge.png')).toBeNull();
  });
});

describe('Later', () => {
  const NOW = new Date(2026, 11, 7, 23, 50, 0).getTime();

  it('snoozes until the next local midnight', () => {
    expect(new Date(laterUntil(NOW))).toEqual(new Date(2026, 11, 8, 0, 0, 0));
    expect(new Date(laterUntil(new Date(2026, 11, 31, 9, 0, 0).getTime()))).toEqual(new Date(2027, 0, 1, 0, 0, 0));
  });

  it('keeps the snoozes in the app data dir, across a restart, until they run out', async () => {
    const dir = await makeTempDir('sc-inbox-');
    const store = new InboxStore(dir);
    const key = inboxKey('c:/dev/x', 'A007');
    expect(store.get(NOW)).toEqual({});

    expect(store.set(key, true, NOW)).toEqual({ [key]: laterUntil(NOW) });
    expect(store.set(inboxKey('c:/dev/x', 'A008'), true, NOW)).toHaveProperty(key);
    expect(Object.keys(new InboxStore(dir).get(NOW))).toHaveLength(2);

    // Woken by hand, and run out on its own.
    expect(store.set(key, false, NOW)).toEqual({ [inboxKey('c:/dev/x', 'A008')]: laterUntil(NOW) });
    expect(new InboxStore(dir).get(laterUntil(NOW))).toEqual({});
    expect(await readdir(dir)).toEqual(['inbox.json']);
  });

  it('starts empty on a file it cannot read', async () => {
    const dir = await makeTempDir('sc-inbox-');
    await writeFile(join(dir, 'inbox.json'), '{not json');
    expect(new InboxStore(dir).get(NOW)).toEqual({});
    await writeFile(join(dir, 'inbox.json'), JSON.stringify({ later: { a: 'soon', b: NOW + 1 } }));
    expect(new InboxStore(dir).get(NOW)).toEqual({ b: NOW + 1 });
  });
});

describe('answering a card for the court', () => {
  const ask = (root: string, cardId: string, text = 'JSON, for the partner.') => answerFromCourt({ projectPath: root, asksFolder: 'docs/asks', cardId, text });

  it("a court answer becomes the card's answer and nothing else in the card changes", async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE, 'docs/asks/A008-push.md': DO });
    const before = await tree(root);
    const result = await ask(root, 'A007');
    expect(result.state).toBe('written');
    const after = await tree(root);
    expect(after['docs/asks/A007-export-format.md']).toBe(DECIDE.replace('status: open', 'status: answered').replace(/## Answer\n$/, '## Answer\n\nJSON, for the partner.\n'));
    expect({ ...after, 'docs/asks/A007-export-format.md': '' }).toEqual({ ...before, 'docs/asks/A007-export-format.md': '' });
  });

  it('a card already answered, closed or in done is not written again', async () => {
    const answered = DECIDE.replace('status: open', 'status: answered').replace(/## Answer\n$/, '## Answer\n\nCSV\n');
    const root = await projectWith({
      'docs/asks/A007-export-format.md': answered,
      'docs/asks/A008-push.md': DO.replace('status: open', 'status: closed'),
      'docs/asks/done/A009-old.md': DO.replace('id: A008', 'id: A009'),
    });
    const before = await tree(root);
    for (const id of ['A007', 'A008', 'A009']) expect((await ask(root, id)).state).toBe('already');
    expect(await tree(root)).toEqual(before);
  });

  it('a hostile card id or a link never leads a court answer out of the asks folder', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE });
    const outside = await makeTempDir('sc-outside-');
    await writeFile(join(outside, 'A001.md'), DECIDE.replace('id: A007', 'id: A001'));
    await writeFile(join(outside, 'A002.md'), DECIDE.replace('id: A007', 'id: A002'));
    await mkdir(join(root, 'docs/asks2'), { recursive: true });
    for (const id of ['../A007', 'A007/../A007', 'A007.md', 'a7', 'A', '../../outside/A001', 'A1\n']) expect((await ask(root, id)).state).toBe('refused');
    expect((await answerFromCourt({ projectPath: root, asksFolder: '../outside', cardId: 'A001', text: 'x' })).state).toBe('refused');
    try {
      await symlink(outside, join(root, 'docs/linked'), 'dir');
      await symlink(join(outside, 'A002.md'), join(root, 'docs/asks/A002-link.md'));
    } catch {
      return; // links need rights on some systems; the plain refusals above still hold
    }
    expect((await answerFromCourt({ projectPath: root, asksFolder: 'docs/linked', cardId: 'A001', text: 'x' })).state).toBe('refused');
    expect((await ask(root, 'A002')).state).toBe('unknown');
    expect(await readFile(join(outside, 'A001.md'), 'utf8')).toMatch(/status: open/);
    expect(await readFile(join(outside, 'A002.md'), 'utf8')).toMatch(/status: open/);
  });

  it('an answer for a card that does not exist writes nothing', async () => {
    const root = await projectWith({ 'docs/asks/A007-export-format.md': DECIDE });
    const before = await tree(root);
    expect((await ask(root, 'A99')).state).toBe('unknown');
    expect((await ask(root, 'A70')).state).toBe('unknown');
    expect(await tree(root)).toEqual(before);
  });
});
