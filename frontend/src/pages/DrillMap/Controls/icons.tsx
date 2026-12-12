// The Exploration Map's control icons, shared by the controls and the help dialog
// so the help shows exactly what is on screen.

const TOOLBAR_ICON = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const HEADER_ICON = { ...TOOLBAR_ICON, strokeWidth: 2.2 } as const;

/** A ruler laid diagonally, with tick marks. */
export function RulerIcon() {
  return (
    <svg {...TOOLBAR_ICON}>
      <path d="M3 17 17 3l4 4L7 21z" />
      <path d="m7 13 2 2M10 10l2 2M13 7l2 2" />
    </svg>
  );
}

/** A dashed box with a pointer: select the holes inside a dragged rectangle. */
export function BoxSelectIcon() {
  return (
    <svg {...TOOLBAR_ICON} data-icon="box-select">
      <rect x="3" y="3" width="14" height="14" rx="1" strokeDasharray="3 2.5" />
      <path d="m12 12 9 3.5-3.8 1.3-1.3 3.8z" />
    </svg>
  );
}

/** A camera: the export is a picture of the current view. */
export function CameraIcon() {
  return (
    <svg {...TOOLBAR_ICON}>
      <path d="M14.5 4h-5L7 7H4v13h16V7h-3z" /><circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** The help button: a question mark in a circle. */
export function HelpIcon() {
  return (
    <svg {...HEADER_ICON}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.4 9.3a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.4-2.6 4" />
      <path d="M12 17.4h.01" />
    </svg>
  );
}
