// Header icons used by the shared map controls and by each page's help
// dialog, so the help shows exactly what is on screen.

const HEADER_ICON = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** Two curved arrows chasing each other round a circle. */
export function RefreshIcon({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg className={`size-4 ${spinning ? 'motion-safe:animate-spin' : ''}`} {...HEADER_ICON} data-icon="refresh">
      <path d="M3 12a9 9 0 0 1 15.36-6.36L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.36 6.36L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

export function LayersIcon() {
  return (
    <svg className="size-4" {...HEADER_ICON} data-icon="layers">
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}
