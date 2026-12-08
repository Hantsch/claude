/**
 * The card handlers as the window reaches them (CONCEPT §11): a project key and a card id go
 * in, and what happens on disk is decided by main from its own project list. Electron is
 * replaced by a recorder; the project is a real folder, because the claim is about its files.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectView } from '../../src/core/projects/types.ts';
import { createFsReader } from '../../src/core/scrum/reader.ts';
import { scan } from '../../src/core/scrum/parser.ts';
import { summarize } from '../../src/core/scrum/summarize.ts';
import { InboxStore } from '../../src/main/inboxStore.ts';
import { IPC, type CardActionResult, type FocusResult, type InboxLater } from '../../src/shared/ipc.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

const h = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  clipboard: [] as string[],
  opened: [] as string[],
  launched: [] as string[],
  sent: [] as { channel: string; payload: unknown }[],
}));

vi.mock('../../src/main/vscode.ts', () => ({
  launchVsCode: async (path: string) => {
    h.launched.push(path);
    return { ok: true, message: `Started VS Code on ${path}.` };
  },
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown) => h.handlers.set(channel, handler),
  },
  BrowserWindow: {
    getAllWindows: () => [
      { isDestroyed: () => false, webContents: { send: (channel: string, payload: unknown) => h.sent.push({ channel, payload }) } },
    ],
  },
  clipboard: { writeText: (text: string) => h.clipboard.push(text) },
  dialog: {},
  shell: {
    openPath: async (path: string) => {
      h.opened.push(path);
      return '';
    },
  },
  app: {},
}));

const CARD = [
  '---',
  'id: A007',
  'kind: look',
  'status: open',
  'story: none',
  'sprint: none',
  'holds: nothing',
  'assumed: none',
  'created: 2026-12-07',
  '---',
  '',
  '# Does the map read well?',
  '',
  '## Context',
  '',
  'No test judges it.',
  '',
  '## Task',
  '',
  '1. Open the map',
  '',
  'Expect: three markers.',
  '',
  '## Evidence',
  '',
  '- `docs/shots/map.png`',
  '- docs/shots/run.log',
  '- ../outside.png',
  '',
  '## Answer',
  '',
].join('\n');

interface Harness {
  root: string;
  key: string;
  refreshed: string[];
  focused: string[];
  repoRefreshed: string[];
  setWindow: (hasWindow: boolean) => void;
  asRepoOnly: () => void;
  call: <T>(channel: string, ...args: unknown[]) => Promise<T>;
  file: (path: string) => Promise<string>;
}

async function harness(): Promise<Harness> {
  const base = await makeTempDir('sc-cards-ipc-');
  const root = join(base, 'proj');
  const files: Record<string, string> = {
    '.claude/ai-scrum.md': 'asks-path: docs/asks\n',
    'docs/asks/A007-map.md': CARD,
    'docs/shots/map.png': 'PNG',
    'docs/shots/run.log': 'log',
    'docs/requirements/001-story.md': '---\nid: 001\ntitle: Map\nstatus: ready\n---\n',
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), content);
  }
  await writeFile(join(base, 'outside.png'), 'PNG');

  const key = 'c:/proj';
  const refreshed: string[] = [];
  const focused: string[] = [];
  const repoRefreshed: string[] = [];
  let repoOnly = false;
  let hasWindow = true;
  // The project as the service would hold it: read from the files, re-read on refresh.
  let project: ProjectView | undefined;
  const read = async (): Promise<void> => {
    const scrum = summarize(await scan(createFsReader(null), root, 0), { now: 0, hasWorkingSession: false });
    project = {
      key,
      path: root,
      name: 'proj',
      section: 'scrum',
      hasWindow,
      windowPid: 1,
      hosts: [],
      sessions: [],
      statusCounts: [],
      worstStatus: null,
      scrum,
      needsAttention: false,
      attentionReasons: [],
    };
  };
  await read();

  h.handlers.clear();
  const { registerIpc } = await import('../../src/main/ipc.ts');
  registerIpc({
    projects: {
      getProject: (wanted: string) => (wanted === key && !repoOnly ? project : undefined),
      refreshProject: async (path: string) => {
        refreshed.push(path);
        await read();
      },
    },
    repository: {
      getProject: (wanted: string) =>
        wanted === key && repoOnly && project
          ? { key, path: root, name: 'proj', scrum: project.scrum }
          : undefined,
      refreshProject: async (path: string) => {
        repoRefreshed.push(path);
      },
    },
    inbox: new InboxStore(join(base, 'data')),
    focusProject: async (wanted: string): Promise<FocusResult> => {
      focused.push(wanted);
      return { ok: true, method: 'vscode', flashed: false, target: 'proj', message: 'ok', cwd: root };
    },
  } as never);

  return {
    root,
    key,
    refreshed,
    focused,
    repoRefreshed,
    setWindow: (value) => {
      hasWindow = value;
      project = project && { ...project, hasWindow: value };
    },
    asRepoOnly: () => {
      repoOnly = true;
    },
    call: async <T>(channel: string, ...args: unknown[]) => (await h.handlers.get(channel)?.({}, ...args)) as T,
    file: (path) => readFile(join(root, path), 'utf8'),
  };
}

describe('the card handlers', () => {
  beforeEach(() => {
    h.clipboard.length = 0;
    h.opened.length = 0;
    h.launched.length = 0;
    h.sent.length = 0;
  });

  it('answer and undo: the card file changes, the project is re-read, and a second answer is refused', async () => {
    const x = await harness();

    const answered = await x.call<CardActionResult>(IPC.answerCard, x.key, 'A007', { isDone: true, note: 'one marker is off' });
    expect(answered).toEqual({ ok: true, message: 'A007 answered, written to docs/asks/A007-map.md.' });
    expect(await x.file('docs/asks/A007-map.md')).toBe(
      CARD.replace('status: open', 'status: answered').replace(/## Answer\n$/, '## Answer\n\nDone\none marker is off\n'),
    );
    expect(x.refreshed).toEqual([x.root]);
    expect(x.repoRefreshed).toEqual([x.root]);

    // The window's card is answered now; answering it again is refused, and still re-read.
    expect(await x.call<CardActionResult>(IPC.answerCard, x.key, 'A007', { isDone: true })).toEqual({
      ok: false,
      message: 'A007 is already answered.',
    });
    expect(x.refreshed).toHaveLength(2);

    expect((await x.call<CardActionResult>(IPC.reopenCard, x.key, 'A007')).ok).toBe(true);
    expect(await x.file('docs/asks/A007-map.md')).toBe(CARD);
  });

  it('a card is found by project and id only: anything else changes nothing', async () => {
    const x = await harness();
    const gone = { ok: false, message: 'That card is no longer shown.' };

    expect(await x.call(IPC.answerCard, 'c:/other', 'A007', { isDone: true })).toEqual(gone);
    expect(await x.call(IPC.answerCard, x.key, 'A999', { isDone: true })).toEqual(gone);
    // A path in the place of an id is just an id that does not exist.
    expect(await x.call(IPC.answerCard, x.key, 'docs/requirements/001-story.md', { text: 'x' })).toEqual(gone);
    expect(await x.call(IPC.reopenCard, x.key, '../outside.png')).toEqual(gone);
    expect(await x.call(IPC.answerCard, { key: x.key }, ['A007'], { isDone: true })).toEqual(gone);
    // A reply that is none.
    expect(await x.call(IPC.answerCard, x.key, 'A007', { path: 'docs/asks/A007-map.md', status: 'closed' })).toEqual({
      ok: false,
      message: 'Nothing to write: the answer is empty or too long.',
    });

    expect(await x.file('docs/asks/A007-map.md')).toBe(CARD);
    expect(await x.file('docs/requirements/001-story.md')).toContain('status: ready');
    expect(x.refreshed).toEqual([]);
  });

  it('evidence: a screenshot of the card is loaded, another file is opened, nothing outside the project', async () => {
    const x = await harness();

    expect(await x.call(IPC.getCardEvidence, x.key, 'A007', 0)).toBe(`data:image/png;base64,${Buffer.from('PNG').toString('base64')}`);
    // Not an image, not in the card's list, outside the project: nothing.
    expect(await x.call(IPC.getCardEvidence, x.key, 'A007', 1)).toBeNull();
    expect(await x.call(IPC.getCardEvidence, x.key, 'A007', 9)).toBeNull();
    expect(await x.call(IPC.getCardEvidence, x.key, 'A007', 2)).toBeNull();
    expect(await x.call(IPC.getCardEvidence, x.key, 'A007', '../outside.png')).toBeNull();

    expect(await x.call(IPC.openCardEvidence, x.key, 'A007', 1)).toEqual({ ok: true, message: 'Opened docs/shots/run.log' });
    expect(h.opened).toEqual([join(x.root, 'docs', 'shots', 'run.log')]);
    expect(await x.call(IPC.openCardEvidence, x.key, 'A007', 2)).toEqual({ ok: false, message: 'That file is not inside the project.' });
    expect(h.opened).toHaveLength(1);
  });

  it('Later stays in the app, and Discuss brings the window forward with the card in the clipboard', async () => {
    const x = await harness();

    const later = await x.call<InboxLater>(IPC.setCardLater, x.key, 'A007', true);
    expect(Object.keys(later)).toEqual(['c:/proj#A007']);
    expect(h.sent).toEqual([{ channel: IPC.inboxLaterChanged, payload: later }]);
    expect(await x.call(IPC.getInboxLater)).toEqual(later);
    expect(await x.call(IPC.setCardLater, x.key, 'A007', false)).toEqual({});
    // An unknown card snoozes nothing.
    expect(await x.call(IPC.setCardLater, x.key, 'A999', true)).toEqual({});
    expect(await x.file('docs/asks/A007-map.md')).toBe(CARD);

    const discuss = await x.call<CardActionResult>(IPC.discussCard, x.key, 'A007');
    expect(x.focused).toEqual([x.key]);
    expect(h.clipboard).toEqual(['Let us discuss card A007 (docs/asks/A007-map.md): Does the map read well?']);
    expect(discuss.ok).toBe(true);
    expect(discuss.message).toContain('Paste into its session');
    expect(await x.file('docs/asks/A007-map.md')).toBe(CARD);
  });

  it('a project of a repository folder has cards too, and the write refreshes both lists', async () => {
    const x = await harness();
    x.asRepoOnly();
    expect((await x.call<CardActionResult>(IPC.answerCard, x.key, 'A007', { isDone: true })).ok).toBe(true);
    expect(x.refreshed).toEqual([x.root]);
    expect(x.repoRefreshed).toEqual([x.root]);
    expect(await x.call(IPC.answerCard, 'c:/unknown', 'A007', { isDone: true })).toEqual({
      ok: false,
      message: 'That card is no longer shown.',
    });
  });

  it('Discuss on a project without an open window starts VS Code on it instead', async () => {
    const x = await harness();
    x.asRepoOnly();
    const discuss = await x.call<CardActionResult>(IPC.discussCard, x.key, 'A007');
    expect(x.focused).toEqual([]);
    expect(h.launched).toEqual([x.root]);
    expect(h.clipboard).toEqual(['Let us discuss card A007 (docs/asks/A007-map.md): Does the map read well?']);
    expect(discuss.ok).toBe(true);
    expect(discuss.message).toContain('VS Code was started');
  });
});
