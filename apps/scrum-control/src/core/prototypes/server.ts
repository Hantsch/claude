/**
 * The pages of a project's design prototypes, served to the window (CONCEPT §13). A prototype
 * is static files in the project's prototypes folder; the window shows them in a sandboxed
 * frame under an address of its own scheme, `scrum-proto://<token>/<file>`:
 *
 *  - the token stands for one prototypes folder and is handed out here, so the renderer never
 *    names a path and a page cannot name another project's folder;
 *  - a file is read only when it lies inside that folder and has one of the static types below;
 *  - every answer carries a content policy that keeps the page to this scheme: a prototype is
 *    shown offline, what it would load from the network is refused.
 *
 * Reading only. Electron's part (registering the scheme) is `main/prototypes.ts`.
 */

import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';

export const PROTOTYPE_SCHEME = 'scrum-proto';

/** A page and what it loads; nothing executable outside a browser, nothing unknown. */
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

/** Nothing larger is served: a prototype's page is not a download. */
const MAX_BYTES = 32 * 1024 * 1024;

/**
 * What a served page may load: itself and its own folder, inline code and data. Nothing remote:
 * no script, style, image, font, frame or request reaches the network (CONCEPT §10).
 */
export const PROTOTYPE_CSP =
  "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self' data: blob:; form-action 'self'; base-uri 'self'; object-src 'none'";

export interface ServedFile {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array | null;
}

const refused = (status: number): ServedFile => ({ status, headers: { 'Cache-Control': 'no-store' }, body: null });

/** `relativePath` under `root` as an absolute path, or null when it would leave the folder. */
function inside(root: string, relativePath: string): string | null {
  if (relativePath === '' || isAbsolute(relativePath) || relativePath.includes('\0')) return null;
  const base = resolve(root);
  const full = resolve(base, relativePath);
  const back = relative(base, full);
  return back === '' || back.startsWith('..') || isAbsolute(back) ? null : full;
}

export class PrototypeServer {
  /** token -> the prototypes folder it stands for. */
  private readonly folders = new Map<string, string>();
  private readonly tokens = new Map<string, string>();

  constructor(private readonly mint: () => string = () => randomBytes(12).toString('hex')) {}

  /** The address of a file of `folder` (absolute); `file` is its path under that folder. */
  urlOf(folder: string, file: string): string {
    const key = resolve(folder);
    let token = this.tokens.get(key);
    if (token === undefined) {
      token = this.mint();
      this.tokens.set(key, token);
      this.folders.set(token, key);
    }
    const path = file.split(/[\\/]+/).filter((part) => part !== '').map(encodeURIComponent).join('/');
    return `${PROTOTYPE_SCHEME}://${token}/${path}`;
  }

  /** The file an address names, or null: an unknown token, a path that leaves the folder, a type that is not served. */
  resolve(url: string): { file: string; type: string } | null {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== `${PROTOTYPE_SCHEME}:`) return null;
    const folder = this.folders.get(parsed.hostname);
    if (folder === undefined) return null;
    let path: string;
    try {
      path = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    } catch {
      return null;
    }
    if (path === '' || path.endsWith('/')) path += 'index.html';
    const type = CONTENT_TYPES[extname(path).toLowerCase()];
    const file = inside(folder, path);
    return type === undefined || file === null ? null : { file, type };
  }

  /** Answers a request of the window: GET only, the file's bytes with its type and the offline policy. */
  async serve(method: string, url: string): Promise<ServedFile> {
    if (method !== 'GET' && method !== 'HEAD') return refused(405);
    const target = this.resolve(url);
    if (target === null) return refused(404);
    try {
      const info = await stat(target.file);
      if (!info.isFile() || info.size > MAX_BYTES) return refused(404);
      return {
        status: 200,
        headers: {
          'Content-Type': target.type,
          'Content-Security-Policy': PROTOTYPE_CSP,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
        body: method === 'HEAD' ? null : await readFile(target.file),
      };
    } catch {
      return refused(404);
    }
  }
}
