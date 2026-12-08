/**
 * The taskbar overlay icon for a count of things that need the owner. The drawing is
 * `overlayBitmap.ts`; this file turns it into a `NativeImage` at the display's scale and keeps
 * the result per (label, size).
 */

import { nativeImage, screen, type NativeImage } from 'electron';
import { drawOverlay, overlayLabel, overlayPixelSize } from './overlayBitmap.ts';

const cache = new Map<string, NativeImage>();

/** The overlay for a count, or null for none (0 and below). Drawn at the primary display's scale. */
export function overlayImage(count: number): { image: NativeImage; label: string } | null {
  const label = overlayLabel(count);
  if (label === null) return null;
  const size = overlayPixelSize(screen.getPrimaryDisplay().scaleFactor);
  const key = `${label}:${size}`;
  let image = cache.get(key);
  if (!image) {
    const bitmap = drawOverlay(label, size);
    image = nativeImage.createFromBitmap(bitmap.data, { width: size, height: size });
    cache.set(key, image);
  }
  return { image, label };
}
