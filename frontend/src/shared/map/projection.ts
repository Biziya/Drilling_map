// UTM <-> base map ratio. The one place a UTM position becomes a place on the
// map image, for both maps. `bounds` is always passed: each base map covers
// a different UTM rectangle (the Exploration Map's Redox Map is about 11 km
// wide, the Geological Map 148.5 km), so a silent default would put holes
// in the wrong place on one of them.
import type { MapBounds, Point, UtmCoordinates, UtmProjectable } from '../../types/map';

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
