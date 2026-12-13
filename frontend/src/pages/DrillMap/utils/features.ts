// The Exploration Map's holes as canvas features (shared/map/markerLayer.ts):
// placed, keyed and classified once per dataset, then filtered by the page.
// Each hole is stamped from a sprite named after its shape and GT colour.

import { MAP_CONFIG, getGtRange, layerForKind } from '../config/drillMapConfig';
import { projectDrillholes } from './coordinates';
import { markerShapeFor, resolveMarkerKind } from './markerKind';
import type { MarkerKind } from './markerKind';
import type { MapFilters } from '../hooks/useMapFilters';
import { createRigSprite, createSprite } from '../../../shared/map/markerLayer';
import type { MarkerFeature, MarkerStyle, Sprite } from '../../../shared/map/markerLayer';
import { dedupeDrillholes } from '../../../utils/dedupeDrillholes';
import { readDrillholeValue } from '../../../utils/drillholeFields';
import type { MapBounds, ProjectedDrillhole } from '../../../types/map';

/** A placed hole with its marker kind. */
export interface ExplorationFeature extends MarkerFeature {
  drillhole: ProjectedDrillhole;
  kind: MarkerKind;
}

/** Box of each marker on screen, white border included (as the SVG export draws them). */
const RIG_SIZE = 32;
const SQUARE_SIZE = 13;
const TRIANGLE_SIZE = 15;
/** The white border around the GT colour. */
const BORDER = 2;
const RIG_SPRITE = 'rig';

/** `rig`, or the shape and GT colour, e.g. `triangle:#e11d48`. */
function spriteOf(kind: MarkerKind, drillhole: ProjectedDrillhole): string {
  if (kind === 'rig') return RIG_SPRITE;
  const color = getGtRange(readDrillholeValue(drillhole, 'gt'))?.color ?? MAP_CONFIG.uniformMarkerColor;

  return `${markerShapeFor(kind)}:${color}`;
}

/** Deduplicated first, so one hole can never produce both a rig and a shape. */
export function buildFeatures(drillholes: readonly ProjectedDrillhole[], bounds: MapBounds): ExplorationFeature[] {
  return projectDrillholes(dedupeDrillholes(drillholes), bounds).map(({ drillhole, key, endpoint }) => {
    const kind = resolveMarkerKind(drillhole);

    return {
      key,
      drillhole,
      kind,
      sprite: spriteOf(kind, drillhole),
      isInProgress: kind === 'rig',
      x: drillhole.xPercent / 100,
      y: drillhole.yPercent / 100,
      end: endpoint ? { x: endpoint.xPercent / 100, y: endpoint.yPercent / 100 } : null,
    };
  });
}

/** The features whose Layers panel layer is on. */
export function shownFeatures(features: readonly ExplorationFeature[], filters: MapFilters): ExplorationFeature[] {
  return features.filter((feature) => filters[layerForKind(feature.kind)]);
}

/** Half the on-screen marker, for hit-testing, rings and the tooltip's arrow (px). */
export const markerHalfSize = (kind: MarkerKind): number => (kind === 'rig' ? 16 : 8);

/** A rounded square path, `size` px across, centred on the origin. */
function traceRoundedSquare(context: CanvasRenderingContext2D, size: number, radius: number) {
  const h = size / 2;
  context.moveTo(-h + radius, -h);
  context.lineTo(h - radius, -h);
  context.arc(h - radius, -h + radius, radius, -Math.PI / 2, 0);
  context.lineTo(h, h - radius);
  context.arc(h - radius, h - radius, radius, 0, Math.PI / 2);
  context.lineTo(-h + radius, h);
  context.arc(-h + radius, h - radius, radius, Math.PI / 2, Math.PI);
  context.lineTo(-h, -h + radius);
  context.arc(-h + radius, -h + radius, radius, Math.PI, 1.5 * Math.PI);
  context.closePath();
}

function traceTriangle(context: CanvasRenderingContext2D, size: number) {
  const h = size / 2;
  context.moveTo(0, -h);
  context.lineTo(h, h);
  context.lineTo(-h, h);
  context.closePath();
}

/** A shape in white with its GT colour inset by the border, as the DOM markers were drawn. */
function createShapeSprite(name: string, pixelRatio: number): Sprite | null {
  const [shape, color] = name.split(':');
  const isTriangle = shape === 'triangle';
  const size = isTriangle ? TRIANGLE_SIZE : SQUARE_SIZE;

  return createSprite(name, size, pixelRatio, (context) => {
    context.shadowColor = isTriangle ? 'rgba(0, 0, 0, .45)' : 'rgba(0, 0, 0, .55)';
    context.shadowBlur = (isTriangle ? 1 : 3) * pixelRatio;
    context.shadowOffsetY = pixelRatio;
    context.fillStyle = '#fff';
    context.beginPath();
    if (isTriangle) traceTriangle(context, size); else traceRoundedSquare(context, size, 2);
    context.fill();

    context.shadowColor = 'transparent';
    context.fillStyle = color ?? MAP_CONFIG.uniformMarkerColor;
    context.beginPath();
    if (isTriangle) traceTriangle(context, size - 2 * BORDER);
    else context.rect(-(size / 2 - BORDER), -(size / 2 - BORDER), size - 2 * BORDER, size - 2 * BORDER);
    context.fill();
  });
}

export const EXPLORATION_MARKER_STYLE: MarkerStyle = {
  halfSize: (sprite) => markerHalfSize(sprite === RIG_SPRITE ? 'rig' : 'drillhole'),
  maxHalfSize: RIG_SIZE / 2,
  createSprite(sprite, pixelRatio, rigIcon) {
    if (sprite !== RIG_SPRITE) return createShapeSprite(sprite, pixelRatio);

    return rigIcon ? createRigSprite(rigIcon, RIG_SIZE, pixelRatio) : null;
  },
  rigIconSrc: MAP_CONFIG.rigIconSrc,
  // DrillMap.css: the deviation lines and the pinned/selected ring.
  deviationColor: '#ff0000',
  ringColor: '#16a34a',
};
