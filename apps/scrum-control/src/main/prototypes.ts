/**
 * Electron's part of the prototype viewer (CONCEPT §13): the `scrum-proto` scheme. It has to be
 * declared before the app is ready and is answered by `core/prototypes/server.ts`, which reads
 * the files; nothing here touches the network or writes.
 */

import { protocol, webFrameMain, type Session, type WebContents } from 'electron';
import { PrototypeFrames } from '../core/prototypes/frames.ts';
import { PROTOTYPE_SCHEME, type PrototypeServer } from '../core/prototypes/server.ts';
import { IPC } from '../shared/ipc.ts';

/** Before `app.whenReady()`: a standard, secure scheme, so a page's relative links and storage work as on a site. */
export function declarePrototypeScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: PROTOTYPE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** After ready: the window's session answers the scheme from the server. */
export function servePrototypes(session: Session, server: PrototypeServer): void {
  session.protocol.handle(PROTOTYPE_SCHEME, async (request) => {
    const served = await server.serve(request.method, request.url);
    return new Response(served.body, { status: served.status, headers: served.headers });
  });
}

/**
 * A frame of the window stays on prototype pages: a link out of the prototype (a site, a file,
 * another scheme) is not followed. The window's own navigation has its rule in `windows.ts`.
 *
 * The window's policy (`frame-src scrum-proto:`) refuses such a link before a request is made and
 * before `will-frame-navigate` is raised, which leaves the frame empty; the window is then told
 * which page the frame was on, so it can show that page again and name the link.
 */
export function confinePrototypeFrames(webContents: WebContents): void {
  const frames = new PrototypeFrames();
  const frameOf = (processId: number, routingId: number): number | null =>
    webFrameMain.fromId(processId, routingId)?.frameTreeNodeId ?? null;

  webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && !event.url.startsWith(`${PROTOTYPE_SCHEME}://`)) event.preventDefault();
  });
  webContents.on('did-frame-navigate', (_event, url, _code, _status, isMainFrame, processId, routingId) => {
    const frame = isMainFrame ? null : frameOf(processId, routingId);
    if (frame !== null) frames.navigated(frame, url);
  });
  webContents.on('did-fail-provisional-load', (_event, _code, _description, url, isMainFrame, processId, routingId) => {
    const frame = isMainFrame ? null : frameOf(processId, routingId);
    const refusal = frame === null ? null : frames.refused(frame, url);
    if (refusal !== null && !webContents.isDestroyed()) webContents.send(IPC.prototypeRefused, refusal);
  });
}
