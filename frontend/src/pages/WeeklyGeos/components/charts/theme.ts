/**
 * Reads one of the page's design tokens.
 *
 * The tokens sit on `.weekly-geos-page`, not on `:root`: scoping them was
 * what kept this page's palette and typeface off the map pages, whose own
 * styles are Tailwind's. So the lookup starts there. Every chart renders
 * inside that element — the enlarged one too, since its dialog carries the
 * same class — and the fallback only matters before the first paint.
 */
export const css = (name: string) => {
  const scope = document.querySelector('.weekly-geos-page') ?? document.documentElement;

  return getComputedStyle(scope).getPropertyValue(name).trim();
};

export const INK = () => css('--ink-muted') || '#5b6b7d';
export const FAINT = () => css('--ink-faint') || '#8a98a8';
export const GRID = () => css('--border') || '#dde4ec';

export const baseText = () => ({
  fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
  fontSize: 11,
  color: INK(),
});

export const RIG_COLOURS = ['--rig-1', '--rig-2', '--rig-3', '--rig-4', '--rig-5', '--rig-6'];
