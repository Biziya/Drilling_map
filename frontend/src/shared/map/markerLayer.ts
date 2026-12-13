// The live drillhole layer: markers and deviation lines drawn on one canvas.
//
// Thousands of holes as DOM elements (each a button, a clip-path shape and a
// hidden tooltip) made every pan and zoom restyle and repaint the lot. Here:
//
//   (page) buildMarkerFeatures - once per dataset: dedupe, classify, project
//                                the collar and the deviation endpoint
//   createHitIndex      - per filter change: a grid for pointer hit-testing
//   drawMarkerLayer     - per frame: cull to the viewport, stamp pre-rendered
//                         sprites, stroke every line in one path
//
// What a marker looks like comes from the page as a MarkerStyle; nothing here
// reads page config. Positions use the same UTM -> map ratio -> viewport
// conversion as every other layer (projection.ts, geometry.ts), so nothing can
// drift from the base map, the grid or the measurement.

import type { MapTransform, Point, Size } from '../../types/map';

/** One drawable hole, everything the frame loop needs already worked out. */
export interface MarkerFeature {
  /** Stable identity: the record ID when the API sends one, else hole id and position. */
  key: string;
  /** Which sprite stamps this marker (MarkerStyle.createSprite / halfSize). */
  sprite: string;
  /** In-progress holes (rigs) are drawn, and hit, above the rest. */
  isInProgress: boolean;
  /** Collar as a map ratio (0-1). */
  x: number;
  y: number;
  /** Exaggerated deviation endpoint as a map ratio, or null when there is no line. */
  end: Point | null;
}

/** How a page's markers look; passed in so the layer stays page-free. */
export interface MarkerStyle {
  /** Half the on-screen box of a sprite's marker, in px. */
  halfSize: (sprite: string) => number;
  /** The largest halfSize of any sprite: how far a pointer can be from a collar and still hit it. */
  maxHalfSize: number;
  /** Paints a sprite (see createSprite); null when it cannot be drawn yet (e.g. the rig icon is loading). */
  createSprite: (sprite: string, pixelRatio: number, rigIcon: CanvasImageSource | null) => Sprite | null;
  /** Source of the rig icon the rig sprite is made from. */
  rigIconSrc: string;
  deviationColor: string;
  /** Colour of the selection ring's outer band. */
  ringColor: string;
}

/**
 * Map ratio -> viewport pixels for one view: `x + ratio * width`. The same
 * sum as geometry.ts mapRatioToViewport, with the per-view part done once
 * instead of once per point.
 */
export interface ScreenTransform {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function screenTransform(view: MapTransform, mapOrigin: Point, mapSize: Size): ScreenTransform {
  return {
    x: mapOrigin.x + view.translateX,
    y: mapOrigin.y + view.translateY,
    width: mapSize.width * view.scale,
    height: mapSize.height * view.scale,
  };
}

// --- Hit testing -------------------------------------------------------------

/** Cells per side of the hit grid over the map (ratios 0-1, edges clamped). */
const GRID = 128;
/** Extra px around a marker that still counts as on it. */
const HIT_SLOP = 2;

export interface HitIndex<F extends MarkerFeature = MarkerFeature> {
  features: readonly F[];
  /** Cell number -> indices into `features`. */
  cells: ReadonlyMap<number, readonly number[]>;
  style: MarkerStyle;
}

const cellOf = (ratio: number) => Math.min(GRID - 1, Math.max(0, Math.floor(ratio * GRID)));

/** Buckets the shown features by grid cell, so a pointer looks at a handful, not thousands. */
export function createHitIndex<F extends MarkerFeature>(features: readonly F[], style: MarkerStyle): HitIndex<F> {
  const cells = new Map<number, number[]>();
  features.forEach(({ x, y }, index) => {
    const cell = cellOf(y) * GRID + cellOf(x);
    const bucket = cells.get(cell);
    if (bucket) bucket.push(index); else cells.set(cell, [index]);
  });

  return { features, cells, style };
}

/**
 * The marker under a viewport point, or null. Of several, the nearest wins;
 * on a tie the one drawn last (on top). Rigs are drawn above other markers.
 */
export function findMarkerAt<F extends MarkerFeature>(index: HitIndex<F>, point: Point, transform: ScreenTransform): F | null {
  if (!(transform.width > 0 && transform.height > 0)) return null;

  const reach = index.style.maxHalfSize + HIT_SLOP;
  const toRatioX = (px: number) => (px - transform.x) / transform.width;
  const toRatioY = (py: number) => (py - transform.y) / transform.height;
  const [minCol, maxCol] = [cellOf(toRatioX(point.x - reach)), cellOf(toRatioX(point.x + reach))];
  const [minRow, maxRow] = [cellOf(toRatioY(point.y - reach)), cellOf(toRatioY(point.y + reach))];

  let best: F | null = null;
  let bestScore = Infinity;
  for (let row = minRow; row <= maxRow; row += 1) {
    for (let col = minCol; col <= maxCol; col += 1) {
      for (const i of index.cells.get(row * GRID + col) ?? []) {
        const feature = index.features[i];
        if (!feature) continue;
        const dx = Math.abs(point.x - (transform.x + feature.x * transform.width));
        const dy = Math.abs(point.y - (transform.y + feature.y * transform.height));
        const half = index.style.halfSize(feature.sprite) + HIT_SLOP;
        if (dx > half || dy > half) continue;

        // Rigs sit on top, then later features; distance decides first.
        const score = Math.hypot(dx, dy) - (feature.isInProgress ? 0.001 : 0) - i * 1e-9;
        if (score < bestScore) {
          best = feature;
          bestScore = score;
        }
      }
    }
  }

  return best;
}

/** Every feature whose collar lies inside a viewport rectangle (px), in feature order. */
export function findMarkersInRect<F extends MarkerFeature>(
  features: readonly F[],
  rect: Point & Size,
  transform: ScreenTransform,
): F[] {
  if (!(transform.width > 0 && transform.height > 0)) return [];
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;

  return features.filter((feature) => {
    const x = transform.x + feature.x * transform.width;
    const y = transform.y + feature.y * transform.height;

    return x >= rect.x && x <= right && y >= rect.y && y <= bottom;
  });
}

// --- Sprites -----------------------------------------------------------------

/** A marker pre-rendered once at device resolution, stamped with drawImage. */
export interface Sprite {
  image: CanvasImageSource;
  /** Drawn size in CSS px (the marker plus room for its shadow). */
  size: number;
}

/** Room around a sprite for its drop shadow, in px. */
const SPRITE_PAD = 3;

/**
 * A blank sprite canvas `markerSize` px across (plus shadow room) at
 * `pixelRatio`, with the origin at its centre, handed to `paint`.
 */
export function createSprite(
  name: string,
  markerSize: number,
  pixelRatio: number,
  paint: (context: CanvasRenderingContext2D) => void,
): Sprite | null {
  const size = markerSize + 2 * SPRITE_PAD;
  const canvas = document.createElement('canvas');
  // Names the sprite in devtools and tests; never read by the map.
  canvas.dataset.sprite = name;
  canvas.width = Math.ceil(size * pixelRatio);
  canvas.height = canvas.width;
  const context = canvas.getContext('2d');
  if (!context) return null;

  context.scale(pixelRatio, pixelRatio);
  context.translate(size / 2, size / 2);
  paint(context);

  return { image: canvas, size };
}

/** The rig icon drawn `size` px across with a soft shadow. */
export function createRigSprite(icon: CanvasImageSource, size: number, pixelRatio: number): Sprite | null {
  return createSprite('rig', size, pixelRatio, (context) => {
    context.shadowColor = 'rgba(0, 0, 0, .5)';
    context.shadowBlur = 2 * pixelRatio;
    context.shadowOffsetY = pixelRatio;
    context.drawImage(icon, -size / 2, -size / 2, size, size);
  });
}

/** Width of the coloured band of a selection ring, in px (the DOM ring's 2.5px spread). */
const RING_WIDTH = 2.5;

/**
 * The selection ring around a sprite's marker, drawn like the DOM ring
 * (.marker-highlight): a white band, then a coloured band, with a soft shadow.
 * The marker's box plus 8px is the white band's outer edge.
 */
function createRingSprite(sprite: string, half: number, pixelRatio: number, color: string): Sprite | null {
  const white = { inner: half + 2, outer: half + 4 };
  const ringOuter = white.outer + RING_WIDTH;

  return createSprite(`ring:${sprite}`, 2 * ringOuter + 4, pixelRatio, (context) => {
    context.shadowColor = 'rgba(0, 0, 0, .3)';
    context.shadowBlur = 4 * pixelRatio;
    context.shadowOffsetY = pixelRatio;
    context.lineWidth = RING_WIDTH;
    context.strokeStyle = color;
    context.beginPath();
    context.arc(0, 0, white.outer + RING_WIDTH / 2, 0, 2 * Math.PI);
    context.stroke();

    context.shadowColor = 'transparent';
    context.lineWidth = white.outer - white.inner;
    context.strokeStyle = '#fff';
    context.beginPath();
    context.arc(0, 0, (white.inner + white.outer) / 2, 0, 2 * Math.PI);
    context.stroke();
  });
}

export interface SpriteSet {
  pixelRatio: number;
  style: MarkerStyle;
  get: (sprite: string) => Sprite | null;
  /** The selection ring for a sprite's marker size. */
  ring: (sprite: string) => Sprite | null;
}

/**
 * Sprites by key for one pixel ratio, built on first use. A sprite the style
 * cannot paint yet (the rig before its icon loads) is skipped.
 */
export function createSpriteSet(pixelRatio: number, rigIcon: CanvasImageSource | null, style: MarkerStyle): SpriteSet {
  const sprites = new Map<string, Sprite | null>();
  const rings = new Map<string, Sprite | null>();

  return {
    pixelRatio,
    style,
    ring(sprite) {
      if (!rings.has(sprite)) rings.set(sprite, createRingSprite(sprite, style.halfSize(sprite), pixelRatio, style.ringColor));

      return rings.get(sprite) ?? null;
    },
    get(sprite) {
      if (!sprites.has(sprite)) sprites.set(sprite, style.createSprite(sprite, pixelRatio, rigIcon));

      return sprites.get(sprite) ?? null;
    },
  };
}

// --- Drawing -----------------------------------------------------------------

/** Markers this far outside the viewport are still drawn, so none pop in at the edge. */
export const CULL_MARGIN = 40;

export interface DrawOptions {
  features: readonly MarkerFeature[];
  transform: ScreenTransform;
  viewport: Size;
  deviationVisible: boolean;
  sprites: SpriteSet;
  /**
   * Keys of the selected holes: each shown one gets a ring under its marker.
   * Drawn here rather than as DOM elements, so thousands of selected holes
   * cost one canvas pass per frame.
   */
  selected?: ReadonlySet<string>;
}

export interface DrawResult {
  markers: number;
  lines: number;
  rings: number;
}

/**
 * Draws one frame: deviation lines, selection rings, then markers, then rigs on top. Only what
 * falls within the viewport (plus CULL_MARGIN) is drawn; every feature stays
 * in `features` for the next frame.
 */
export function drawMarkerLayer(context: CanvasRenderingContext2D, options: DrawOptions): DrawResult {
  const { features, transform: t, viewport, deviationVisible, sprites, selected } = options;
  const ratio = sprites.pixelRatio;
  const [left, top] = [-CULL_MARGIN, -CULL_MARGIN];
  const [right, bottom] = [viewport.width + CULL_MARGIN, viewport.height + CULL_MARGIN];
  const snap = (value: number) => Math.round(value * ratio) / ratio;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, viewport.width, viewport.height);

  let lines = 0;
  if (deviationVisible) {
    context.beginPath();
    for (const { x, y, end } of features) {
      if (!end) continue;
      const [x1, y1] = [t.x + x * t.width, t.y + y * t.height];
      const [x2, y2] = [t.x + end.x * t.width, t.y + end.y * t.height];
      if (Math.max(x1, x2) < left || Math.min(x1, x2) > right || Math.max(y1, y2) < top || Math.min(y1, y2) > bottom) continue;
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      lines += 1;
    }
    context.strokeStyle = sprites.style.deviationColor;
    context.lineWidth = 1;
    context.lineCap = 'round';
    context.stroke();
  }

  let rings = 0;
  if (selected?.size) {
    for (const { key, x, y, sprite: name } of features) {
      if (!selected.has(key)) continue;
      const sx = t.x + x * t.width;
      const sy = t.y + y * t.height;
      if (sx < left || sx > right || sy < top || sy > bottom) continue;
      const sprite = sprites.ring(name);
      if (!sprite) continue;
      context.drawImage(sprite.image, snap(sx - sprite.size / 2), snap(sy - sprite.size / 2), sprite.size, sprite.size);
      rings += 1;
    }
  }

  let markers = 0;
  for (const rigs of [false, true]) {
    for (const { x, y, sprite: name, isInProgress } of features) {
      if (isInProgress !== rigs) continue;
      const sx = t.x + x * t.width;
      const sy = t.y + y * t.height;
      if (sx < left || sx > right || sy < top || sy > bottom) continue;
      const sprite = sprites.get(name);
      if (!sprite) continue;
      context.drawImage(sprite.image, snap(sx - sprite.size / 2), snap(sy - sprite.size / 2), sprite.size, sprite.size);
      markers += 1;
    }
  }

  return { markers, lines, rings };
}
