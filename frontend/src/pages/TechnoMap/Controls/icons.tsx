// The Techno Map's own control icon; the rest are in src/shared/map/icons.tsx.

const TOOLBAR_ICON = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** A tray with an arrow out of it: upload a file. */
export function UploadIcon() {
  return (
    <svg {...TOOLBAR_ICON} data-icon="upload">
      <path d="M12 16V4M7 9l5-5 5 5M4 17v4h16v-4" />
    </svg>
  );
}
