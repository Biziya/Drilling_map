// This map's deviation lines (from azimuth and final deviation); everything else about
// placing holes is shared in src/shared/map/projection.ts.
import { MAP_CONFIG } from '../config/drillMapConfig';
import { readDrillholeValue } from '../../../utils/drillholeFields';
import { projectDrillholes as projectWith, toFiniteNumber } from '../../../shared/map/projection';
import type { ProjectedDrillholeFeature } from '../../../shared/map/projection';
import type { DrillholeApiRecord } from '../../../types/drillhole';
import type { MapBounds, ProjectedDrillhole, UtmCoordinates } from '../../../types/map';

/**
 * UTM position the (exaggerated) deviation line ends at, or null when there
 * is none to draw. Reads every field under any casing the API uses.
 *
 * Azimuth is a compass bearing: 0° north, 90° east, which is why sine drives
 * easting and cosine drives northing.
 */
export function calculateDeviationEndpoint(drillhole: DrillholeApiRecord): UtmCoordinates | null {
  const read = (field: 'x' | 'y' | 'azimuth' | 'finalDeviation') =>
    toFiniteNumber(readDrillholeValue(drillhole, field));
  const x = read('x');
  const y = read('y');
  const azimuth = read('azimuth');
  const deviation = read('finalDeviation');

  if (x === null || y === null) return null;
  if (azimuth === null || azimuth < 0 || azimuth > 360) return null;
  if (deviation === null || deviation <= 0) return null;

  const distance = deviation * MAP_CONFIG.deviationExaggeration;
  const radians = azimuth * (Math.PI / 180);

  return { x: x + Math.sin(radians) * distance, y: y + Math.cos(radians) * distance };
}

/** Pairs each already-projected drillhole with this map's deviation endpoint, on the base map covering `bounds`. */
export function projectDrillholes(drillholes: readonly ProjectedDrillhole[], bounds: MapBounds): ProjectedDrillholeFeature[] {
  return projectWith(drillholes, bounds, calculateDeviationEndpoint);
}
