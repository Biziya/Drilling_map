// The Techno Map's side of the shared canvas layer (shared/map/markerLayer.ts):
// which holes become markers, and how each marker kind looks.

import { DRILLHOLE_TYPE_CONFIG, MAP_CONFIG } from '../config/technoMapConfig';
import type { DrillholeType, MarkerKind } from '../config/technoMapConfig';
import { projectDrillholes } from './coordinates';
import { resolveDrillholeType } from './markerKind';
import { markerSizeFor, traceShape } from './markerShapes';
import { createRigSprite, createSprite } from '../../../shared/map/markerLayer';
import type { MarkerFeature as LayerFeature, MarkerStyle, Sprite } from '../../../shared/map/markerLayer';
import { dedupeDrillholes } from '../../../utils/dedupeDrillholes';
import { isInProgressHole, readDrillholeText } from '../../../utils/drillholeFields';
import type { MapBounds, ProjectedDrillhole } from '../../../types/map';

/** One drawable Techno hole. Its sprite is its marker kind. */
export interface MarkerFeature extends LayerFeature {
  drillhole: ProjectedDrillhole;
  type: DrillholeType;
  /** The rig when in progress, otherwise the type. */
  kind: MarkerKind;
  sprite: MarkerKind;
}

/**
 * Every hole a filter could show, worked out once per dataset. Holes without a
 * category (an unmapped SQL Type) are left out: no filter shows them.
 * `bounds` must be the corners the drillholes were projected with.
 */
export function buildMarkerFeatures(drillholes: readonly ProjectedDrillhole[], bounds: MapBounds): MarkerFeature[] {
  return projectDrillholes(dedupeDrillholes(drillholes), bounds).flatMap(({ drillhole, key, endpoint }) => {
    const type = resolveDrillholeType(drillhole);
    if (!type) return [];
    const isInProgress = isInProgressHole(drillhole);
    const id = readDrillholeText(drillhole, 'id')?.trim();
    const kind: MarkerKind = isInProgress ? 'rig' : type;

    return [{
      key: id ? `id:${id}` : key,
      drillhole,
      type,
      kind,
      sprite: kind,
      isInProgress,
      x: drillhole.xPercent / 100,
      y: drillhole.yPercent / 100,
      end: endpoint ? { x: endpoint.xPercent / 100, y: endpoint.yPercent / 100 } : null,
    }];
  });
}

/** Half the on-screen box of a marker kind, in px. */
export function markerHalfSize(kind: MarkerKind): number {
  return (kind === 'rig' ? MAP_CONFIG.markers.rigSize : markerSizeFor(DRILLHOLE_TYPE_CONFIG[kind].shape)) / 2;
}

const SHADOW = { color: 'rgba(0, 0, 0, .45)', blur: 2, offsetY: 1 };

/** A type's marker: its shape in white, with the type colour inset by the outline. */
function createTypeSprite(type: DrillholeType, pixelRatio: number): Sprite | null {
  const { shape, color } = DRILLHOLE_TYPE_CONFIG[type];
  const size = markerSizeFor(shape);
  const outline = MAP_CONFIG.markers.outline;

  return createSprite(type, size, pixelRatio, (context) => {
    context.shadowColor = SHADOW.color;
    context.shadowBlur = SHADOW.blur * pixelRatio;
    context.shadowOffsetY = SHADOW.offsetY * pixelRatio;
    context.fillStyle = '#fff';
    context.beginPath();
    traceShape(context, shape, 0, 0, size);
    context.fill();

    context.shadowColor = 'transparent';
    context.fillStyle = color;
    context.beginPath();
    traceShape(context, shape, 0, 0, size - 2 * outline);
    context.fill();
  });
}

export const TECHNO_MARKER_STYLE: MarkerStyle = {
  halfSize: (sprite) => markerHalfSize(sprite as MarkerKind),
  maxHalfSize: MAP_CONFIG.markers.rigSize / 2,
  createSprite(sprite, pixelRatio, rigIcon) {
    if (sprite !== 'rig') return createTypeSprite(sprite as DrillholeType, pixelRatio);

    return rigIcon ? createRigSprite(rigIcon, MAP_CONFIG.markers.rigSize, pixelRatio) : null;
  },
  rigIconSrc: MAP_CONFIG.rigIconSrc,
  deviationColor: MAP_CONFIG.deviationLine.color,
  ringColor: MAP_CONFIG.interaction.pinnedColor,
};
