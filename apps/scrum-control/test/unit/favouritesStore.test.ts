/** The starred projects: kept in the app's data dir, in the order they were starred. */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FavouritesStore } from '../../src/main/favouritesStore.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

describe('FavouritesStore', () => {
  it('starts empty and keeps a star across a restart', async () => {
    const dir = await makeTempDir('sc-fav-');
    const store = new FavouritesStore(dir);
    expect(store.get()).toEqual([]);
    expect(store.set('c:/dev/alpha', true)).toEqual(['c:/dev/alpha']);
    expect(store.set('c:/dev/beta', true)).toEqual(['c:/dev/alpha', 'c:/dev/beta']);
    expect(new FavouritesStore(dir).get()).toEqual(['c:/dev/alpha', 'c:/dev/beta']);
    expect(JSON.parse(await readFile(join(dir, 'favourites.json'), 'utf8'))).toEqual({ projects: ['c:/dev/alpha', 'c:/dev/beta'] });
  });

  it('stars a project once and takes a star off again', async () => {
    const dir = await makeTempDir('sc-fav-');
    const store = new FavouritesStore(dir);
    store.set('a', true);
    store.set('b', true);
    expect(store.set('a', true)).toEqual(['b', 'a']);
    expect(store.set('b', false)).toEqual(['a']);
    expect(store.set('never-starred', false)).toEqual(['a']);
    expect(new FavouritesStore(dir).get()).toEqual(['a']);
  });

  it('hands out a copy, not its own list', async () => {
    const store = new FavouritesStore(await makeTempDir('sc-fav-'));
    store.set('a', true);
    store.get().push('b');
    expect(store.get()).toEqual(['a']);
  });

  it('reads a damaged file as no stars and drops what is not a key', async () => {
    const dir = await makeTempDir('sc-fav-');
    await writeFile(join(dir, 'favourites.json'), '{ not json', 'utf8');
    expect(new FavouritesStore(dir).get()).toEqual([]);
    await writeFile(join(dir, 'favourites.json'), JSON.stringify({ projects: ['a', 7, '', 'a', null, 'b'] }), 'utf8');
    expect(new FavouritesStore(dir).get()).toEqual(['a', 'b']);
    await writeFile(join(dir, 'favourites.json'), JSON.stringify(['a']), 'utf8');
    expect(new FavouritesStore(dir).get()).toEqual([]);
  });
});
