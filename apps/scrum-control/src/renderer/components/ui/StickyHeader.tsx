/**
 * The head of a scrolling view that stays at its top edge: wrap the `ViewHeader` (and a toolbar
 * that belongs to it) in it, as the first child of the `.view`. Once the view is scrolled it gets
 * `.stuck`, which draws the line that separates it from what moves underneath.
 */

import { useEffect, useRef, useState } from 'react';

export function StickyHeader({ children, className = '' }: { children: React.ReactNode; className?: string }): React.JSX.Element {
  const sentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  // A zero-height mark at the very top of the view: it is out of sight as soon as the view scrolls.
  useEffect(() => {
    const mark = sentinel.current;
    if (mark === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry !== undefined) setStuck(!entry.isIntersecting);
      },
      { root: mark.closest('.view') },
    );
    observer.observe(mark);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={sentinel} className="view-sticky-mark" aria-hidden="true" />
      <div className={`view-sticky${stuck ? ' stuck' : ''}${className === '' ? '' : ` ${className}`}`}>{children}</div>
    </>
  );
}
