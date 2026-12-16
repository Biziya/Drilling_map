import { authorize } from '../../auth/actions';
import MapScreenshot from '../../components/MapScreenshot/MapScreenshot';
import HelpButton from '../../components/HelpDialog/HelpDialog';
import UserAccount from '../../components/UserAccount/UserAccount';
import type { CaptureRect } from '../../components/MapScreenshot/MapScreenshot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, SyntheticEvent } from 'react';
import BaseMapSwitcher from '../../shared/map/components/BaseMapSwitcher';
import LayerPanel from './Controls/LayerPanel';
import MapControls from './Controls/MapControls';
import RefreshButton from '../../shared/map/components/RefreshButton';
import MapLegend from './Legends/MapLegend';
import CoordinateGrid from '../../shared/map/components/CoordinateGrid';
import DrillholeLayer from '../../shared/map/components/DrillholeLayer';
import HexagonOverlay from './Map/HexagonOverlay';
import MapCanvas from '../../shared/map/components/MapCanvas';
import MapScaleBar from '../../shared/map/components/MapScaleBar';
import MapStatus from '../../shared/map/components/MapStatus';
import MeasurementOverlay from '../../shared/map/components/MeasurementOverlay';
import MarkerHighlight from '../../shared/map/components/MarkerHighlight';
import BoxSelectOverlay from '../../components/BoxSelect/BoxSelectOverlay';
import SelectionTable from '../../components/SelectionTable/SelectionTable';
import SiteFeatureOverlay from '../../components/SiteFeatureOverlay/SiteFeatureOverlay';
import { SITE_ICON_CLASS, siteFeatureSnapTargets, siteOutlinesVisible } from '../../components/SiteFeatureOverlay/siteFeatureLayout';
import { snapPoint } from '../../utils/snapPoint';
import { useSiteFeatures } from '../../services/siteFeatures/useSiteFeatures';
import { visibleSiteFeatures } from '../../services/siteFeatures/siteFeatures';
import MarkerTooltip from './Tooltips/MarkerTooltip';
import { MAP_CONFIG, MAP_ID, MAP_SETTINGS, SITE_FEATURE_LAYERS, baseMapLayout } from './config/technoMapConfig';
import type { BaseMapId } from './config/technoMapConfig';
import { HELP_SECTIONS } from './config/helpContent';
import { useBaseMap } from './hooks/useBaseMap';
import { useMapData } from '../../shared/map/hooks/useMapData';
import { fetchTechnoMap } from '../../services/api/mapData';
import { useHexagonUpload } from './hooks/useHexagonUpload';
import { useMapFilters } from './hooks/useMapFilters';
import { useMapViewport } from '../../shared/map/hooks/useMapViewport';
import { drillholeExtent, projectRecords } from '../../shared/map/projection';
import { mapRatioToUtm, utmToMapRatio } from '../../shared/map/projection';
import { exportMap } from './utils/exportMap';
import type { ExportFormat } from '../../shared/map/exportMap';
import { buildCanvasTransformStyle, mapRatioToViewport, measuredMapSize, toPixels } from '../../shared/map/geometry';
import { snapHexagons } from './utils/hexagons';
import type { HexCell } from './utils/hexagons';
import { selectShownFeatures } from './utils/mapFilters';
import { HIDDEN_COLUMNS_STORAGE_KEY, TABLE_COLUMNS } from './utils/selectionTable';
import { TABLE_EXPORT_PREFIX } from './utils/tableExport';
import { createHitIndex, findMarkerAt, findMarkersInRect, screenTransform } from '../../shared/map/markerLayer';
import { buildMarkerFeatures, TECHNO_MARKER_STYLE } from './utils/markerLayer';
import type { MarkerFeature } from './utils/markerLayer';
import { addMeasurementPoint } from '../../shared/map/measurement';
import { showToast } from '../../components/Toast/toastStore';
import type { Point, StyleWithCssVariables, UtmCoordinates } from '../../types/map';
// The shared map styles first, so this page's own rules can follow them.
import { mapCursor } from '../../shared/map/mapCursor';
import '../../shared/map/map.css';
import './TechnoMap.css';

/**
 * Floating panels that keep presses, the wheel and double-click for themselves;
 * a pinned tooltip among them, so its fields scroll instead of the map zooming.
 */
const OVERLAY_SELECTOR = '.map-toolbar, .map-layers, .map-legend, .marker-tooltip.is-pinned';
/** Presses that pan nothing and pick no hole: the panels, and the site-feature icons (they handle their own click). */
const DRAG_IGNORE_SELECTOR = `.${SITE_ICON_CLASS}, ${OVERLAY_SELECTOR}`;

const NO_SELECTION: ReadonlySet<string> = new Set();
const NO_CELLS: readonly HexCell[] = [];

/** A copy of `keys` with `key` added, or removed when already there. */
function toggleKey(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (next.has(key)) next.delete(key); else next.add(key);

  return next;
}

/** Feature colours from technoMap.yaml, for the stylesheet. */
const PAGE_STYLE: StyleWithCssVariables = {
  '--deviation-color': MAP_CONFIG.deviationLine.color,
  '--measure-color': MAP_CONFIG.measurement.color,
  '--hover-color': MAP_CONFIG.interaction.hoverColor,
  '--pinned-color': MAP_CONFIG.interaction.pinnedColor,
  '--hexagon-color': MAP_CONFIG.hexagon.color,
  '--hexagon-width': `${MAP_CONFIG.hexagon.lineWidth}px`,
};

/** Techno Map: /api/techno-map with layer filters, measurement, selection and export. */
function TechnoMap() {
  const { baseMap, setBaseMap } = useBaseMap();
  // The background's image and the UTM rectangle it covers: holes, grid, scale bar and measurement are all placed against these.
  const layout = baseMapLayout(baseMap);
  const { bounds } = layout;
  const { status, records, isFetching, failure, refresh } = useMapData(MAP_ID, fetchTechnoMap);
  const drillholes = useMemo(() => projectRecords(records, bounds), [records, bounds]);
  const { filters, setFilter, setAll } = useMapFilters();
  // A new upload turns the Hexagons layer on, so the user sees what they loaded.
  const showHexagons = useCallback(() => setFilter('hexagon', true), [setFilter]);
  const { upload: hexagons, isUploading, load: uploadHexagons, clear: clearHexagons } = useHexagonUpload(showHexagons);
  // Corners sit on the drilled wells where the database has them, at the design position otherwise.
  const snap = useMemo(() => snapHexagons(hexagons?.cells ?? NO_CELLS, drillholes), [hexagons, drillholes]);
  const hexagonCells = snap.cells;
  // The Hexagons layer is listed only once a file has given it cells.
  const hasHexagons = hexagonCells.length > 0;
  const hexagonSource = useMemo(() => (hexagons
    ? { fileName: hexagons.fileName, count: hexagons.cells.length, moved: snap.moved, unmatched: snap.unmatched, maxShift: snap.maxShift }
    : null), [hexagons, snap]);
  /** Set when another image was chosen: the view is reset once it has loaded. */
  const resetOnLoadRef = useRef(false);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurement, setMeasurement] = useState<UtmCoordinates[]>([]);
  // Screenshot mode (the name predates area selection).
  const [isSelecting, setIsSelecting] = useState(false);
  // The rectangle select tool.
  const [isBoxSelecting, setIsBoxSelecting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  // The hole under the pointer, and the one a click pinned open, by feature
  // key (the record ID), so a pin survives a data refresh.
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  // The multi-selection (Ctrl+click and the rectangle tool), by feature key,
  // in the order holes were added.
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(NO_SELECTION);
  // Site features (pilot factory, mud pit, …) and the one whose popup is open.
  const loadedSiteFeatures = useSiteFeatures();
  const siteFeatures = useMemo(() => visibleSiteFeatures(loadedSiteFeatures, SITE_FEATURE_LAYERS, filters), [loadedSiteFeatures, filters]);
  const [pinnedSiteId, setPinnedSiteId] = useState<string | null>(null);

  // Every drillhole, whatever the filters, so Reset always frames the whole dataset.
  const fitBox = useMemo(() => drillholeExtent(drillholes), [drillholes]);
  // Worked out once per dataset; a filter change only re-filters, and a pan
  // or zoom only redraws.
  const features = useMemo(() => buildMarkerFeatures(drillholes, bounds), [drillholes, bounds]);
  const shown = useMemo(() => selectShownFeatures(features, filters), [features, filters]);
  const hitIndex = useMemo(() => createHitIndex(shown, TECHNO_MARKER_STYLE), [shown]);
  const shownByKey = useMemo(() => new Map(shown.map((feature) => [feature.key, feature])), [shown]);
  // Neither applies to a hole that is filtered out, or while measuring or area-selecting.
  const isPointerBusy = isSelecting || isMeasuring || isBoxSelecting;
  const hovered = (!isPointerBusy && hoveredKey && shownByKey.get(hoveredKey)) || null;
  const pinned = (!isPointerBusy && pinnedKey && shownByKey.get(pinnedKey)) || null;
  // The table lists every selected hole, whatever the layer filters; only
  // shown ones get a ring (none while measuring or taking a screenshot).
  const featuresByKey = useMemo(() => new Map(features.map((feature) => [feature.key, feature])), [features]);
  const selectedFeatures = useMemo(
    () => [...selectedKeys].flatMap((key) => featuresByKey.get(key) ?? []),
    [selectedKeys, featuresByKey],
  );
  // Rings are drawn on the marker canvas (thousands of DOM rings made every
  // pan frame slow); the canvas skips keys that are not shown.
  const ringKeys = isSelecting || isMeasuring ? NO_SELECTION : selectedKeys;

  const { viewportRef, view, renderedMapSize, mapOrigin, viewportSize, maxZoom, isDragging, viewportHandlers, image, controls } = useMapViewport({
    settings: MAP_SETTINGS,
    viewKey: MAP_ID,
    bounds,
    dragIgnoreSelector: isPointerBusy ? OVERLAY_SELECTOR : DRAG_IGNORE_SELECTOR,
    overlaySelector: OVERLAY_SELECTOR,
    fitBox,
    // The view survives a browser refresh (techno-map:view in localStorage).
    persist: true,
    // While measuring, a press on a marker or a site icon is a press on the
    // map: it opens no popup, and the point snaps to the feature under it.
    onMapClick: isMeasuring
      ? (ratio) => {
        const point = measurementPointAt(ratio);
        setMeasurement((points) => addMeasurementPoint(points, point));
      }
      : undefined,
    // A click pins the hole's popup (one at a time); a click on the pinned
    // hole, or on empty map, unpins it. Ctrl+click adds the hole to the
    // selection, or takes it out; Ctrl+click on empty map does nothing.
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

  // Esc closes the site popup.
  useEffect(() => {
    if (!pinnedSiteId) return undefined;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setPinnedSiteId(null); };
    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinnedSiteId]);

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
    let hit: MarkerFeature | null = null;
    if (!isPointerBusy && event.buttons === 0 && !overOverlay && transform) {
      const rect = event.currentTarget.getBoundingClientRect();
      const point: Point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      hit = findMarkerAt(hitIndex, point, transform);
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
  // layout, so switching between them keeps both. The selection is by hole,
  // so it survives the switch.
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

  // The popup shows the hovered hole, else the pinned one.
  const tooltipFeature = hovered ?? pinned;

  const handleExport = async (format: ExportFormat, capture: CaptureRect) => {
    // An export without its base map would misrepresent the map, so none is made.
    if (!mapSize || image.hasFailed) {
      showToast('error', 'Map export failed: the base map is not loaded.');
      return;
    }

    if (!await authorize('export-map')) return;
    setIsExporting(true);
    try {
      await exportMap(format, {
        capture,
        viewport: viewportSize,
        view,
        mapOrigin,
        mapSize,
        drillholes,
        filters,
        measurement,
        hexagons: hexagonCells,
        title: MAP_CONFIG.title,
        baseMap,
      });
      showToast('success', 'Map exported successfully');
    } catch {
      showToast('error', 'Map export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section className="map-page techno-map-page" style={PAGE_STYLE}>
      <header className="map-header">
        <div className="map-header__title">
          <h1>{MAP_CONFIG.title}</h1>
        </div>
        <div className="mb-[3px] flex shrink-0 items-center gap-2">
          <RefreshButton isRefreshing={isFetching} onRefresh={refresh} />
          <BaseMapSwitcher options={MAP_CONFIG.baseMap.options} value={baseMap} onChange={handleBaseMapChange} />
          {/* Unique holes a filter can show: the same set the selection table draws from. */}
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
            <CoordinateGrid viewport={viewportSize} view={view} mapOrigin={mapOrigin} mapSize={mapSize} bounds={bounds} style={MAP_CONFIG.baseMap.whiteGrid} labelStyle="km-axes" />
          )}
          <MapCanvas
            alt="Base map"
            style={buildCanvasTransformStyle(view, renderedMapSize)}
            onImageLoad={handleImageLoad}
            onImageError={image.onError}
            src={layout.imageSrc}
            showImage={layout.src !== null}
          />

          {!image.hasFailed && filters.hexagon && (
            <HexagonOverlay cells={hexagonCells} view={view} mapOrigin={mapOrigin} mapSize={mapSize} bounds={bounds} />
          )}
          {!image.hasFailed && (
            <DrillholeLayer
              features={shown}
              style={TECHNO_MARKER_STYLE}
              transform={transform}
              viewport={viewportSize}
              deviationVisible={filters['deviation-line'] && view.scale >= MAP_SETTINGS.deviationMinZoom}
              selected={ringKeys}
            />
          )}
          {/* Rings: green on the pinned marker, blue on a different hovered one (selected rings are on the canvas). */}
          {pinned && transform && <MarkerHighlight feature={pinned} style={TECHNO_MARKER_STYLE} transform={transform} state="pinned" />}
          {hovered && hovered !== pinned && transform && <MarkerHighlight feature={hovered} style={TECHNO_MARKER_STYLE} transform={transform} state="hovered" />}
          {tooltipFeature && transform && !isDragging && (
            <MarkerTooltip
              feature={tooltipFeature}
              transform={transform}
              viewport={viewportSize}
              isPinned={tooltipFeature === pinned && tooltipFeature !== hovered}
            />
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
          <MapStatus status={status} imageFailed={image.hasFailed} failure={failure} src={layout.imageSrc} />
          {MAP_CONFIG.showLegends && <MapLegend filters={filters} hasHexagons={hasHexagons} />}
          <LayerPanel filters={filters} onChange={setFilter} onSetAll={setAll} hasHexagons={hasHexagons} />
          <MapControls
            zoom={view.scale}
            maxZoom={maxZoom}
            onZoomIn={controls.zoomIn}
            onZoomOut={controls.zoomOut}
            onReset={controls.reset}
            onUpload={(file) => void uploadHexagons(file)}
            isUploading={isUploading}
            hexagons={hexagonSource}
            onClearHexagons={clearHexagons}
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
            columns={TABLE_COLUMNS}
            storageKey={HIDDEN_COLUMNS_STORAGE_KEY}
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

export default TechnoMap;
