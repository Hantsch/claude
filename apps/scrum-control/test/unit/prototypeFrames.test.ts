import { describe, expect, it } from 'vitest';
import { PrototypeFrames, isPrototypeUrl, linkName } from '../../src/core/prototypes/frames.ts';

const PAGE = 'scrum-proto://abc/settings/index.html';
const NEXT = 'scrum-proto://abc/settings/a-dense-rows.html';

describe('PrototypeFrames (CONCEPT §13)', () => {
  it('names the page a frame was on when a link out of the prototype is refused', () => {
    const frames = new PrototypeFrames();
    frames.navigated(7, PAGE);
    frames.navigated(7, NEXT);
    expect(frames.refused(7, 'https://example.com/docs?x=1')).toEqual({ link: 'example.com', entry: PAGE, back: NEXT });
    // The frame is created again for the page it was on: the old one is forgotten.
    expect(frames.refused(7, 'https://example.com/')).toBeNull();
  });

  it('says nothing for a frame it does not know, and nothing for a prototype page that failed', () => {
    const frames = new PrototypeFrames();
    expect(frames.refused(1, 'https://example.com/')).toBeNull();
    frames.navigated(2, 'https://example.com/');
    expect(frames.refused(2, 'https://example.org/')).toBeNull();
    frames.navigated(3, PAGE);
    expect(frames.refused(3, 'scrum-proto://abc/settings/missing.html')).toBeNull();
    expect(frames.refused(3, 'file:///C:/Windows/win.ini')).toEqual({ link: 'file', entry: PAGE, back: PAGE });
  });

  it('keeps the frames apart and forgets the oldest ones', () => {
    const frames = new PrototypeFrames();
    for (let frame = 0; frame < 40; frame += 1) frames.navigated(frame, `scrum-proto://abc/p${frame}/index.html`);
    expect(frames.refused(0, 'https://example.com/')).toBeNull();
    expect(frames.refused(39, 'https://example.com/')?.back).toBe('scrum-proto://abc/p39/index.html');
    expect(frames.refused(38, 'mailto:someone@example.com')).toEqual({
      link: 'mailto',
      entry: 'scrum-proto://abc/p38/index.html',
      back: 'scrum-proto://abc/p38/index.html',
    });
  });

  it('shows a refused address as one short word', () => {
    expect(linkName('https://user:secret@example.com:8443/a/b?token=1')).toBe('example.com:8443');
    expect(linkName('not an address')).toBe('another place');
    expect(isPrototypeUrl(PAGE)).toBe(true);
    expect(isPrototypeUrl('scrum-proto-x://abc/')).toBe(false);
    expect(isPrototypeUrl('https://scrum-proto://abc/')).toBe(false);
  });
});
