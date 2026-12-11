/**
 * The network promise has three requests and says so in three user-facing places: the daily update
 * check (on by default, can be turned off), the opt-in exact-context-window lookup and the opt-in
 * bridge to the owner's kingdom. This pins
 * the wording so a later edit cannot drift back to "off by default" or to "two exceptions".
 * Whitespace is normalised and the TSX is read as text, so wrapping and JSX line breaks do not
 * matter; the Settings sections may live in components/settings/.
 */

import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const norm = (text: string): string => text.replace(/\s+/g, ' ');

async function read(path: string): Promise<string> {
  return norm(await readFile(join(ROOT, path), 'utf8'));
}

async function settingsSource(): Promise<string> {
  const dir = 'src/renderer/components/settings';
  let extra: string[] = [];
  try {
    extra = (await readdir(join(ROOT, dir))).filter((f) => f.endsWith('.tsx')).map((f) => `${dir}/${f}`);
  } catch {
    // the sections may still live in SettingsView.tsx alone
  }
  const parts = await Promise.all(['src/renderer/components/SettingsView.tsx', ...extra].map(read));
  return parts.join(' ');
}

function expectNoOldPromise(text: string): void {
  expect(text).not.toMatch(/off by default/i);
  expect(text).not.toContain('two exceptions');
}

describe('network promise wording', () => {
  it('README.md names the daily update check, the opt-in lookup and nothing else', async () => {
    const text = await read('README.md');
    expectNoOldPromise(text);
    expect(text).toContain(
      'One request goes out by default: the daily update check against GitHub, which you can turn off under Settings → Updates.',
    );
    expect(text).toContain('The exact-context-window lookup is off until you turn it on, and so is the bridge to your kingdom');
    expect(text).toContain('Nothing else leaves this machine.');
  });

  it('docs/CONCEPT.md §10 limits the network to the update check and the opt-in lookup', async () => {
    const text = await read('docs/CONCEPT.md');
    expectNoOldPromise(text);
    expect(text).toContain(
      'Network beyond the update check (on by default, can be turned off), the opt-in exact-context-window lookup and the opt-in bridge to the owner\'s kingdom (§15).',
    );
  });

  it('the Settings privacy note names the daily update check, the lookup and nothing else', async () => {
    const text = await settingsSource();
    expectNoOldPromise(text);
    expect(text).toContain('the daily update check');
    expect(text).toContain('exact-context-window lookup');
    expect(text).toContain('the bridge to your kingdom');
    expect(text).toContain('Nothing else leaves this machine');
  });
});
