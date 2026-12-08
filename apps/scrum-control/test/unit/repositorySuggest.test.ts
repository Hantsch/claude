import { describe, expect, it } from 'vitest';
import { suggestRoots } from '../../src/core/repository/suggest.ts';

describe('suggestRoots', () => {
  it('counts parent folders, most projects first', () => {
    expect(
      suggestRoots([
        'C:\\dev\\a',
        'C:\\dev\\b',
        'C:\\dev\\c',
        'D:\\work\\x',
      ]),
    ).toEqual([
      { path: 'C:\\dev', projectCount: 3 },
      { path: 'D:\\work', projectCount: 1 },
    ]);
  });

  it('groups case-insensitively and shows the first spelling', () => {
    expect(suggestRoots(['C:\\Dev\\a', 'c:\\dev\\b', 'C:/DEV/c/'])).toEqual([{ path: 'C:\\Dev', projectCount: 3 }]);
  });

  it('offers the folder above when several suggestions share it, with the sum', () => {
    const out = suggestRoots([
      'C:\\dev\\work\\a',
      'C:\\dev\\work\\b',
      'C:\\dev\\private\\c',
      'C:\\other\\d',
    ]);
    expect(out).toEqual([
      { path: 'C:\\dev', projectCount: 3 },
      { path: 'C:\\dev\\work', projectCount: 2 },
      { path: 'C:\\dev\\private', projectCount: 1 },
      { path: 'C:\\other', projectCount: 1 },
    ]);
  });

  it('does not offer a folder above a single suggestion', () => {
    expect(suggestRoots(['C:\\dev\\work\\a'])).toEqual([{ path: 'C:\\dev\\work', projectCount: 1 }]);
  });

  it('never suggests a drive root or an empty path', () => {
    expect(suggestRoots(['C:\\a', 'D:\\b', 'C:\\', '', '   ', 'plain'])).toEqual([]);
    expect(suggestRoots(['C:\\x\\a', 'C:\\y\\b'])).toEqual([
      { path: 'C:\\x', projectCount: 1 },
      { path: 'C:\\y', projectCount: 1 },
    ]);
  });

  it('works for WSL and forward-slash paths', () => {
    expect(suggestRoots(['\\\\wsl.localhost\\Ubuntu\\home\\u\\a', '\\\\wsl.localhost\\Ubuntu\\home\\u\\b'])).toEqual([
      { path: '\\\\wsl.localhost\\Ubuntu\\home\\u', projectCount: 2 },
    ]);
    expect(suggestRoots(['/home/u/a', '/home/u/b'])).toEqual([{ path: '/home/u', projectCount: 2 }]);
    expect(suggestRoots(['/a'])).toEqual([]);
  });

  it('offers at most five', () => {
    const paths = Array.from({ length: 9 }, (_, i) => `C:\\root${i}\\p`);
    expect(suggestRoots(paths)).toHaveLength(5);
    expect(suggestRoots([])).toEqual([]);
  });
});
