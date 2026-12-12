import { MAP_IMAGE_PATH, MAP_UTM_BOUNDS as ENV_UTM_BOUNDS } from '../../config/env';
import type { MapBounds } from '../../types/map';

/** One base map as a page's YAML lists it. */
export interface BaseMapOptionConfig<Id extends string> {
  id: Id;
  label: string;
  /** Its own image; without one, VITE_MAP_IMAGE_PATH (the Geological Map). */
  src?: string;
  /** Its own UTM corners; without them, the VITE_MAP_* bounds. */
  bounds?: MapBounds;
}

/** Where a base map is drawn from and what it covers. */
export interface BaseMapLayout {
  /** Image shown as the background, or null when the white grid is drawn instead. */
  src: string | null;
  /**
   * Image the canvas is laid out on (loaded even while hidden): its size is
   * what every feature is placed against.
   */
  imageSrc: string;
  /** UTM rectangle the image covers. */
  bounds: Readonly<MapBounds>;
}

/**
 * Builds a page's base map lookup from its YAML `baseMap` section. The
 * result gives the image and UTM corners of a base map, or the default's for
 * one the page does not offer (an old stored choice).
 */
export function createBaseMapLayouts<Id extends string>(baseMap: {
  options: readonly BaseMapOptionConfig<Id>[];
  default: Id;
}): (id: Id) => BaseMapLayout {
  const layouts = new Map<Id, BaseMapLayout>(
    baseMap.options.map((option) => {
      const imageSrc = option.src ?? MAP_IMAGE_PATH;
      const layout: BaseMapLayout = Object.freeze({
        // The white grid is laid out on the Geological image and its bounds,
        // so every feature sits exactly where it does on that map.
        src: option.id === 'white-grid' ? null : imageSrc,
        imageSrc,
        bounds: option.bounds ?? ENV_UTM_BOUNDS,
      });

      return [option.id, layout];
    }),
  );

  return (id) => (layouts.get(id) ?? layouts.get(baseMap.default)) as BaseMapLayout;
}
