/**
 * The chart colours of the Statistics view, computed from `src/renderer/styles.css` instead of
 * looked at: both schemes define the same eight series and "Other", every dark series reaches
 * 3:1 against the card it is painted on, and no two series of a scheme are the same colour.
 * The light series that stay below 3:1 on white are the reason every chart names its series
 * beside the mark; this test pins that there is a floor under them all the same.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const STYLES = new URL('../../src/renderer/styles.css', import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1');
const LIGHT_MEDIA = '@media (prefers-color-scheme: light)';

const css = readFileSync(STYLES, 'utf8');
const [darkCss = '', lightCss = ''] = css.split(LIGHT_MEDIA);

function token(block: string, name: string): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(block);
  if (match === null) throw new Error(`${name} is not a six-digit hex colour`);
  return match[1]!.toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SERIES = Array.from({ length: 8 }, (_, index) => `--series-${index + 1}`);

describe('chart series colours', () => {
  it('defines the eight series and "Other" in both schemes', () => {
    for (const block of [darkCss, lightCss]) {
      for (const name of [...SERIES, '--series-other']) expect(() => token(block, name)).not.toThrow();
      expect(block).not.toContain('--series-9');
    }
  });

  it('gives every series its own colour, in each scheme', () => {
    for (const block of [darkCss, lightCss]) {
      const colours = [...SERIES, '--series-other'].map((name) => token(block, name));
      expect(new Set(colours).size).toBe(colours.length);
    }
  });

  it('keeps every dark series at 3:1 or better against the card', () => {
    const surface = token(darkCss, '--bg-raised');
    for (const name of SERIES) expect(contrast(token(darkCss, name), surface), name).toBeGreaterThanOrEqual(3);
  });

  it('keeps every light series at 2:1 or better against the card, and half of them at 3:1', () => {
    const surface = token(lightCss, '--bg-raised');
    const ratios = SERIES.map((name) => contrast(token(lightCss, name), surface));
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(2);
    expect(ratios.filter((ratio) => ratio >= 3).length).toBeGreaterThanOrEqual(4);
  });

  it('the charts take their colours from the tokens, not from literals', () => {
    const stats = readFileSync(STYLES.replace(/styles\.css$/, 'stats.css'), 'utf8');
    expect(stats).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(stats).toContain('var(--series-1)');
  });
});
