// UTM <-> base map ratio. The one place a UTM position becomes a place on the
// map image, for both maps. `bounds` is always passed: each base map covers
// a different UTM rectangle (the Exploration Map's Redox Map is about 11 km
// wide, the Geological Map 148.5 km), so a silent default would put holes
// in the wrong place on one of them.
import type { MapBounds, Point, UtmCoordinates } from '../../types/map';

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
