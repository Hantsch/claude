/**
 * The prototype viewer's file server (CONCEPT §13). The promise is a narrow one: a page of the
 * project's prototypes folder is readable by the window under an address main handed out, and
 * nothing else is - no other folder, no other type, no write, no network.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PROTOTYPE_CSP, PROTOTYPE_SCHEME, PrototypeServer } from '../../src/core/prototypes/server.ts';
import { makeTempDir } from '../fixtures/tempDir.ts';

let root = '';
let folder = '';

beforeAll(async () => {
  root = await makeTempDir('sc-proto-');
  folder = join(root, 'docs', 'prototypes');
  await mkdir(join(folder, 'settings', 'img'), { recursive: true });
  await writeFile(join(folder, 'settings', 'index.html'), '<title>Settings</title>');
  await writeFile(join(folder, 'settings', 'a b.html'), '<p>spaced</p>');
  await writeFile(join(folder, 'settings', '_x.css'), 'body{}');
  await writeFile(join(folder, 'settings', 'img', 'shot.png'), Buffer.from([1, 2, 3]));
  await writeFile(join(folder, 'settings', 'tool.exe'), 'MZ');
  await writeFile(join(folder, 'shared.js'), 'var a = 1;');
  await writeFile(join(root, 'docs', 'secret.html'), 'outside the prototypes folder');
  await writeFile(join(root, '.env'), 'TOKEN=1');
});

const server = (): PrototypeServer => {
  let n = 0;
  return new PrototypeServer(() => `tok${++n}`);
};

describe('prototype addresses', () => {
  it('hands out one token per folder and encodes the path under it', () => {
    const s = server();
    expect(s.urlOf(folder, 'settings/index.html')).toBe('scrum-proto://tok1/settings/index.html');
    // A Windows separator and a space survive the trip.
    expect(s.urlOf(folder, 'settings\\a b.html')).toBe('scrum-proto://tok1/settings/a%20b.html');
    expect(s.urlOf(join(root, 'other'), 'x.html')).toBe('scrum-proto://tok2/x.html');
    expect(s.urlOf(`${folder}/`, 'shared.js')).toBe('scrum-proto://tok1/shared.js');
    // By default a token cannot be guessed from the folder.
    const a = new PrototypeServer().urlOf(folder, 'x.html');
    const b = new PrototypeServer().urlOf(folder, 'x.html');
    expect(a).toMatch(/^scrum-proto:\/\/[0-9a-f]{24}\/x\.html$/);
    expect(a).not.toBe(b);
  });

  it('resolves an address to a file inside the folder and to nothing else', () => {
    const s = server();
    s.urlOf(folder, 'settings/index.html');
    expect(s.resolve('scrum-proto://tok1/settings/index.html')).toEqual({
      file: join(folder, 'settings', 'index.html'),
      type: 'text/html; charset=utf-8',
    });
    expect(s.resolve('scrum-proto://tok1/settings/a%20b.html')?.file).toBe(join(folder, 'settings', 'a b.html'));
    // A folder address is its index page; a link up within the folder is fine.
    expect(s.resolve('scrum-proto://tok1/settings/')?.file).toBe(join(folder, 'settings', 'index.html'));
    expect(s.resolve('scrum-proto://tok1/settings/../shared.js')?.file).toBe(join(folder, 'shared.js'));
    expect(s.resolve('scrum-proto://tok1/settings/img/shot.png')?.type).toBe('image/png');

    for (const url of [
      'scrum-proto://nope/settings/index.html', // a token nobody handed out
      'scrum-proto://tok1/..%2Fsecret.html', // out of the folder, encoded
      'scrum-proto://tok1/%2e%2e/%2e%2e/.env',
      'scrum-proto://tok1/..%5C..%5C.env',
      'scrum-proto://tok1/C:%5CWindows%5Cwin.ini',
      'scrum-proto://tok1/settings/tool.exe', // a type that is not a page's
      'scrum-proto://tok1/settings/noext',
      'scrum-proto://tok1/%E0%A4%A', // not decodable
      'https://tok1/settings/index.html',
      `file:///${folder.replace(/\\/g, '/')}/settings/index.html`,
      'not a url',
    ]) {
      expect(s.resolve(url), url).toBeNull();
    }
  });
});

describe('serving a prototype page', () => {
  it('answers a page with its bytes, its type and the offline policy', async () => {
    const s = server();
    const served = await s.serve('GET', s.urlOf(folder, 'settings/index.html'));
    expect(served.status).toBe(200);
    expect(Buffer.from(served.body!).toString('utf8')).toBe('<title>Settings</title>');
    expect(served.headers).toEqual({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': PROTOTYPE_CSP,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    expect((await s.serve('HEAD', s.urlOf(folder, 'settings/_x.css'))).body).toBeNull();
    expect((await s.serve('GET', s.urlOf(folder, 'settings/img/shot.png'))).body).toHaveLength(3);
  });

  it('refuses what is not a readable file of the folder, and every method that could change something', async () => {
    const s = server();
    const page = s.urlOf(folder, 'settings/index.html');
    expect((await s.serve('GET', s.urlOf(folder, 'settings/gone.html'))).status).toBe(404);
    expect((await s.serve('GET', 'scrum-proto://tok1/..%2Fsecret.html')).status).toBe(404);
    expect((await s.serve('GET', 'scrum-proto://tok1/settings/img.png')).status).toBe(404);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const refused = await s.serve(method, page);
      expect([refused.status, refused.body], method).toEqual([405, null]);
    }
  });

  it('keeps a page to its own scheme: nothing remote is allowed by the policy', () => {
    expect(PROTOTYPE_SCHEME).toBe('scrum-proto');
    expect(PROTOTYPE_CSP).toContain("default-src 'self'");
    expect(PROTOTYPE_CSP).toContain("connect-src 'self'");
    expect(PROTOTYPE_CSP).not.toMatch(/https?:|\*|wss?:/);
  });
});
