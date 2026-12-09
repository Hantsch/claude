/**
 * The app's glyphs: clean stroke icons on a 16 x 16 grid, drawn in `currentColor`, so a button's
 * text colour (and its hover) colours the icon. Scales with `size` (16 in rows, 20 in the rail).
 * Decorative by default; pass `title` to make one speak. `filled` paints the shape as well (a
 * star that is set).
 */

export type IconName =
  | 'inbox'
  | 'pulse'
  | 'grid'
  | 'chart'
  | 'star'
  | 'gear'
  | 'refresh'
  | 'vscode'
  | 'folder'
  | 'copy'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'search'
  | 'check'
  | 'alert'
  | 'branch'
  | 'external'
  | 'plus'
  | 'x'
  | 'minimize'
  | 'maximize'
  | 'restore'
  | 'close'
  | 'download'
  | 'trash';

const PATHS: Record<IconName, string> = {
  inbox:
    'M2 9.5l1.6-5.2a1 1 0 0 1 .95-.7h6.9a1 1 0 0 1 .95.7L14 9.5v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM2 9.5h3.2l.8 1.5h4l.8-1.5H14',
  pulse: 'M1.5 8h3l1.8-4.5 3.4 9L11.5 8h3',
  grid: 'M3 2.5h3.5a.5.5 0 0 1 .5.5v3.5a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5zM9.5 2.5H13a.5.5 0 0 1 .5.5v3.5a.5.5 0 0 1-.5.5H9.5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5zM3 9h3.5a.5.5 0 0 1 .5.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V9.5A.5.5 0 0 1 3 9zM9.5 9H13a.5.5 0 0 1 .5.5V13a.5.5 0 0 1-.5.5H9.5a.5.5 0 0 1-.5-.5V9.5a.5.5 0 0 1 .5-.5z',
  chart: 'M2.5 13.5h11M4.5 11V8M8 11V3.5M11.5 11V6',
  star: 'M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z',
  gear: 'M6.7 1.8h2.6l.4 1.7 1.2.7 1.7-.5 1.3 2.2-1.3 1.2v1.4l1.3 1.2-1.3 2.2-1.7-.5-1.2.7-.4 1.7H6.7l-.4-1.7-1.2-.7-1.7.5-1.3-2.2 1.3-1.2V7.1L2.1 5.9l1.3-2.2 1.7.5 1.2-.7zM8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  refresh: 'M13.5 8a5.5 5.5 0 1 1-1.7-3.97M13.5 2.5v3h-3',
  vscode: 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9.2 3l-2.4 10',
  folder:
    'M1.5 4.5a1 1 0 0 1 1-1h3.2l1.5 1.7h6.3a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z',
  copy: 'M6.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.5 5.5v-1a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1',
  'chevron-left': 'M10 3.5L5.5 8l4.5 4.5',
  'chevron-right': 'M6 3.5L10.5 8 6 12.5',
  'chevron-down': 'M3.5 6L8 10.5 12.5 6',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.4 10.4L13.8 13.8',
  check: 'M3 8.5l3.2 3.2L13 4.8',
  alert: 'M8 2.2l6.2 11H1.8zM8 6.4v3.1M8 11.5v.1',
  branch:
    'M4.5 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4.5 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM11.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4.5 5v6M11.5 8c0 2-2.6 2.6-7 3',
  external: 'M9 2.5h4.5V7M13.5 2.5l-6 6M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3',
  plus: 'M8 3v10M3 8h10',
  x: 'M4 4l8 8M12 4l-8 8',
  minimize: 'M3.5 8h9',
  maximize: 'M4.5 3.5h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z',
  restore: 'M6.5 5V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H11M4.5 5.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  download: 'M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10',
  trash: 'M2.5 4.5h11M6 4.5V3a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 .5.5v1.5M4 4.5l.6 8.1a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8.1M6.7 7v4M9.3 7v4',
};

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.5,
  className,
  title,
  filled = false,
}: {
  name: IconName;
  size?: 16 | 20 | 12 | 14 | 24 | 28;
  strokeWidth?: number;
  className?: string;
  title?: string;
  filled?: boolean;
}): React.JSX.Element {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title === undefined ? undefined : 'img'}
      aria-hidden={title === undefined ? true : undefined}
      aria-label={title}
    >
      {title !== undefined && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  );
}
