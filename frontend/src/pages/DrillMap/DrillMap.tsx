import { authorize } from '../../auth/actions';
import MapScreenshot from '../../components/MapScreenshot/MapScreenshot';
import HelpButton from '../../components/HelpDialog/HelpDialog';
import UserAccount from '../../components/UserAccount/UserAccount';
import BoxSelectOverlay from '../../components/BoxSelect/BoxSelectOverlay';
import { DrillholeFields, MapTooltip } from '../../components/MapTooltip/MapTooltip';
import SelectionTable from '../../components/SelectionTable/SelectionTable';
import SiteFeatureOverlay from '../../components/SiteFeatureOverlay/SiteFeatureOverlay';
import { SITE_ICON_CLASS, siteFeatureSnapTargets, siteOutlinesVisible } from '../../components/SiteFeatureOverlay/siteFeatureLayout';
import { snapPoint } from '../../utils/snapPoint';
import { useSiteFeatures } from '../../services/siteFeatures/useSiteFeatures';
import { visibleSiteFeatures } from '../../services/siteFeatures/siteFeatures';
import type { CaptureRect } from '../../components/MapScreenshot/MapScreenshot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, SyntheticEvent } from 'react';
import BaseMapSwitcher from '../../shared/map/components/BaseMapSwitcher';
import LayerPanel from './Controls/LayerPanel';
import MapControls from '../../shared/map/components/MapControls';
import RefreshButton from '../../shared/map/components/RefreshButton';
import MapLegend from './Legends/MapLegend';
import CoordinateGrid from '../../shared/map/components/CoordinateGrid';
import DrillholeLayer from '../../shared/map/components/DrillholeLayer';
import MarkerHighlight from '../../shared/map/components/MarkerHighlight';
import MapCanvas from '../../shared/map/components/MapCanvas';
import MapScaleBar from '../../shared/map/components/MapScaleBar';
import MapStatus from '../../shared/map/components/MapStatus';
import MeasurementOverlay from '../../shared/map/components/MeasurementOverlay';
import { MAP_CONFIG, MAP_ID, MAP_SETTINGS, SITE_FEATURE_LAYERS, baseMapLayout } from './config/drillMapConfig';
import type { BaseMapId } from './config/drillMapConfig';
import { HELP_SECTIONS } from './config/helpContent';
import { useBaseMap } from './hooks/useBaseMap';
import { useMapFilters } from './hooks/useMapFilters';
import { projectRecords } from '../../shared/map/projection';
import { useMapData } from '../../shared/map/hooks/useMapData';
import { fetchDrillholeMap } from '../../services/api/mapData';
import { useMapViewport } from '../../shared/map/hooks/useMapViewport';
import { mapRatioToUtm, utmToMapRatio } from '../../shared/map/projection';
import { EXPLORATION_FIELDS, TABLE_COLUMNS_STORAGE_KEY, TABLE_EXPORT_PREFIX } from './utils/explorationFields';
import { EXPLORATION_MARKER_STYLE, buildFeatures, markerHalfSize, shownFeatures } from './utils/features';
import type { ExplorationFeature } from './utils/features';
import { createHitIndex, findMarkerAt, findMarkersInRect, screenTransform } from '../../shared/map/markerLayer';
import { exportMap } from './utils/exportMap';
import type { ExportFormat } from '../../shared/map/exportMap';
import { buildCanvasTransformStyle, mapRatioToViewport, measuredMapSize, toPixels } from '../../shared/map/geometry';
import { addMeasurementPoint } from '../../shared/map/measurement';
import { showToast } from '../../components/Toast/toastStore';
import { readDrillholeText } from '../../utils/drillholeFields';
import type { Point, StyleWithCssVariables, UtmCoordinates } from '../../types/map';
// The shared map styles first, so this page's own rules can follow them.
import { mapCursor } from '../../shared/map/mapCursor';
import '../../shared/map/map.css';
import './DrillMap.css';

/**
 * Floating panels that keep presses, the wheel and double-click for
 * themselves; a pinned tooltip among them, so its fields scroll instead of the
 * map zooming.
 */
const OVERLAY_SELECTOR = '.map-toolbar, .map-layers, .map-legend, .marker-tooltip.is-pinned';
/** Drags starting on these pan nothing: they are clicks on a site icon or a control. */
const DRAG_IGNORE_SELECTOR = `.${SITE_ICON_CLASS}, ${OVERLAY_SELECTOR}`;

const NO_SELECTION: ReadonlySet<string> = new Set();

/** A copy of `keys` with `key` added, or removed when already there. */
function toggleKey(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (next.has(key)) next.delete(key); else next.add(key);

  return next;
}

const PAGE_STYLE: StyleWithCssVariables = { '--measure-color': MAP_CONFIG.measurement.color };

/** Exploration Map: SEDIMENT/DEVELOP holes from /api/exploration-map. */
function DrillMap() {
  const { status, records, isFetching, failure, refresh } = useMapData(MAP_ID, fetchDrillholeMap);
  const { baseMap, setBaseMap } = useBaseMap();
  const layout = baseMapLayout(baseMap);
  const { bounds } = layout;
  const drillholes = useMemo(() => projectRecords(records, bounds), [records, bounds]);
  const { filters, setFilter, setAll } = useMapFilters();
  /** Set when another image was chosen: the view is reset once it has loaded. */
  const resetOnLoadRef = useRef(false);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurement, setMeasurement] = useState<UtmCoordinates[]>([]);
  // Screenshot mode.
  const [isSelecting, setIsSelecting] = useState(false);
  // The rectangle select tool.
  const [isBoxSelecting, setIsBoxSelecting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  // The hole under the pointer, the one a click pinned open, and the
  // multi-selection (area select and Ctrl+click), by feature key.
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(NO_SELECTION);
  // Site features (pilot factory, mud pit, …) and the one whose popup is open.
  const loadedSiteFeatures = useSiteFeatures();
  const siteFeatures = useMemo(() => visibleSiteFeatures(loadedSiteFeatures, SITE_FEATURE_LAYERS, filters), [loadedSiteFeatures, filters]);
  const [pinnedSiteId, setPinnedSiteId] = useState<string | null>(null);

  const features = useMemo(() => buildFeatures(drillholes, bounds), [drillholes, bounds]);
  const shown = useMemo(() => shownFeatures(features, filters), [features, filters]);
  const hitIndex = useMemo(() => createHitIndex(shown, EXPLORATION_MARKER_STYLE), [shown]);
  const shownByKey = useMemo(() => new Map(shown.map((feature) => [feature.key, feature])), [shown]);
  const featuresByKey = useMemo(() => new Map(features.map((feature) => [feature.key, feature])), [features]);
  // The table lists every selected hole, whatever the layer filters.
  const selectedFeatures = useMemo(() => [...selectedKeys].flatMap((key) => featuresByKey.get(key) ?? []), [selectedKeys, featuresByKey]);
  // No tooltip or rings while measuring, area-selecting or taking a screenshot.
  const isPointerBusy = isSelecting || isMeasuring || isBoxSelecting;
  const hovered = (!isPointerBusy && hoveredKey && shownByKey.get(hoveredKey)) || null;
  const pinned = (!isPointerBusy && pinnedKey && shownByKey.get(pinnedKey)) || null;

  const { viewportRef, view, renderedMapSize, mapOrigin, viewportSize, maxZoom, isDragging, viewportHandlers, image, controls } = useMapViewport({
    settings: MAP_SETTINGS,
    viewKey: MAP_ID,
    bounds,
    // While measuring, a press on a marker or a site icon is a press on the
    // map: measurement wins over them (they also stop catching the pointer,
    // see CSS), and the point snaps to the feature under the press.
    dragIgnoreSelector: isMeasuring ? OVERLAY_SELECTOR : DRAG_IGNORE_SELECTOR,
    overlaySelector: OVERLAY_SELECTOR,
    onMapClick: isMeasuring
      ? (ratio) => {
        const point = measurementPointAt(ratio);
        setMeasurement((points) => addMeasurementPoint(points, point));
      }
      : undefined,
    // A click pins the hole's tooltip (one at a time); a click on the pinned
    // hole, or on empty map, unpins it. Ctrl+click adds the hole to the
    // selection, or takes it out; Ctrl+click on empty map does nothing.
    // While measuring a click places a point instead.
    onMapTap: (point, { additive }) => {
      if (isMeasuring || !transform) return;
      const key = findMarkerAt(hitIndex, point, transform)?.key ?? null;
      if (additive) {
        if (key) setSelectedKeys((current) => toggleKey(current, key));
        return;
      }
      // One popup at a time: any plain click closes the site popup.
      setPinnedSiteId(null);
      setPinnedKey((current) => (key === current ? null : key));
    },
  });

  const mapWidth = toPixels(renderedMapSize.width);
  const mapSize = useMemo(() => measuredMapSize(renderedMapSize), [renderedMapSize]);
  const transform = useMemo(() => (mapSize ? screenTransform(view, mapOrigin, mapSize) : null), [view, mapOrigin, mapSize]);

  // Esc unpins the tooltip.
  useEffect(() => {
    if (!pinnedKey && !pinnedSiteId) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPinnedKey(null);
      setPinnedSiteId(null);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinnedKey, pinnedSiteId]);

  // One popup at a time: a site popup closes the hole's, and the other way round.
  const toggleSite = useCallback((id: string) => {
    setPinnedKey(null);
    setPinnedSiteId((current) => (current === id ? null : id));
  }, []);
  const siteToViewport = useCallback(
    (point: UtmCoordinates) => (mapSize ? mapRatioToViewport(utmToMapRatio(point, bounds), view, mapOrigin, mapSize) : { x: -9999, y: -9999 }),
    [bounds, view, mapOrigin, mapSize],
  );

  // A measurement point: the centre of the site icon or hole under the press
  // (icons are drawn on top, so they win), else where the press landed.
  const measurementPointAt = (ratio: Point): UtmCoordinates => {
    const landed = mapRatioToUtm(ratio, bounds);
    if (!mapSize || !transform) return landed;
    const point = mapRatioToViewport(ratio, view, mapOrigin, mapSize);
    const site = snapPoint(point, [siteFeatureSnapTargets(siteFeatures, siteToViewport)]);
    if (site) return site;
    const hole = findMarkerAt(hitIndex, point, transform);

    return hole ? mapRatioToUtm({ x: hole.x, y: hole.y }, bounds) : landed;
  };

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    // A site icon sits above the markers, so a hole under it is not "hovered".
    const overOverlay = event.target instanceof Element && event.target.closest(DRAG_IGNORE_SELECTOR);
    let hit: ExplorationFeature | null = null;
    if (!isPointerBusy && event.buttons === 0 && !overOverlay && transform) {
      const rect = event.currentTarget.getBoundingClientRect();
      hit = findMarkerAt(hitIndex, { x: event.clientX - rect.left, y: event.clientY - rect.top }, transform);
    }
    // A key, so the page re-renders only when the hole under the pointer changes.
    const key = hit?.key ?? null;
    setHoveredKey((current) => (current === key ? current : key));
  }, [hitIndex, isPointerBusy, transform]);

  const exitBoxSelect = useCallback(() => setIsBoxSelecting(false), []);
  const handleBoxSelect = useCallback((rect: CaptureRect) => {
    if (!transform) return;
    const inside = findMarkersInRect(shown, rect, transform);
    if (!inside.length) return;
    setSelectedKeys((current) => {
      const next = new Set(current);
      for (const feature of inside) next.add(feature.key);

      return next.size === current.size ? current : next;
    });
  }, [shown, transform]);
  const togglePinned = useCallback((key: string) => setPinnedKey((current) => (current === key ? null : key)), []);
  const removeSelected = useCallback((key: string) => setSelectedKeys((current) => toggleKey(current, key)), []);
  const clearSelection = useCallback(() => setSelectedKeys(NO_SELECTION), []);

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    image.onLoad(event);
    if (!resetOnLoadRef.current) return;
    resetOnLoadRef.current = false;
    controls.reset();
  };

  // Another image covers another rectangle at another size, so the old view
  // and measurement no longer fit it. Geological and White Grid share one
  // layout, so switching between them keeps both, as before.
  const handleBaseMapChange = (next: BaseMapId) => {
    const nextLayout = baseMapLayout(next);
    if (nextLayout.imageSrc !== layout.imageSrc || nextLayout.bounds !== bounds) {
      setMeasurement([]);
      // Same image, other corners: no load event follows, so reset now.
      if (nextLayout.imageSrc === layout.imageSrc) controls.reset();
      else resetOnLoadRef.current = true;
    }
    setBaseMap(next);
  };

  const handleExport = async (format: ExportFormat, capture: CaptureRect) => {
    // An export without its base map would misrepresent the map, so none is made.
    if (!mapSize || image.hasFailed) {
      showToast('error', 'Map export failed: the base map is not loaded.');
      return;
    }

    if (!await authorize('export-map')) return;
    setIsExporting(true);
    try {
      await exportMap(format, { capture, viewport: viewportSize, view, mapOrigin, mapSize, drillholes, measurement, title: MAP_CONFIG.title, src: layout.src, bounds });
      showToast('success', 'Map exported successfully');
    } catch {
      showToast('error', 'Map export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  // The tooltip shows the hovered hole, else the pinned one.
  const tooltipFeature = hovered ?? pinned;
  const tooltipHoleId = tooltipFeature ? readDrillholeText(tooltipFeature.drillhole, 'holeId') ?? 'unidentified hole' : '';

  return (
    <section className="map-page drill-map-page" style={PAGE_STYLE}>
      <header className="map-header">
        <h1>{MAP_CONFIG.title}</h1>
        <div className="mb-[3px] flex shrink-0 items-center gap-2">
          <RefreshButton isRefreshing={isFetching} onRefresh={refresh} />
          <BaseMapSwitcher options={MAP_CONFIG.baseMap.options} value={baseMap} onChange={handleBaseMapChange} />
          {/* Unique holes (duplicates merged): the same set the selection table draws from. */}
          <strong>{featuresByKey.size} drillholes</strong>
          <HelpButton title={MAP_CONFIG.title} sections={HELP_SECTIONS} />
          <UserAccount />
        </div>
      </header>

      <div className={`map-panel${selectedFeatures.length > 0 ? ' has-selection' : ''}`}>
        <div
          ref={viewportRef}
          className={isSelecting ? 'map-viewport is-selecting' : 'map-viewport'}
          data-cursor={mapCursor({
            isSelecting, isBoxSelecting, isDragging, isMeasuring,
            overMarker: Boolean(hovered),
          })}
          {...viewportHandlers}
          onPointerMove={(event) => {
            viewportHandlers.onPointerMove(event);
            handlePointerMove(event);
          }}
          onPointerLeave={() => setHoveredKey(null)}
        >
          {/* Only the background changes with the base map; the view and every feature stay put. */}
          {layout.src === null && !image.hasFailed && (
            <CoordinateGrid viewport={viewportSize} view={view} mapOrigin={mapOrigin} mapSize={mapSize} bounds={bounds} style={MAP_CONFIG.baseMap.whiteGrid} labelStyle="metres-top" />
          )}
          <MapCanvas
            alt="Drillhole base map"
            style={buildCanvasTransformStyle(view, renderedMapSize)}
            src={layout.imageSrc}
            onImageLoad={handleImageLoad}
            onImageError={image.onError}
            showImage={layout.src !== null}
          />

          {!image.hasFailed && (
            <DrillholeLayer
              features={shown}
              style={EXPLORATION_MARKER_STYLE}
              transform={transform}
              viewport={viewportSize}
              deviationVisible={filters['deviation-line'] && view.scale >= MAP_SETTINGS.deviationMinZoom}
              selected={isSelecting || isMeasuring ? NO_SELECTION : selectedKeys}
            />
          )}
          {/* Rings: green on the pinned marker, blue on a different hovered one (selected rings are on the canvas). */}
          {pinned && transform && <MarkerHighlight feature={pinned} style={EXPLORATION_MARKER_STYLE} transform={transform} state="pinned" />}
          {hovered && hovered !== pinned && transform && (
            <MarkerHighlight feature={hovered} style={EXPLORATION_MARKER_STYLE} transform={transform} state="hovered" />
          )}

          {tooltipFeature && transform && !isDragging && (
            <MapTooltip
              at={{ x: transform.x + tooltipFeature.x * transform.width, y: transform.y + tooltipFeature.y * transform.height }}
              markerHalf={markerHalfSize(tooltipFeature.kind)}
              viewport={viewportSize}
              isPinned={tooltipFeature === pinned && tooltipFeature !== hovered}
              className={`drillhole-marker--${tooltipFeature.kind}`}
              label={`${MAP_CONFIG.markerLabels[tooltipFeature.kind]} ${tooltipHoleId}`}
              holeId={tooltipHoleId}
            >
              <DrillholeFields title={tooltipHoleId} fields={EXPLORATION_FIELDS} drillhole={tooltipFeature.drillhole} />
            </MapTooltip>
          )}

          <MeasurementOverlay points={measurement} view={view} mapOrigin={mapOrigin} mapSize={mapSize} bounds={bounds} />
          {mapSize && !image.hasFailed && (
            <SiteFeatureOverlay
              features={siteFeatures}
              toViewport={siteToViewport}
              showOutlines={siteOutlinesVisible(bounds, mapWidth, view.scale, MAP_CONFIG.siteFeatures.outlineMaxMetersPer100Px)}
              pinnedId={pinnedSiteId}
              onToggle={toggleSite}
              viewport={viewportSize}
              isInteractive={!isPointerBusy}
              hidePopup={isDragging}
            />
          )}
          <MapStatus status={status} imageFailed={image.hasFailed} src={layout.imageSrc} failure={failure} />
          {/* The legend card top-left, the Layers panel top-right, as on the Techno Map. */}
          {MAP_CONFIG.showLegends && <MapLegend filters={filters} />}
          <div className="map-side">
            <LayerPanel filters={filters} onChange={setFilter} onSetAll={setAll} />
          </div>
          <MapControls
            zoom={view.scale}
            maxZoom={maxZoom}
            onZoomIn={controls.zoomIn}
            onZoomOut={controls.zoomOut}
            onReset={controls.reset}
            minZoom={MAP_SETTINGS.minZoom}
            resetTitle="Reset view"
            isMeasuring={isMeasuring}
            onToggleMeasure={() => {
              setIsMeasuring((current) => !current);
              setMeasurement([]);
              setPinnedKey(null);
              setPinnedSiteId(null);
              setIsBoxSelecting(false);
            }}
            isBoxSelecting={isBoxSelecting}
            onToggleBoxSelect={() => {
              setIsBoxSelecting((current) => !current);
              setIsMeasuring(false);
              setMeasurement([]);
              setPinnedKey(null);
              setPinnedSiteId(null);
            }}
            isSelecting={isSelecting}
            onToggleScreenshot={() => {
              setIsSelecting((current) => !current);
              setIsMeasuring(false);
              setIsBoxSelecting(false);
            }}
            isExporting={isExporting}
          />
          {isBoxSelecting && !isSelecting && <BoxSelectOverlay onSelect={handleBoxSelect} onExit={exitBoxSelect} />}
          {isSelecting && <MapScreenshot viewportRef={viewportRef}
            onCancel={() => setIsSelecting(false)}
            onCapture={(rect, format) => { setIsSelecting(false); void handleExport(format, rect); }} />}
          <MapScaleBar mapWidth={mapWidth} zoom={view.scale} bounds={bounds} />
        </div>
        {selectedFeatures.length > 0 && (
          <SelectionTable
            items={selectedFeatures}
            columns={EXPLORATION_FIELDS}
            storageKey={TABLE_COLUMNS_STORAGE_KEY}
            exportPrefix={TABLE_EXPORT_PREFIX}
            pinnedKey={pinnedKey}
            onRowClick={togglePinned}
            onRemove={removeSelected}
            onClear={clearSelection}
          />
        )}
      </div>
    </section>
  );
}

export default DrillMap;
