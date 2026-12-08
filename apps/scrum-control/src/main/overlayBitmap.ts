/**
 * The count on the taskbar button, drawn pixel by pixel (no Electron, so it is testable in
 * plain Node): an amber disc with a thin rim and a digit, `9+` above nine. Everything works on
 * Electron's own bitmap format, premultiplied BGRA, which `nativeImage.createFromBitmap` takes
 * as it is. The amber is the one colour the app uses for "needs you".
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** A premultiplied BGRA image. */
export interface Bitmap {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;
}

/** `--status-waiting`: the amber of everything that needs the owner. */
export const OVERLAY_DISC: Rgb = { r: 255, g: 159, b: 10 };
/** Near-black digit: white on this amber is below 2:1, dark text is above 9:1. */
export const OVERLAY_DIGIT: Rgb = { r: 24, g: 20, b: 8 };
/** A thin dark rim keeps the disc apart from a light button. */
export const OVERLAY_RIM: Rgb = { r: 18, g: 18, b: 20 };

/** The logical size of an overlay icon; Windows scales it with the display. */
export const OVERLAY_BASE_SIZE = 16;

/** Disc radius and rim width as fractions of the edge. The disc plus its rim stays inside the tile. */
const DISC_RADIUS = 0.46;
const RIM_WIDTH = 0.06;

/** 3x5 pixel font: the digits and the plus sign. */
const GLYPHS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '010'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '+': ['000', '010', '111', '010', '000'],
};

/** The text on the disc for a count: 1 to 9 as a digit, more as `9+`, nothing for 0. */
export function overlayLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  if (whole <= 0) return null;
  return whole <= 9 ? String(whole) : '9+';
}

/** The physical edge for a display scale factor. */
export function overlayPixelSize(scaleFactor: number): number {
  return Math.max(OVERLAY_BASE_SIZE, Math.round(OVERLAY_BASE_SIZE * (scaleFactor > 0 ? scaleFactor : 1)));
}

export function createBitmap(width: number, height: number): Bitmap {
  return { width, height, data: Buffer.alloc(width * height * 4) };
}

/** Alpha-composite a colour onto one pixel: out = src*a + dst*(1-a), premultiplied. */
function blend(bitmap: Bitmap, x: number, y: number, color: Rgb, alpha: number): void {
  if (x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height) return;
  const a = Math.max(0, Math.min(1, alpha));
  if (a === 0) return;
  const i = (y * bitmap.width + x) * 4;
  const keep = 1 - a;
  const { data } = bitmap;
  data[i] = Math.round(color.b * a + data[i]! * keep);
  data[i + 1] = Math.round(color.g * a + data[i + 1]! * keep);
  data[i + 2] = Math.round(color.r * a + data[i + 2]! * keep);
  data[i + 3] = Math.round(255 * a + data[i + 3]! * keep);
}

function coverage(x: number, y: number, cx: number, cy: number, radius: number): number {
  const samples = 3;
  let hits = 0;
  for (let sy = 0; sy < samples; sy += 1) {
    for (let sx = 0; sx < samples; sx += 1) {
      const dx = x + (sx + 0.5) / samples - cx;
      const dy = y + (sy + 0.5) / samples - cy;
      if (dx * dx + dy * dy <= radius * radius) hits += 1;
    }
  }
  return hits / (samples * samples);
}

function circle(bitmap: Bitmap, cx: number, cy: number, radius: number, color: Rgb): void {
  const xMin = Math.max(0, Math.floor(cx - radius - 1));
  const xMax = Math.min(bitmap.width - 1, Math.ceil(cx + radius + 1));
  const yMin = Math.max(0, Math.floor(cy - radius - 1));
  const yMax = Math.min(bitmap.height - 1, Math.ceil(cy + radius + 1));
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) blend(bitmap, x, y, color, coverage(x, y, cx, cy, radius));
  }
}

/** Width of a label in font cells (3 per glyph, 1 between glyphs). */
function labelCells(label: string): number {
  return label.length * 3 + (label.length - 1);
}

/**
 * The overlay bitmap for a label. The glyph scale is a whole number of pixels, as large as
 * the disc takes: a 3x5 font scaled by anything else is mush at this size. `9+` is two glyphs
 * wide and so gets the smaller scale.
 */
export function drawOverlay(label: string, size: number): Bitmap {
  const bitmap = createBitmap(size, size);
  const c = size / 2;
  const radius = size * DISC_RADIUS;
  const rim = Math.max(1, size * RIM_WIDTH);
  circle(bitmap, c, c, radius, OVERLAY_RIM);
  circle(bitmap, c, c, radius - rim, OVERLAY_DISC);

  const cells = labelCells(label);
  const inner = (radius - rim) * 2 * 0.8;
  const scale = Math.max(1, Math.floor(Math.min(inner / cells, inner / 5)));
  const width = cells * scale;
  const left = Math.round(c - width / 2);
  const top = Math.round(c - (5 * scale) / 2);
  let cursor = left;
  for (const char of label) {
    const rows = GLYPHS[char];
    if (!rows) continue;
    rows.forEach((row, ry) => {
      [...row].forEach((cell, rx) => {
        if (cell !== '1') return;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) {
            blend(bitmap, cursor + rx * scale + dx, top + ry * scale + dy, OVERLAY_DIGIT, 1);
          }
        }
      });
    });
    cursor += 4 * scale;
  }
  return bitmap;
}

/** WCAG relative luminance of an sRGB colour. */
export function luminance({ r, g, b }: Rgb): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of two colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
