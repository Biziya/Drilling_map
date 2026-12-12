import data from './drillMap.yaml';
import { createBaseMapLayouts } from '../../../shared/map/baseMapLayout';
import type { MarkerKind } from '../utils/markerKind';
import type { GtRange, MapBounds, MapId } from '../../../types/map';

/** Keys this page's data and view are stored under. */
export const MAP_ID: MapId = 'exploration-map';

/** Backgrounds the map can be drawn on. Labels, order and the default are in the YAML. */
export type BaseMapId = 'redox' | 'geological' | 'white-grid';

interface DrillMapConfig {
  title: string;
  zoom: {
    minZoom: number;
    maxZoom: number;
    minScaleBarMeters: number;
    zoomStep: number;
    wheelZoomStep: number;
    deviationMinZoom: number;
  };
  baseMap: {
    options: { id: BaseMapId; label: string; src?: string; bounds?: MapBounds }[];
    default: BaseMapId;
    whiteGrid: {
      background: string;
      lineColor: string;
      lineWidth: number;
      labelColor: string;
      labelFontSize: number;
      minLineSpacing: number;
    };
  };
  showLegends: boolean;
  deviationExaggeration: number;
  rigIconSrc: string;
  uniformMarkerColor: string;
  legendSymbolColor: string;
  gtRanges: GtRange[];
  redox: Record<string, string>;
  markerLabels: Record<MarkerKind, string>;
  legendSymbols: { kind: MarkerKind; label: string }[];
  layers: { id: LayerId; label: string; siteFeatureType?: string }[];
  measurement: { color: string };
  siteFeatures: { outlineMaxMetersPer100Px: number };
}

/**
 * What the Layers panel can hide: three marker kinds, then the overlays (the
 * deviation lines, and the pilot factory and mud pit icons, each one site
 * feature type from public/site_features: `siteFeatureType` in the YAML).
 */
export const LAYER_IDS = ['producer', 'drillhole', 'rig', 'deviation-line', 'pilot-factory', 'mud-pit'] as const;
/** The layers listed under "Overlays" rather than "Drillhole Types". */
export const OVERLAY_LAYER_IDS: readonly LayerId[] = ['deviation-line', 'pilot-factory', 'mud-pit'];
export type LayerId = (typeof LAYER_IDS)[number];

export const MAP_CONFIG = data as DrillMapConfig;

/** The layers that show one site feature type each, with that type. */
export const SITE_FEATURE_LAYERS: readonly { id: LayerId; siteFeatureType: string }[] = MAP_CONFIG.layers.flatMap(
  ({ id, siteFeatureType }) => (siteFeatureType ? [{ id, siteFeatureType }] : []),
);

/** The Layers panel layer a marker kind belongs to: injectors draw, and hide, as drillholes. */
export function layerForKind(kind: MarkerKind): LayerId {
  return kind === 'injector' ? 'drillhole' : kind;
}

export const MAP_SETTINGS = MAP_CONFIG.zoom;

/** The image and UTM corners of a base map; the default's for one not offered. */
export const baseMapLayout = createBaseMapLayouts(MAP_CONFIG.baseMap);

/** The default base map's image and UTM corners, used when no base map is named. */
export const BASE_MAP_SRC = baseMapLayout(MAP_CONFIG.baseMap.default).imageSrc;
export const MAP_UTM_BOUNDS = baseMapLayout(MAP_CONFIG.baseMap.default).bounds;

/**
 * Classifies a GT reading into its colour band.
 *
 * Takes `unknown` because the value comes straight off an API record. Null,
 * blank and non-numeric values return null: a whitespace-only string coerces
 * to 0 and would otherwise be painted as a genuine low-grade assay.
 */
export function getGtRange(value: unknown): GtRange | null {
  if (typeof value === 'string' && !value.trim()) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;

  const gt = Number(value);
  const ranges = MAP_CONFIG.gtRanges;
  const top = ranges.at(-1)?.max ?? 0;
  if (!Number.isFinite(gt) || gt < 0 || gt > top) return null;

  return ranges.find(({ min, max }) => gt >= min && (gt < max || (max === top && gt === top))) ?? null;
}
