// PNG and SVG export of the visible viewport, for both maps.
//
// Both formats come from one SVG document built from the same data and rules
// as the screen: the selected base map (its image, embedded since an export
// must stand alone, or the white coordinate grid), the page's own layers
// (deviation lines, markers, hexagons), the measurement, then the title, an
// optional north arrow and the scale bar. Floating UI (legend, Layers panel,
// toolbar, tooltips) is never drawn. PNG rasterises the SVG at 2x.
//
// This file draws the frame every map shares; each page's utils/exportMap.ts
// draws its own layers and passes them in.

import type { CaptureRect } from '../../components/MapScreenshot/MapScreenshot';
import { currentScope } from '../../auth/session';
import { downloadBlob } from '../../components/SelectionTable/tableExport';
import { computeCoordinateGrid } from './coordinateGrid';
import type { GridLabelStyle } from './coordinateGrid';
import type { WhiteGridStyle } from './components/CoordinateGrid';
import type { BaseMapLayout } from './baseMapLayout';
import { utmToMapRatio } from './projection';
import { endpointCrossPath, formatDistance, measureDistance } from './measurement';
import { computeScaleBar } from './scaleBar';
import type { MapTransform, Point, Size, UtmCoordinates } from '../../types/map';

export type ExportFormat = 'png' | 'svg';

/** Images embedded in the export, as data URLs. */
export interface ExportAssets {
  /** The background image; null when the white grid is drawn instead. */
  baseMap: string | null;
  rigIcon: string;
}

/** What every map's export frame needs: the view on screen and the page's look. */
export interface ExportFrame {
  viewport: Size;
  /** The dragged area to keep; the whole viewport when left out. */
  capture?: CaptureRect;
  view: MapTransform;
  mapOrigin: Point;
  mapSize: Size;
  measurement: readonly UtmCoordinates[];
  title: string;
  /** The selected base map's image and UTM corners. */
  layout: BaseMapLayout;
  whiteGrid: WhiteGridStyle;
  gridLabelStyle: GridLabelStyle;
  measurementColor: string;
  /** Draws the compass the Exploration Map exports carry. */
  northArrow?: boolean;
  /** Map ratio -> viewport px, exactly as the page places its markers on screen. */
  toScreen: (ratio: Point) => Point;
}

export const PNG_PIXEL_RATIO = 2;
export const FONT = "'Segoe UI', Arial, sans-serif";
const VIEWPORT_BACKGROUND = '#dbe2dc';
/** Markers within this distance of the edge are kept, so half-visible ones are not cut off. */
const EDGE_MARGIN = 40;

const pad = (value: number) => String(value).padStart(2, '0');

/** `<prefix>_YYYY-MM-DD_HH-mm-ss.<ext>`, in local time. */
export function exportFileName(prefix: string, format: ExportFormat, date = new Date()): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  return `${prefix}_${day}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}.${format}`;
}

export const escapeXml = (text: string) => text.replace(/[<>&'"]/g, (char) => `&#${char.charCodeAt(0)};`);
/** Two decimals: well under a pixel, and short enough to keep the file small. */
export const n = (value: number) => Number(value.toFixed(2));

/** Whether a viewport point is in view, give or take the edge margin. */
export function isNearView({ x, y }: Point, viewport: Size): boolean {
  return x > -EDGE_MARGIN && y > -EDGE_MARGIN && x < viewport.width + EDGE_MARGIN && y < viewport.height + EDGE_MARGIN;
}

function northArrowSvg(width: number): string {
  const x = width - 23;

  return `<text x="${x}" y="25" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="800" fill="#1b2d23">N</text>`
    + `<polygon points="${x},29 ${x + 7},53 ${x - 7},53" fill="#1b2d23" stroke="#fff" stroke-width="1"/>`;
}

function scaleBarSvg({ viewport, mapSize, view, layout }: ExportFrame): string {
  const bar = computeScaleBar({ mapWidth: mapSize.width, zoom: view.scale, bounds: layout.bounds });
  if (!bar) return '';

  const boxWidth = Math.max(52, bar.width + 20);
  // Bottom-left, as on screen.
  const left = 14;
  const top = viewport.height - 14 - 34;
  const x1 = left + (boxWidth - bar.width) / 2;
  const x2 = x1 + bar.width;

  return `<rect x="${n(left)}" y="${n(top)}" width="${n(boxWidth)}" height="34" rx="7" fill="#fff" fill-opacity="0.88"/>`
    + `<path d="M${n(x1)} ${top + 7}V${top + 15}H${n(x2)}V${top + 7}" fill="none" stroke="#1f3127" stroke-width="2"/>`
    + `<text x="${n(left + boxWidth / 2)}" y="${top + 28}" text-anchor="middle" font-family="${FONT}" font-size="10.5" font-weight="700" fill="#1f3127">${escapeXml(bar.label)}</text>`;
}

function titleSvg(title: string): string {
  const width = 24 + title.length * 9.5;

  return `<rect x="14" y="14" width="${n(width)}" height="34" rx="8" fill="#fff" fill-opacity="0.92" stroke="#21352a" stroke-opacity="0.16"/>`
    + `<text x="26" y="37" font-family="${FONT}" font-size="17" font-weight="700" fill="#1b2d23">${escapeXml(title)}</text>`;
}

/** The white grid base map, from the same lines and labels as the screen. */
function coordinateGridSvg({ viewport, view, mapOrigin, mapSize, layout, whiteGrid: style, gridLabelStyle }: ExportFrame): string {
  const grid = computeCoordinateGrid({
    viewport,
    view,
    mapOrigin,
    mapSize,
    minLineSpacing: style.minLineSpacing,
    labelFontSize: style.labelFontSize,
    bounds: layout.bounds,
    labelStyle: gridLabelStyle,
  });
  if (!grid) return '';

  const { sheet, lines, labels } = grid;

  return `<rect x="${n(sheet.left)}" y="${n(sheet.top)}" width="${n(sheet.right - sheet.left)}" height="${n(sheet.bottom - sheet.top)}" fill="${style.background}"/>`
    + `<g stroke="${style.lineColor}" stroke-width="${style.lineWidth}" shape-rendering="crispEdges">`
    + lines.map(({ x1, y1, x2, y2 }) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"/>`).join('')
    + '</g>'
    + `<g font-family="${FONT}" font-size="${style.labelFontSize}" font-weight="600" fill="${style.labelColor}" `
    + `stroke="${style.background}" stroke-width="3" paint-order="stroke">`
    + labels.map(({ text, x, y, anchor, vertical }) => `<text x="${n(x)}" y="${n(y)}"${anchor ? ` text-anchor="${anchor}"` : ''}`
      + `${vertical ? ` transform="rotate(-90 ${n(x)} ${n(y)})"` : ''}>${escapeXml(text)}</text>`).join('')
    + '</g>';
}

function measurementSvg(points: readonly UtmCoordinates[], toScreen: (point: UtmCoordinates) => Point, color: string): string {
  const [start, end] = points;
  if (!start) return '';
  const a = toScreen(start);
  const b = end && toScreen(end);

  let svg = `<g fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round">`;
  if (b) svg += `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke-dasharray="7 5"/>`;
  svg += (b ? [a, b] : [a]).map((point) => `<path d="${endpointCrossPath(point)}"/>`).join('');
  svg += '</g>';
  if (!end || !b) return svg;

  const label = formatDistance(measureDistance(start, end));
  const width = 16 + label.length * 7;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2 - 16;

  return `${svg}<rect x="${n(x - width / 2)}" y="${n(y - 11)}" width="${n(width)}" height="22" rx="5" fill="#fff" stroke="${color}" stroke-width="1.5"/>`
    + `<text x="${n(x)}" y="${n(y + 4)}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#7f1d1d">${escapeXml(label)}</text>`;
}

/**
 * The export as one standalone SVG document, `pixelRatio` times the viewport
 * (or capture) size. `layers` is the page's own SVG, drawn over the base map
 * and under the measurement.
 */
export function buildExportSvg(frame: ExportFrame, layers: readonly string[], assets: ExportAssets, pixelRatio = 1): string {
  const { viewport, view, mapOrigin, mapSize, layout, measurement, title } = frame;
  const utmToScreen = (point: UtmCoordinates) => frame.toScreen(utmToMapRatio(point, layout.bounds));

  const parts: string[] = [
    `<rect width="${viewport.width}" height="${viewport.height}" fill="${VIEWPORT_BACKGROUND}"/>`,
    layout.src === null || !assets.baseMap
      ? coordinateGridSvg(frame)
      : `<image href="${assets.baseMap}" x="${n(mapOrigin.x + view.translateX)}" y="${n(mapOrigin.y + view.translateY)}" `
        + `width="${n(mapSize.width * view.scale)}" height="${n(mapSize.height * view.scale)}" preserveAspectRatio="none"/>`,
    ...layers,
    measurementSvg(measurement, utmToScreen, frame.measurementColor),
    ...(frame.capture ? [] : [titleSvg(title)]),
    ...(frame.northArrow ? [northArrowSvg(viewport.width)] : []),
    scaleBarSvg(frame),
  ];

  const crop = frame.capture ?? { x: 0, y: 0, ...viewport };
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" `
    + `width="${crop.width * pixelRatio}" height="${crop.height * pixelRatio}" `
    + `viewBox="${crop.x} ${crop.y} ${crop.width} ${crop.height}">${parts.join('')}</svg>`;
}

// Fetched once per session: the base map is large and does not change.
const assetCache = new Map<string, Promise<string>>();

function loadDataUrl(src: string): Promise<string> {
  let pending = assetCache.get(src);
  if (!pending) {
    pending = fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error(`${src} could not be loaded (HTTP ${response.status}).`);

        return response.blob();
      })
      .then((blob) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error(`${src} could not be read.`));
        reader.readAsDataURL(blob);
      }));
    pending.catch(() => assetCache.delete(src));
    assetCache.set(src, pending);
  }

  return pending;
}

/** The images an export embeds: the base map (unless the white grid is shown) and the rig icon. */
export async function loadExportAssets(layout: BaseMapLayout, rigIconSrc: string): Promise<ExportAssets> {
  // The white grid is drawn, not embedded, so the image is only fetched when shown.
  const [baseMap, rigIcon] = await Promise.all([
    layout.src === null ? null : loadDataUrl(layout.imageSrc),
    loadDataUrl(rigIconSrc),
  ]);

  return { baseMap, rigIcon };
}

async function rasterise(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    context.drawImage(image, 0, 0, width, height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Builds the export in `format` from `buildSvg` (which receives the pixel
 * ratio) and starts the download. Rejects if any step fails.
 */
export async function saveExport(
  format: ExportFormat,
  size: Size,
  buildSvg: (pixelRatio: number) => string,
  fileName: string,
): Promise<void> {
  const owner = currentScope();
  const blob = format === 'svg'
    ? new Blob([buildSvg(1)], { type: 'image/svg+xml' })
    : await rasterise(buildSvg(PNG_PIXEL_RATIO), Math.round(size.width * PNG_PIXEL_RATIO), Math.round(size.height * PNG_PIXEL_RATIO));

  if (owner !== currentScope()) throw new Error('Session changed');
  downloadBlob(blob, fileName);
}
