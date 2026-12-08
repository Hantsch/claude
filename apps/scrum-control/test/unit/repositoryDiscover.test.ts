import { describe, expect, it } from 'vitest';
import { discoverProjects, MAX_PROJECTS } from '../../src/core/repository/discover.ts';
import type { Reader } from '../../src/core/scrum/parser.ts';

/**
 * A fake directory tree: a folder maps to its entries, a name ending in `/` is a directory.
 * Paths use `sep`; a folder that is not a key lists as empty, like the real reader's missing dir.
 */
function fakeFs(tree: Record<string, string[]>, options: { throwOn?: string[]; sep?: string } = {}) {
  const sep = options.sep ?? '\\';
  const calls: string[] = [];
  const list: Reader['list'] = async (path) => {
    calls.push(path);
    if (options.throwOn?.includes(path)) throw new Error('EACCES');
    return (tree[path] ?? []).map((name) =>
      name.endsWith('/') ? { name: name.slice(0, -1), isDir: true } : { name, isDir: false, mtimeMs: 1 },
    );
  };
  const dirs = new Set(Object.keys(tree));
  return { list, calls, sep, exists: async (path: string) => dirs.has(path) };
}

const ROOT = 'C:\\dev';

async function run(tree: Record<string, string[]>, roots: string[] = [ROOT], options: { throwOn?: string[]; sep?: string } = {}) {
  const fs = fakeFs(tree, options);
  const result = await discoverProjects(fs.list, roots, fs.exists);
  return { ...result, calls: fs.calls, names: result.projects.map((p) => (p.group ? `${p.group}/${p.name}` : p.name)) };
}

describe('discoverProjects', () => {
  it('finds projects by .git (directory or file), ai-scrum profile and lock, and nothing else', async () => {
    const { names } = await run({
      [ROOT]: ['gitdir/', 'gitfile/', 'profile/', 'lock/', 'plain/', 'claudeonly/'],
      [`${ROOT}\\gitdir`]: ['.git/'],
      [`${ROOT}\\gitfile`]: ['.git'],
      [`${ROOT}\\profile`]: ['.claude/'],
      [`${ROOT}\\profile\\.claude`]: ['ai-scrum.md'],
      [`${ROOT}\\lock`]: ['.claude/'],
      [`${ROOT}\\lock\\.claude`]: ['ai-scrum.lock'],
      [`${ROOT}\\plain`]: ['src/', 'README.md'],
      [`${ROOT}\\claudeonly`]: ['.claude/'],
      [`${ROOT}\\claudeonly\\.claude`]: ['settings.json'],
    });
    expect(names).toEqual(['gitdir', 'gitfile', 'lock', 'profile']);
  });

  it('reports hasGit and hasScrumMarker from the folder alone', async () => {
    const { projects } = await run({
      [ROOT]: ['a/', 'b/', 'c/', 'd/', 'e/'],
      [`${ROOT}\\a`]: ['.git/'],
      [`${ROOT}\\b`]: ['.git/', 'docs/'],
      [`${ROOT}\\b\\docs`]: ['ROADMAP.md'],
      [`${ROOT}\\c`]: ['.git/', 'docs/'],
      [`${ROOT}\\c\\docs`]: ['sprints/'],
      [`${ROOT}\\d`]: ['.claude/'],
      [`${ROOT}\\d\\.claude`]: ['ai-scrum.lock'],
      [`${ROOT}\\e`]: ['.git/', 'docs/'],
      [`${ROOT}\\e\\docs`]: ['sprints'],
    });
    expect(projects.map((p) => [p.name, p.hasGit, p.hasScrumMarker])).toEqual([
      ['a', true, false],
      ['b', true, true],
      ['c', true, true],
      ['d', false, true],
      ['e', true, false],
    ]);
  });

  it('looks into group folders one level deep and no deeper', async () => {
    const { names, projects } = await run({
      [ROOT]: ['group/', 'solo/'],
      [`${ROOT}\\solo`]: ['.git/'],
      [`${ROOT}\\group`]: ['one/', 'two/', 'notes/'],
      [`${ROOT}\\group\\one`]: ['.git/'],
      [`${ROOT}\\group\\two`]: ['.git/', 'deeper/'],
      [`${ROOT}\\group\\two\\deeper`]: ['.git/'],
      [`${ROOT}\\group\\notes`]: ['deep/'],
      [`${ROOT}\\group\\notes\\deep`]: ['.git/'],
    });
    expect(names).toEqual(['solo', 'group/one', 'group/two']);
    const one = projects.find((p) => p.name === 'one')!;
    expect(one).toMatchObject({ group: 'group', root: ROOT, path: `${ROOT}\\group\\one` });
    expect(projects.find((p) => p.name === 'solo')).toMatchObject({ group: '' });
  });

  it('skips hidden folders, node_modules and system folders, as groups and as projects', async () => {
    const { names } = await run({
      [ROOT]: ['.hidden/', 'node_modules/', '$RECYCLE.BIN/', 'System Volume Information/', 'real/', 'grp/'],
      [`${ROOT}\\.hidden`]: ['.git/'],
      [`${ROOT}\\node_modules`]: ['.git/'],
      [`${ROOT}\\$RECYCLE.BIN`]: ['.git/'],
      [`${ROOT}\\System Volume Information`]: ['.git/'],
      [`${ROOT}\\real`]: ['.git/'],
      [`${ROOT}\\grp`]: ['.cache/', 'node_modules/', 'ok/'],
      [`${ROOT}\\grp\\.cache`]: ['.git/'],
      [`${ROOT}\\grp\\node_modules`]: ['.git/'],
      [`${ROOT}\\grp\\ok`]: ['.git/'],
    });
    expect(names.sort()).toEqual(['grp/ok', 'real']);
  });

  it('lists a root that is itself a project alone', async () => {
    const { projects, calls } = await run({
      [ROOT]: ['.git/', 'child/'],
      [`${ROOT}\\child`]: ['.git/'],
    });
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ name: 'dev', path: ROOT, root: ROOT, group: '', hasGit: true });
    expect(calls).not.toContain(`${ROOT}\\child`);
  });

  it('puts a root that does not exist, or is a file, into errors and goes on with the others', async () => {
    const { projects, errors } = await run(
      { [ROOT]: ['a/'], [`${ROOT}\\a`]: ['.git/'] },
      ['C:\\nope', ROOT],
    );
    expect(errors).toEqual([{ root: 'C:\\nope', message: 'Folder not found' }]);
    expect(projects.map((p) => p.name)).toEqual(['a']);
  });

  it('puts a root whose listing throws into errors with the message', async () => {
    const { errors, projects } = await run({ [ROOT]: ['a/'] }, [ROOT], { throwOn: [ROOT] });
    expect(errors).toEqual([{ root: ROOT, message: 'EACCES' }]);
    expect(projects).toEqual([]);
  });

  it('skips a child whose listing throws without failing the root', async () => {
    const { names, errors } = await run(
      {
        [ROOT]: ['locked/', 'ok/', 'grp/'],
        [`${ROOT}\\ok`]: ['.git/'],
        [`${ROOT}\\grp`]: ['bad/', 'good/'],
        [`${ROOT}\\grp\\good`]: ['.git/'],
      },
      [ROOT],
      { throwOn: [`${ROOT}\\locked`, `${ROOT}\\grp\\bad`] },
    );
    expect(errors).toEqual([]);
    expect(names.sort()).toEqual(['grp/good', 'ok']);
  });

  it('survives a .claude folder that cannot be listed', async () => {
    const { names } = await run(
      { [ROOT]: ['a/'], [`${ROOT}\\a`]: ['.git/', '.claude/'] },
      [ROOT],
      { throwOn: [`${ROOT}\\a\\.claude`] },
    );
    expect(names).toEqual(['a']);
  });

  it('collapses duplicates by key, case and separator insensitively, and across roots', async () => {
    const { projects } = await run(
      {
        [ROOT]: ['a/'],
        [`${ROOT}\\a`]: ['.git/'],
        'c:\\DEV': ['a/'],
        [`c:\\DEV\\a`]: ['.git/'],
      },
      [ROOT, 'c:\\DEV\\', ROOT],
    );
    expect(projects).toHaveLength(1);
    expect(projects[0]!.key).toBe('c:/dev/a');
  });

  it('sorts by group, then name, case-insensitively; direct children come before groups', async () => {
    const { names } = await run({
      [ROOT]: ['beta/', 'Alpha/', 'zeta/', 'Grp/'],
      [`${ROOT}\\beta`]: ['.git/'],
      [`${ROOT}\\Alpha`]: ['.git/'],
      [`${ROOT}\\zeta`]: ['.git/'],
      [`${ROOT}\\Grp`]: ['b/', 'A/'],
      [`${ROOT}\\Grp\\b`]: ['.git/'],
      [`${ROOT}\\Grp\\A`]: ['.git/'],
    });
    expect(names).toEqual(['Alpha', 'beta', 'zeta', 'Grp/A', 'Grp/b']);
  });

  it(`stops at ${MAX_PROJECTS} projects`, async () => {
    const tree: Record<string, string[]> = { [ROOT]: [] };
    for (let i = 0; i < MAX_PROJECTS + 25; i += 1) {
      const name = `p${String(i).padStart(4, '0')}`;
      tree[ROOT]!.push(`${name}/`);
      tree[`${ROOT}\\${name}`] = ['.git/'];
    }
    const { projects } = await run(tree);
    expect(projects).toHaveLength(MAX_PROJECTS);
    expect(projects[0]!.name).toBe('p0000');
  });

  it('joins with the separator of the root', async () => {
    const win = await run({ [ROOT]: ['a/'], [`${ROOT}\\a`]: ['.git/'] });
    expect(win.projects[0]!.path).toBe('C:\\dev\\a');

    const posix = await run({ '/home/u/dev': ['a/', 'g/'], '/home/u/dev/a': ['.git/'], '/home/u/dev/g': ['b/'], '/home/u/dev/g/b': ['.git/'] }, ['/home/u/dev/']);
    expect(posix.projects.map((p) => p.path)).toEqual(['/home/u/dev/a', '/home/u/dev/g/b']);
    expect(posix.projects[0]!.root).toBe('/home/u/dev');

    const unc = await run({ '\\\\wsl.localhost\\Ubuntu\\dev': ['a/'], '\\\\wsl.localhost\\Ubuntu\\dev\\a': ['.git/'] }, ['\\\\wsl.localhost\\Ubuntu\\dev']);
    expect(unc.projects[0]!.path).toBe('\\\\wsl.localhost\\Ubuntu\\dev\\a');
  });

  it('lists each folder once: the root, every child, and .claude or docs only where the listing shows them', async () => {
    const { calls } = await run({
      [ROOT]: ['a/', 'b/', 'grp/'],
      [`${ROOT}\\a`]: ['.git/', '.claude/', 'docs/'],
      [`${ROOT}\\a\\.claude`]: ['ai-scrum.md'],
      [`${ROOT}\\b`]: ['.git/'],
      [`${ROOT}\\grp`]: ['c/'],
      [`${ROOT}\\grp\\c`]: ['.git/', 'docs/'],
      [`${ROOT}\\grp\\c\\docs`]: [],
    });
    // root + a, b, grp + a\.claude (a's docs is skipped: the profile already says scrum)
    // + grp\c and its docs.
    expect(calls.sort()).toEqual(
      [
        ROOT,
        `${ROOT}\\a`,
        `${ROOT}\\a\\.claude`,
        `${ROOT}\\b`,
        `${ROOT}\\grp`,
        `${ROOT}\\grp\\c`,
        `${ROOT}\\grp\\c\\docs`,
      ].sort(),
    );
    expect(new Set(calls).size).toBe(calls.length);
  });

  it('does not list more than three folders per candidate on a big tree', async () => {
    const tree: Record<string, string[]> = { [ROOT]: [] };
    for (let i = 0; i < 40; i += 1) {
      tree[ROOT]!.push(`p${i}/`);
      tree[`${ROOT}\\p${i}`] = ['.git/', '.claude/', 'docs/'];
    }
    const { calls } = await run(tree);
    expect(calls.length).toBeLessThanOrEqual(1 + 40 * 3);
  });
});
