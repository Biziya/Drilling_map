import type { MarkerFeature, MarkerStyle, ScreenTransform } from '../markerLayer';
import type { StyleWithCssVariables } from '../../../types/map';

export interface MarkerHighlightProps {
  feature: MarkerFeature;
  /** The page's marker style, for the ring's size. */
  style: MarkerStyle;
  transform: ScreenTransform;
  /**
   * Blue while hovered, green while pinned (the page's --hover-color and
   * --pinned-color). Selected holes are ringed on the marker canvas instead.
   */
  state: 'hovered' | 'pinned';
}

/**
 * A ring around one marker, over the canvas. The marker underneath keeps its
 * colour; only the ring shows the hover or pinned state. Positioned from the
 * same transform as the canvas, so it follows the marker.
 */
function MarkerHighlight({ feature, style, transform, state }: MarkerHighlightProps) {
  const css: StyleWithCssVariables = {
    left: transform.x + feature.x * transform.width,
    top: transform.y + feature.y * transform.height,
    '--marker-half': `${style.halfSize(feature.sprite)}px`,
  };

  return <span className={`marker-highlight is-${state}`} style={css} data-key={feature.key} aria-hidden="true" />;
}

export default MarkerHighlight;
