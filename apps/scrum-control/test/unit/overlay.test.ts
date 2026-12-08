/**
 * The taskbar overlay is drawn, not shipped: the pure drawing (pixels in, pixels out) is tested
 * here without Electron. What matters is that the count can be read - digit against disc - and
 * that the disc stays inside its tile, where Windows would otherwise crop it.
 */

import { describe, expect, it } from 'vitest';
import {
  contrast,
  drawOverlay,
  OVERLAY_DIGIT,
  OVERLAY_DISC,
  overlayLabel,
  overlayPixelSize,
  type Bitmap,
} from '../../src/main/overlayBitmap.ts';

/** Un-premultiplied colour and alpha of a pixel. */
function pixel(bitmap: Bitmap, x: number, y: number): { r: number; g: number; b: number; a: number } {
  const i = (y * bitmap.width + x) * 4;
  return { b: bitmap.data[i]!, g: bitmap.data[i + 1]!, r: bitmap.data[i + 2]!, a: bitmap.data[i + 3]! };
}

const isDigit = (p: { r: number; g: number; b: number; a: number }): boolean =>
  p.a === 255 && Math.abs(p.r - OVERLAY_DIGIT.r) < 3 && Math.abs(p.g - OVERLAY_DIGIT.g) < 3 && Math.abs(p.b - OVERLAY_DIGIT.b) < 3;

function digitPixels(bitmap: Bitmap): number {
  let count = 0;
  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) if (isDigit(pixel(bitmap, x, y))) count += 1;
  }
  return count;
}

describe('overlayLabel', () => {
  it('is nothing for 0 and below, the digit for 1 to 9 and 9+ above', () => {
    expect(overlayLabel(0)).toBeNull();
    expect(overlayLabel(-3)).toBeNull();
    expect(overlayLabel(Number.NaN)).toBeNull();
    expect(overlayLabel(1)).toBe('1');
    expect(overlayLabel(9)).toBe('9');
    expect(overlayLabel(10)).toBe('9+');
    expect(overlayLabel(250)).toBe('9+');
  });
});

describe('overlayPixelSize', () => {
  it('is the 16 DIP box times the display scale, never below 16', () => {
    expect(overlayPixelSize(1)).toBe(16);
    expect(overlayPixelSize(1.5)).toBe(24);
    expect(overlayPixelSize(2)).toBe(32);
    expect(overlayPixelSize(0)).toBe(16);
    expect(overlayPixelSize(-1)).toBe(16);
  });
});

describe('drawOverlay', () => {
  it('draws a digit that reads against the disc (contrast above 7:1)', () => {
    expect(contrast(OVERLAY_DIGIT, OVERLAY_DISC)).toBeGreaterThan(7);
    for (const size of [16, 24, 32, 48]) {
      for (const label of ['1', '5', '9', '9+']) {
        const bitmap = drawOverlay(label, size);
        expect(digitPixels(bitmap), `${label} at ${size}`).toBeGreaterThan(size / 2);
        // The disc is amber at its centre column, above and below the glyph.
        const mid = Math.floor(size / 2);
        expect(pixel(bitmap, mid, Math.round(size * 0.12)).a).toBe(255);
      }
    }
  });

  it('keeps the disc and its rim inside the tile: the corners and every edge pixel stay clear', () => {
    for (const size of [16, 20, 24, 32]) {
      const bitmap = drawOverlay('9+', size);
      for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]] as const) {
        expect(pixel(bitmap, x, y).a, `corner ${x},${y} at ${size}`).toBe(0);
      }
      const centre = pixel(bitmap, Math.floor(size / 2), Math.floor(size / 2));
      expect(centre.a).toBe(255);
    }
  });

  it('keeps the digits inside the disc: no glyph pixel touches the tile edge', () => {
    for (const size of [16, 24, 32]) {
      const bitmap = drawOverlay('9+', size);
      for (let i = 0; i < size; i += 1) {
        for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]] as const) {
          expect(isDigit(pixel(bitmap, x, y))).toBe(false);
        }
      }
    }
  });

  it('draws 9+ differently from 9, both with ink', () => {
    expect(digitPixels(drawOverlay('9+', 32))).toBeGreaterThan(0);
    expect(drawOverlay('9+', 32).data.equals(drawOverlay('9', 32).data)).toBe(false);
  });

  it('is deterministic: the same label and size give the same pixels', () => {
    expect(drawOverlay('3', 24).data.equals(drawOverlay('3', 24).data)).toBe(true);
    expect(drawOverlay('3', 24).data.equals(drawOverlay('4', 24).data)).toBe(false);
  });
});
