// This map's deviation lines (from the backend endpoint); everything else about
// placing holes is shared in src/shared/map/projection.ts.
import { MAP_CONFIG } from '../config/technoMapConfig';
import { readDrillholeValue } from '../../../utils/drillholeFields';
import { projectDrillholes as projectWith, toFiniteNumber } from '../../../shared/map/projection';
import type { ProjectedDrillholeFeature } from '../../../shared/map/projection';
import type { DrillholeApiRecord } from '../../../types/drillhole';
import type { MapBounds, ProjectedDrillhole, UtmCoordinates } from '../../../types/map';

/**
 * UTM position the (exaggerated) deviation line ends at, or null when there
 * is none to draw. Reads every field under any casing the API uses.
 *
 * The backend returns the true endpoint (deviationEndX/Y, from the surveyed
 * azimuth and final deviation); only the display exaggeration is applied
 * here, by stretching the collar-to-endpoint vector.
 */
export function calculateDeviationEndpoint(drillhole: DrillholeApiRecord): UtmCoordinates | null {
  const read = (field: 'x' | 'y' | 'deviationEndX' | 'deviationEndY') =>
    toFiniteNumber(readDrillholeValue(drillhole, field));
  const x = read('x');
  const y = read('y');
  const endX = read('deviationEndX');
  const endY = read('deviationEndY');

  if (x === null || y === null || endX === null || endY === null) return null;
  if (endX === x && endY === y) return null;

  const scale = MAP_CONFIG.deviationExaggeration;

  return { x: x + (endX - x) * scale, y: y + (endY - y) * scale };
}

/** Pairs each already-projected drillhole with this map's deviation endpoint, on the base map covering `bounds`. */
export function projectDrillholes(drillholes: readonly ProjectedDrillhole[], bounds: MapBounds): ProjectedDrillholeFeature[] {
  return projectWith(drillholes, bounds, calculateDeviationEndpoint);
}
