import { useAuth } from '../../../auth/access';
import { useEffect, type ReactNode } from 'react';
import { BoxSelectIcon, CameraIcon, RulerIcon } from '../icons';

export interface MapControlsProps {
  /** Current zoom level, for the disabled states. */
  zoom: number;
  /** Deepest zoom allowed now (the scale bar limit), for the + button. */
  maxZoom: number;
  /** The page's widest zoom (MAP_SETTINGS.minZoom), for the − button. */
  minZoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  /** Reset's tooltip: what Reset does on this map. */
  resetTitle: string;
  /** A page's own button, placed before Reset (the Techno Map's hexagon Upload). */
  extraControl?: ReactNode;
  /** A window that belongs to extraControl, shown above the button row (outside it: the row clips its overflow). */
  extraPanel?: ReactNode;
  isMeasuring: boolean;
  onToggleMeasure: () => void;
  isBoxSelecting: boolean;
  onToggleBoxSelect: () => void;
  /** True while a screenshot export runs; the camera is disabled meanwhile. */
  isExporting: boolean;
  isSelecting: boolean;
  onToggleScreenshot: () => void;
}

/** Floating toolbar (bottom-right): zoom in/out, any page control, reset, measure, area select, screenshot. */
function MapControls({
  zoom,
  maxZoom,
  onZoomIn,
  onZoomOut,
  onReset,
  minZoom,
  resetTitle,
  extraControl,
  extraPanel,
  isMeasuring,
  onToggleMeasure,
  isBoxSelecting,
  onToggleBoxSelect,
  isExporting,
  isSelecting,
  onToggleScreenshot,
}: MapControlsProps) {
  const allowed = useAuth().hasPermission('data.export');
  useEffect(() => {
    if (!isMeasuring) return;
    const exitMeasure = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      onToggleMeasure();
    };
    window.addEventListener('keydown', exitMeasure);
    return () => window.removeEventListener('keydown', exitMeasure);
  }, [isMeasuring, onToggleMeasure]);

  return (
    <div className="map-toolbar">
      {extraPanel}
      <div className="map-controls" aria-label="Map controls">
        <button type="button" onClick={onZoomIn} disabled={isSelecting || zoom >= maxZoom} aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" onClick={onZoomOut} disabled={isSelecting || zoom <= minZoom} aria-label="Zoom out" title="Zoom out">−</button>
        {extraControl}
        <button className="map-controls__reset" type="button" disabled={isSelecting} onClick={onReset} title={resetTitle}>Reset</button>
        <button
          className={`map-controls__icon${isMeasuring ? ' is-active' : ''}`}
          type="button"
          disabled={isSelecting} onClick={onToggleMeasure}
          aria-pressed={isMeasuring}
          aria-label="Measure distance"
          title="Measure distance"
        >
          <RulerIcon />
        </button>
        <button
          className={`map-controls__icon${isBoxSelecting ? ' is-active' : ''}`}
          type="button"
          disabled={isSelecting} onClick={onToggleBoxSelect}
          aria-pressed={isBoxSelecting}
          aria-label="Select drillholes by area"
          title="Select drillholes by area"
        >
          <BoxSelectIcon />
        </button>
        {allowed && <button
          className="map-controls__icon"
          type="button"
          onClick={onToggleScreenshot}
          disabled={isExporting}
          aria-busy={isExporting}
          aria-pressed={isSelecting}
          aria-label="Screenshot map"
          title="Screenshot map"
        >
          <CameraIcon />
        </button>}
      </div>
    </div>
  );
}

export default MapControls;
