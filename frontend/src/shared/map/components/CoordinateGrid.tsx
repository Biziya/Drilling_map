import { computeCoordinateGrid } from '../coordinateGrid';
import type { GridLabelStyle } from '../coordinateGrid';
import type { MapBounds, MapTransform, Point, Size } from '../../../types/map';

/** The white grid's look, from the page's YAML (baseMap.whiteGrid). */
export interface WhiteGridStyle {
  background: string;
  lineColor: string;
  lineWidth: number;
  labelColor: string;
  labelFontSize: number;
  minLineSpacing: number;
}

export interface CoordinateGridProps {
  viewport: Size;
  view: MapTransform;
  mapOrigin: Point;
  /** Rendered map size, or null before the base map has been measured. */
  mapSize: Size | null;
  /** UTM corners of the base map the grid is laid out on. */
  bounds: MapBounds;
  style: WhiteGridStyle;
  labelStyle: GridLabelStyle;
}

/**
 * The white grid base map, drawn under the map canvas in viewport pixels so
 * lines and labels stay crisp and the same size at any zoom. It never takes
 * the pointer: pan, zoom and measurement act on the viewport as before.
 */
function CoordinateGrid({ viewport, view, mapOrigin, mapSize, bounds, style, labelStyle }: CoordinateGridProps) {
  const grid = mapSize && computeCoordinateGrid({
    viewport,
    view,
    mapOrigin,
    mapSize,
    minLineSpacing: style.minLineSpacing,
    labelFontSize: style.labelFontSize,
    bounds,
    labelStyle,
  });
  if (!grid) return null;

  const { sheet, lines, labels } = grid;

  return (
    <svg className="coordinate-grid" aria-hidden="true" data-step={grid.step}>
      <rect x={sheet.left} y={sheet.top} width={sheet.right - sheet.left} height={sheet.bottom - sheet.top} fill={style.background} />
      <g stroke={style.lineColor} strokeWidth={style.lineWidth} shapeRendering="crispEdges">
        {lines.map((line, index) => <line key={index} {...line} />)}
      </g>
      <g
        fill={style.labelColor}
        fontSize={style.labelFontSize}
        stroke={style.background}
        strokeWidth={3}
        paintOrder="stroke"
      >
        {labels.map(({ text, x, y, anchor, vertical }) => (
          <text key={`${anchor ?? ''}:${vertical ? 'v' : 'h'}:${text}`} x={x} y={y} textAnchor={anchor} transform={vertical ? `rotate(-90 ${x} ${y})` : undefined}>
            {text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export default CoordinateGrid;
