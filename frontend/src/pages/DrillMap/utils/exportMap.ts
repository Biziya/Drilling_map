// The Exploration Map's PNG/SVG export: its own layers (deviation lines and
// GT-coloured markers) and its file name, inside the frame every map shares
// (src/shared/map/exportMap.ts: base map or white grid, measurement, title,
// north arrow, scale bar).

import { currentScope } from '../../../auth/session';
import type { CaptureRect } from '../../../components/MapScreenshot/MapScreenshot';
import { MAP_CONFIG, getGtRange } from '../config/drillMapConfig';
import { projectDrillholes } from './coordinates';
import { mapRatioToViewport } from '../../../shared/map/geometry';
import { buildExportSvg, exportFileName as namedExport, isNearView, loadExportAssets, n, saveExport } from '../../../shared/map/exportMap';
import type { ExportAssets, ExportFormat, ExportFrame } from '../../../shared/map/exportMap';
import { markerShapeFor, resolveMarkerKind } from './markerKind';
import { dedupeDrillholes } from '../../../utils/dedupeDrillholes';
import { readDrillholeValue } from '../../../utils/drillholeFields';
import type { MapBounds, MapTransform, Point, ProjectedDrillhole, Size, UtmCoordinates } from '../../../types/map';

/** Everything on screen that the export reproduces. */
export interface MapSnapshot {
  viewport: Size;
  capture?: CaptureRect;
  view: MapTransform;
  mapOrigin: Point;
  mapSize: Size;
  drillholes: readonly ProjectedDrillhole[];
  measurement: readonly UtmCoordinates[];
  title: string;
  /** Image shown as the background on screen, or null when the white grid is. */
  src: string | null;
  /** UTM corners of the selected base map; the drillholes are projected onto them. */
  bounds: MapBounds;
}

/** Deviation line colour, as in DrillMap.css. */
const DEVIATION_COLOR = '#ff0000';

/** DrillMap_YYYY-MM-DD_HH-mm-ss.<ext>, in local time. */
export const exportFileName = (format: ExportFormat, date = new Date()) => namedExport('DrillMap', format, date);

function markerSvg(drillhole: ProjectedDrillhole, at: Point, rigIcon: string): string {
  const kind = resolveMarkerKind(drillhole);
  if (kind === 'rig') {
    return `<image href="${rigIcon}" x="${n(at.x - 16)}" y="${n(at.y - 16)}" width="32" height="32"/>`;
  }

  const fill = getGtRange(readDrillholeValue(drillhole, 'gt'))?.color ?? MAP_CONFIG.uniformMarkerColor;
  // A white shape with the fill inset inside it: the on-screen 2px white border.
  if (markerShapeFor(kind) === 'triangle') {
    const triangle = (size: number) => `${n(at.x)},${n(at.y - size / 2)} ${n(at.x + size / 2)},${n(at.y + size / 2)} ${n(at.x - size / 2)},${n(at.y + size / 2)}`;

    return `<polygon points="${triangle(15)}" fill="#fff"/><polygon points="${triangle(11)}" fill="${fill}"/>`;
  }

  return `<rect x="${n(at.x - 6.5)}" y="${n(at.y - 6.5)}" width="13" height="13" rx="2" fill="#fff"/>`
    + `<rect x="${n(at.x - 4.5)}" y="${n(at.y - 4.5)}" width="9" height="9" fill="${fill}"/>`;
}

function frameOf(snapshot: MapSnapshot): ExportFrame {
  const { view, mapOrigin, mapSize, src, bounds } = snapshot;

  return {
    ...snapshot,
    layout: { src, imageSrc: src ?? '', bounds },
    whiteGrid: MAP_CONFIG.baseMap.whiteGrid,
    gridLabelStyle: 'metres-top',
    measurementColor: MAP_CONFIG.measurement.color,
    northArrow: true,
    toScreen: (ratio) => mapRatioToViewport(ratio, view, mapOrigin, mapSize),
  };
}

/** Deviation lines (from the deviation zoom), then the markers near the view. */
function layersSvg(snapshot: MapSnapshot, frame: ExportFrame, assets: ExportAssets): string[] {
  const { toScreen } = frame;
  const layers: string[] = [];
  const features = projectDrillholes(dedupeDrillholes(snapshot.drillholes), snapshot.bounds)
    .map((feature) => ({ ...feature, at: toScreen({ x: feature.drillhole.xPercent / 100, y: feature.drillhole.yPercent / 100 }) }));

  if (snapshot.view.scale >= MAP_CONFIG.zoom.deviationMinZoom) {
    features.forEach(({ at, endpoint }) => {
      if (!endpoint) return;
      const end = toScreen({ x: endpoint.xPercent / 100, y: endpoint.yPercent / 100 });
      layers.push(`<line x1="${n(at.x)}" y1="${n(at.y)}" x2="${n(end.x)}" y2="${n(end.y)}" stroke="${DEVIATION_COLOR}" stroke-width="1" stroke-linecap="round"/>`);
    });
  }

  features
    .filter(({ at }) => isNearView(at, snapshot.viewport))
    .forEach(({ drillhole, at }) => layers.push(markerSvg(drillhole, at, assets.rigIcon)));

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
