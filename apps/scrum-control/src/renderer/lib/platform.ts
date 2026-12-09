/**
 * Which system the window runs on, read from the browser itself: the renderer asks main for
 * nothing here. macOS differs in three places - the window buttons are the system's, the
 * command key takes the place of Ctrl, and a few words (Dock, Trash, login).
 */

export function isMacAgent(userAgent: string): boolean {
  return /Macintosh|Mac OS X/.test(userAgent);
}

export const isMac: boolean = typeof navigator !== 'undefined' && isMacAgent(navigator.userAgent);

/** The app's own shortcuts use Ctrl on Windows and the command key on macOS, never both. */
export function hasAppModifier(event: { ctrlKey: boolean; metaKey: boolean }, mac: boolean = isMac): boolean {
  return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/** How that modifier is written in a hint: `Ctrl+4`, `Cmd+4`. */
export const APP_MODIFIER: string = isMac ? 'Cmd' : 'Ctrl';
