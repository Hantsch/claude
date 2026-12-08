/**
 * Typed access to the preload bridge. The renderer has no other way to reach the outside
 * world (§3).
 */

import type { RendererApi } from '../shared/ipc.ts';

declare global {
  interface Window {
    claudeControl: RendererApi;
  }
}

export const api: RendererApi = window.claudeControl;
