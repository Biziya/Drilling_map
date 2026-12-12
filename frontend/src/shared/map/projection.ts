// UTM <-> base map ratio. The one place a UTM position becomes a place on the
// map image, for both maps. `bounds` is always passed: each base map covers
// a different UTM rectangle (the Exploration Map's Redox Map is about 11 km
// wide, the Geological Map 148.5 km), so a silent default would put holes
// in the wrong place on one of them.
import { readDrillholeValue } from '../../utils/drillholeFields';
import type { DrillholeApiRecord } from '../../types/drillhole';
import type {
  MapBounds,
  MapCoordinates,
  Point,
  ProjectedDrillhole,
  UtmCoordinates,
  UtmProjectable,
} from '../../types/map';

/**
 * Converts an API value to a number, or rejects it. Null, undefined and ''
 * all coerce to 0, which would plot a hole at a real but wrong position.
 */
export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

/** Whether a record has coordinates that can be placed at all, on any base map. */
export function hasUtmPosition(record: UtmProjectable): boolean {
  return toFiniteNumber(record.x) !== null && toFiniteNumber(record.y) !== null;
}

/** A UTM position as a 0-1 ratio of the base map (x right, y down). */
export function utmToMapRatio({ x, y }: UtmCoordinates, bounds: MapBounds): Point {
  return {
    x: (x - bounds.minX) / (bounds.maxX - bounds.minX),
    y: (bounds.maxY - y) / (bounds.maxY - bounds.minY),
  };
}

/** Inverse of utmToMapRatio. */
export function mapRatioToUtm({ x, y }: Point, bounds: MapBounds): UtmCoordinates {
  return {
    x: bounds.minX + x * (bounds.maxX - bounds.minX),
    y: bounds.maxY - y * (bounds.maxY - bounds.minY),
  };
}

function hasValidBounds({ minX, maxX, minY, maxY }: MapBounds): boolean {
  return [minX, maxX, minY, maxY].every(Number.isFinite) && maxX > minX && maxY > minY;
}

/**
 * Places a record on the base map as a percentage of the image.
 *
 * Generic so the result keeps every field passed in. Returns null for a record
 * with no usable coordinates; a record outside the image is kept and flagged
 * `isInsideMap: false`, since a hole just off the edge is still real data.
 */
export function convertUtmToMapPosition<TRecord extends UtmProjectable>(
  record: TRecord,
  bounds: MapBounds,
): (TRecord & MapCoordinates) | null {
  if (!hasValidBounds(bounds)) throw new Error('The map UTM bounds are invalid.');

  const x = toFiniteNumber(record.x);
  const y = toFiniteNumber(record.y);
  if (x === null || y === null) return null;

  const ratioX = (x - bounds.minX) / (bounds.maxX - bounds.minX);
  const ratioY = (bounds.maxY - y) / (bounds.maxY - bounds.minY);

  return {
    ...record,
    xPercent: ratioX * 100,
    yPercent: ratioY * 100,
    isInsideMap: ratioX >= 0 && ratioX <= 1 && ratioY >= 0 && ratioY <= 1,
  };
}

/** Projects every record onto a base map covering `bounds`, dropping the ones that cannot be placed. */
export function projectRecords(records: readonly DrillholeApiRecord[], bounds: MapBounds): ProjectedDrillhole[] {
  return records.map((record) => convertUtmToMapPosition(record, bounds)).filter((drillhole) => drillhole !== null);
}

/** Smallest box (as map ratios) holding every drillhole, or null for none. */
export function drillholeExtent(drillholes: readonly MapCoordinates[]): MapBounds | null {
  if (drillholes.length === 0) return null;

  return drillholes.reduce(
    (box, { xPercent, yPercent }) => ({
      minX: Math.min(box.minX, xPercent / 100),
      maxX: Math.max(box.maxX, xPercent / 100),
      minY: Math.min(box.minY, yPercent / 100),
      maxY: Math.max(box.maxY, yPercent / 100),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );
}

/** Where a hole's (exaggerated) deviation line ends, in UTM, or null for none. Each map works it out its own way. */
export type DeviationEndpoint = (drillhole: DrillholeApiRecord) => UtmCoordinates | null;

/** A drillhole paired with its projected deviation endpoint. */
export interface ProjectedDrillholeFeature {
  drillhole: ProjectedDrillhole;
  /** Stable React key. */
  key: string;
  endpoint: MapCoordinates | null;
}

/** A drillhole ready to render, with its deviation as a pixel offset. */
export interface DrillholeFeature {
  drillhole: ProjectedDrillhole;
  key: string;
  /** Offset from the collar to the deviation endpoint, in CSS pixels. */
  deviation: Point | null;
}

/**
 * Pairs each already-projected drillhole with its deviation endpoint, projected
 * onto the same base map (`bounds`). The key reads every spelling of holeId so
 * React never reuses the wrong element.
 */
export function projectDrillholes(
  drillholes: readonly ProjectedDrillhole[],
  bounds: MapBounds,
  endpointOf: DeviationEndpoint,
): ProjectedDrillholeFeature[] {
  return drillholes.map((drillhole, index) => {
    const endpoint = endpointOf(drillhole);

    return {
      drillhole,
      key: `${readDrillholeValue(drillhole, 'holeId') ?? 'drillhole'}-${index}`,
      endpoint: endpoint ? convertUtmToMapPosition(endpoint, bounds) : null,
    };
  });
}

/**
 * Converts each endpoint into a pixel offset from its collar. Null before the
 * map has been measured, since a zero-sized map collapses every line.
 */
export function attachDeviationOffsets(
  projected: readonly ProjectedDrillholeFeature[],
  { mapWidth, mapHeight }: { mapWidth: number; mapHeight: number },
): DrillholeFeature[] {
  return projected.map(({ drillhole, key, endpoint }) => ({
    drillhole,
    key,
    deviation: endpoint && mapWidth > 0 && mapHeight > 0
      ? {
        x: ((endpoint.xPercent - drillhole.xPercent) / 100) * mapWidth,
        y: ((endpoint.yPercent - drillhole.yPercent) / 100) * mapHeight,
      }
      : null,
  }));
}
