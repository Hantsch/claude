/**
 * Where each prototype frame is (CONCEPT §13). A link out of a prototype is refused before a
 * request is made, but the refusal leaves the frame empty. This remembers the page a frame was
 * created on and the last prototype page it showed, so the window can put that page back and say
 * which link was not followed. Pure bookkeeping: no Electron, no file, no network.
 */

import type { PrototypeRefusal } from '../repository/types.ts';
import { PROTOTYPE_SCHEME } from './server.ts';

const MAX_FRAMES = 32;

export const isPrototypeUrl = (url: string): boolean => url.startsWith(`${PROTOTYPE_SCHEME}://`);

/** A refused address as one short word: never the whole address, which is a stranger's text. */
export function linkName(url: string): string {
  try {
    const parsed = new URL(url);
    return (parsed.host || parsed.protocol.replace(/:$/, '')).slice(0, 80);
  } catch {
    return 'another place';
  }
}

export class PrototypeFrames {
  private readonly frames = new Map<number, { entry: string; back: string }>();

  /** A frame arrived on a page. Anything but a prototype page is not remembered. */
  navigated(frame: number, url: string): void {
    if (!isPrototypeUrl(url)) return;
    const known = this.frames.get(frame);
    this.frames.delete(frame);
    this.frames.set(frame, { entry: known?.entry ?? url, back: url });
    // Frames come and go with the story pages; the oldest are forgotten.
    while (this.frames.size > MAX_FRAMES) {
      const oldest = this.frames.keys().next().value;
      if (oldest === undefined) break;
      this.frames.delete(oldest);
    }
  }

  /** A frame could not go to `url`. Null when it is not a prototype frame or the page was one of its own. */
  refused(frame: number, url: string): PrototypeRefusal | null {
    const known = this.frames.get(frame);
    if (known === undefined || isPrototypeUrl(url)) return null;
    // The frame is recreated to show `back` again, so this one is done.
    this.frames.delete(frame);
    return { link: linkName(url), entry: known.entry, back: known.back };
  }
}
