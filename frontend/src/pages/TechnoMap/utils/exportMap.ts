// The Techno Map's PNG/SVG export: its own layers (uploaded hexagons,
// deviation lines, type markers with rigs on top) and its file name, inside
// the frame every map shares (src/shared/map/exportMap.ts: base map or white
// grid, measurement, title, scale bar).
//
// The live map draws markers on a canvas; this is its vector twin, from the
// same features (markerLayer.ts), shapes, sizes and colours.

import { currentScope } from '../../../auth/session';
import type { CaptureRect } from '../../../components/MapScreenshot/MapScreenshot';
import { DRILLHOLE_TYPE_CONFIG, MAP_CONFIG, baseMapLayout } from '../config/technoMapConfig';
import type { BaseMapId } from '../config/technoMapConfig';
import type { HexCell } from './hexagons';
import { utmToMapRatio } from '../../../shared/map/projection';
import { buildExportSvg, exportFileName as namedExport, isNearView, loadExportAssets, n, saveExport } from '../../../shared/map/exportMap';
import type { ExportAssets, ExportFormat, ExportFrame } from '../../../shared/map/exportMap';
import { selectShownFeatures } from './mapFilters';
import type { MapFilters } from './mapFilters';
import { buildMarkerFeatures } from './markerLayer';
import { screenTransform } from '../../../shared/map/markerLayer';
import type { MarkerFeature } from './markerLayer';
import { markerSizeFor, svgPointsFor } from './markerShapes';
import type { MapTransform, Point, ProjectedDrillhole, Size, UtmCoordinates } from '../../../types/map';

/** Everything on screen that the export reproduces. */
export interface MapSnapshot {
  viewport: Size;
  capture?: CaptureRect;
  view: MapTransform;
  mapOrigin: Point;
  mapSize: Size;
  drillholes: readonly ProjectedDrillhole[];
  filters: MapFilters;
  measurement: readonly UtmCoordinates[];
  /** Uploaded production-cell outlines, drawn when the Hexagons filter is on. */
  hexagons?: readonly HexCell[];
  title: string;
  /** Background shown on screen; the default base map when omitted. */
  baseMap?: BaseMapId;
}

/** TechnoMap_YYYY-MM-DD_HH-mm-ss.<ext>, in local time. */
export const exportFileName = (format: ExportFormat, date = new Date()) => namedExport('TechnoMap', format, date);

function markerSvg({ kind }: MarkerFeature, at: Point, rigIcon: string): string {
  if (kind === 'rig') {
    const size = MAP_CONFIG.markers.rigSize;

    return `<image href="${rigIcon}" x="${n(at.x - size / 2)}" y="${n(at.y - size / 2)}" width="${size}" height="${size}"/>`;
  }

  // A white shape with the type colour inset inside it: the on-screen outline.
  const { shape, color } = DRILLHOLE_TYPE_CONFIG[kind];
  const size = markerSizeFor(shape);
  const inner = size - 2 * MAP_CONFIG.markers.outline;
  if (shape === 'circle') {
    return `<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${size / 2}" fill="#fff"/>`
      + `<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${inner / 2}" fill="${color}"/>`;
  }

  return `<polygon points="${svgPointsFor(shape, at.x, at.y, size)}" fill="#fff"/>`
    + `<polygon points="${svgPointsFor(shape, at.x, at.y, inner)}" fill="${color}"/>`;
}

function frameOf(snapshot: MapSnapshot): ExportFrame {
  // The same transform the marker canvas uses, so the export matches it exactly.
  const t = screenTransform(snapshot.view, snapshot.mapOrigin, snapshot.mapSize);

  return {
    ...snapshot,
    layout: baseMapLayout(snapshot.baseMap ?? MAP_CONFIG.baseMap.default),
    whiteGrid: MAP_CONFIG.baseMap.whiteGrid,
    gridLabelStyle: 'km-axes',
    measurementColor: MAP_CONFIG.measurement.color,
    toScreen: (ratio) => ({ x: t.x + ratio.x * t.width, y: t.y + ratio.y * t.height }),
  };
}

/** Hexagons (when on), deviation lines (from the deviation zoom), then markers with rigs on top. */
function layersSvg(snapshot: MapSnapshot, frame: ExportFrame, assets: ExportAssets): string[] {
  const { toScreen, layout: { bounds } } = frame;
  const { filters, view } = snapshot;
  const layers: string[] = [];

  if (filters.hexagon && snapshot.hexagons?.length) {
    const { color, lineWidth } = MAP_CONFIG.hexagon;
    const utmToScreen = (point: UtmCoordinates) => toScreen(utmToMapRatio(point, bounds));
    layers.push(`<g fill="none" stroke="${color}" stroke-width="${lineWidth}" stroke-linejoin="round">`
      + snapshot.hexagons.map(({ points }) => `<polygon points="${points.map((point) => { const at = utmToScreen(point); return `${n(at.x)},${n(at.y)}`; }).join(' ')}"/>`).join('')
      + '</g>');
  }

  const features = selectShownFeatures(buildMarkerFeatures(snapshot.drillholes, bounds), filters)
    .map((feature) => ({ feature, at: toScreen(feature) }));

  if (filters['deviation-line'] && view.scale >= MAP_CONFIG.zoom.deviationMinZoom) {
    features.forEach(({ feature: { end }, at }) => {
      if (!end) return;
      const to = toScreen(end);
      layers.push(`<line x1="${n(at.x)}" y1="${n(at.y)}" x2="${n(to.x)}" y2="${n(to.y)}" stroke="${MAP_CONFIG.deviationLine.color}" stroke-width="1" stroke-linecap="round"/>`);
    });
  }

  // Rigs on top, as on screen.
  const visible = features.filter(({ at }) => isNearView(at, snapshot.viewport));
  for (const rigs of [false, true]) {
    visible.forEach(({ feature, at }) => {
      if (feature.isInProgress === rigs) layers.push(markerSvg(feature, at, assets.rigIcon));
    });
  }

  return layers;
}

/** The export as one standalone SVG document, `pixelRatio` times the viewport size. */
export function buildMapSvg(snapshot: MapSnapshot, assets: ExportAssets, pixelRatio = 1): string {
  const frame = frameOf(snapshot);

  return buildExportSvg(frame, layersSvg(snapshot, frame, assets), assets, pixelRatio);
}

/** Builds the export and starts the download. Rejects if any asset or step fails. */
export async function exportMap(format: ExportFormat, snapshot: MapSnapshot): Promise<void> {
  const owner = currentScope();
  const assets = await loadExportAssets(frameOf(snapshot).layout, MAP_CONFIG.rigIconSrc);

  if (owner !== currentScope()) throw new Error('Session changed');
  await saveExport(format, snapshot.capture ?? snapshot.viewport, (ratio) => buildMapSvg(snapshot, assets, ratio), exportFileName(format));
}
