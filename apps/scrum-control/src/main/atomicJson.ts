import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Temp file + rename, so a crash mid-write never leaves a half-written file. Throws on failure.
 * `indent` 0 writes one line: for a cache nobody reads by hand.
 */
export function writeJsonAtomic(file: string, value: unknown, indent = 2): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, indent)}\n`, 'utf8');
  renameSync(temp, file);
}
