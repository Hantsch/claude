/** The rules of the Settings "Project folders" section: path spellings, counts and the add rule. */

import { describe, expect, it } from 'vitest';
import type { RepoProject, RepoState } from '../../src/core/repository/types.ts';
import { folderKey, projectsUnder, rootStatus, suggestionLabel, withRoot } from '../../src/renderer/lib/settingsFolders.ts';

const project = (root: string, name: string): RepoProject => ({
  key: `${root}/${name}`.toLowerCase(),
  path: `${root}\\${name}`,
  name,
  root,
  group: '',
  hasGit: true,
  branch: null,
  hasScrum: false,
  scrum: null,
  storage: null,
  error: null,
});

const repo = (patch: Partial<RepoState>): RepoState => ({
  roots: [],
  suggestions: [],
  projects: [],
  scanning: false,
  scannedAt: null,
  errors: [],
  ...patch,
});

describe('folderKey', () => {
  it('ignores case, slash style and trailing separators', () => {
    expect(folderKey('C:\\Development\\Hantsch\\')).toBe(folderKey('c:/development/hantsch'));
  });
});

describe('projectsUnder', () => {
  it('counts the projects of a root across spellings', () => {
    const projects = [project('C:\\dev', 'a'), project('c:/DEV/', 'b'), project('D:\\other', 'c')];
    expect(projectsUnder('C:\\dev', projects)).toBe(2);
  });
});

describe('withRoot', () => {
  it('appends a new folder', () => {
    expect(withRoot(['C:\\dev'], 'D:\\code ')).toEqual(['C:\\dev', 'D:\\code']);
  });

  it('ignores a folder that is listed already, in any spelling, and an empty one', () => {
    expect(withRoot(['C:\\dev'], 'c:/DEV/')).toBeNull();
    expect(withRoot([], '  ')).toBeNull();
  });
});

describe('rootStatus', () => {
  it('counts projects', () => {
    const state = repo({ roots: ['C:\\dev'], projects: [project('C:\\dev', 'a'), project('C:\\dev', 'b')] });
    expect(rootStatus('C:\\dev', state)).toEqual({ tone: 'dim', text: '2 projects found' });
    expect(rootStatus('C:\\dev', repo({ roots: ['C:\\dev'], projects: [project('C:\\dev', 'a')] })).text).toBe('1 project found');
  });

  it('says scanning while the scan runs or has not seen the root yet', () => {
    expect(rootStatus('C:\\dev', repo({ roots: ['C:\\dev'], scanning: true })).text).toBe('scanning...');
    expect(rootStatus('C:\\dev', repo({})).text).toBe('scanning...');
  });

  it('says nothing was found once the scan is done', () => {
    expect(rootStatus('C:\\dev', repo({ roots: ['C:\\dev'] })).text).toBe('No projects found');
  });

  it('shows the error of the root in the warning tone', () => {
    const state = repo({ roots: ['C:\\dev'], errors: [{ root: 'c:/dev', message: 'not a folder' }] });
    expect(rootStatus('C:\\dev', state)).toEqual({ tone: 'warn', text: 'not a folder' });
  });
});

describe('suggestionLabel', () => {
  it('names the path and the number of open projects', () => {
    expect(suggestionLabel({ path: 'C:\\development\\Hantsch', projectCount: 6 })).toBe(
      'C:\\development\\Hantsch - 6 open projects',
    );
    expect(suggestionLabel({ path: 'D:\\x', projectCount: 1 })).toBe('D:\\x - 1 open project');
  });
});
