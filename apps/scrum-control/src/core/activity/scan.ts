/**
 * The disk side of the statistics: which session logs a Claude home holds, and reading one from
 * where the last read stopped. Reading only - nothing here opens a file for writing.
 *
 * Only the sessions' own logs are read (`projects/<folder>/<session>.jsonl`); the subagent logs
 * below them are several times their size and add nothing the statistics show.
 */

import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { HostRoot } from '../hosts/roots.ts';
import type { HostId } from '../model/types.ts';
import { applyLine, isRelevantLine, type SessionActivity } from './reduce.ts';

export interface TranscriptFile {
  path: string;
  host: HostId;
  size: number;
  mtimeMs: number;
}

/** The directory of a Claude home that holds the session logs. */
export function transcriptsDir(root: Pick<HostRoot, 'claudeDir'>): string {
  return join(root.claudeDir, 'projects');
}

/**
 * The session logs of one Claude home. Null when the home cannot be listed (a WSL distro that
 * stopped): its logs are then unknown, not gone.
 */
export async function listTranscripts(root: Pick<HostRoot, 'id' | 'claudeDir'>): Promise<TranscriptFile[] | null> {
  const dir = transcriptsDir(root);
  let folders: string[];
  try {
    folders = (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return null;
  }
  const files: TranscriptFile[] = [];
  for (const folder of folders) {
    let names: string[];
    try {
      names = (await readdir(join(dir, folder))).filter((name) => name.toLowerCase().endsWith('.jsonl'));
    } catch {
      continue;
    }
    for (const name of names) {
      const path = join(dir, folder, name);
      try {
        const info = await stat(path);
        if (info.isFile() && info.size > 0) files.push({ path, host: root.id, size: info.size, mtimeMs: info.mtimeMs });
      } catch {
        // Gone between the listing and the stat.
      }
    }
  }
  return files;
}

const NEWLINE = 0x0a;
/** Read in pieces of this size: a turn of the event loop between two of them. */
const CHUNK_BYTES = 1024 * 1024;

/**
 * Reads a transcript from `state.offset` to its end and applies every complete line. A last line
 * without its line break is a write in flight: it is left for the next read.
 */
export async function readInto(state: SessionActivity, file: TranscriptFile): Promise<void> {
  const stream = createReadStream(file.path, { start: state.offset, highWaterMark: CHUNK_BYTES });
  let held: Buffer[] = [];
  let consumed = 0;
  for await (const piece of stream as AsyncIterable<Buffer>) {
    let from = 0;
    for (;;) {
      const end = piece.indexOf(NEWLINE, from);
      if (end === -1) break;
      const tail = piece.subarray(from, end);
      const line = held.length === 0 ? tail : Buffer.concat([...held, tail]);
      held = [];
      consumed += line.length + 1;
      if (isRelevantLine(line)) applyLine(state, line.toString('utf8'));
      from = end + 1;
    }
    if (from < piece.length) held.push(piece.subarray(from));
  }
  state.offset += consumed;
  state.size = file.size;
  state.mtimeMs = file.mtimeMs;
}
