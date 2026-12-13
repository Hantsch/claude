/**
 * The court's address as the owner types it: the origin of the kingdom, nothing else. Only this
 * value is ever contacted (AC8), so what is kept is the parsed origin, never the raw text.
 */

import { BRIDGE_ANSWERS_CONFIRM_PATH, BRIDGE_IDEAS_CONFIRM_PATH, BRIDGE_IDEAS_PATH, BRIDGE_REPORT_PATH } from './contract.ts';

/** `https://kingdom.lan:8420/` gives `https://kingdom.lan:8420`; anything that is no plain http(s) origin gives null. */
export function parseCourtAddress(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  // No login in the address (the key is the login), no path, query or fragment to hide anything in.
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  if (url.hostname === '') return null;
  return url.origin;
}

/** The one URL a report goes to. */
export function reportUrl(origin: string): string {
  return `${origin}${BRIDGE_REPORT_PATH}`;
}

/** The route the released ideas are fetched from. */
export function ideasUrl(origin: string): string {
  return `${origin}${BRIDGE_IDEAS_PATH}`;
}

/** The route that is told an idea's file was written. */
export function confirmUrl(origin: string): string {
  return `${origin}${BRIDGE_IDEAS_CONFIRM_PATH}`;
}

/** The route that is told an answer was written into its card. */
export function answersConfirmUrl(origin: string): string {
  return `${origin}${BRIDGE_ANSWERS_CONFIRM_PATH}`;
}
