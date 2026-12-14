// Viewport behaviour for both maps: sizing, drag-to-pan, wheel/button/
// double-click zoom about a point, clicks on the map, optionally fitting a box
// into view, and keeping the view across page switches (and, with `persist`,
// across browser refreshes).

import { maxZoomForScaleBar, stepZoomDelta, wheelZoomDelta } from '../../../utils/mapWheel';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  SyntheticEvent,
} from 'react';
import {
  computeMapOrigin,
  computeRenderedMapSize,
  fitView,
  measuredMapSize,
  viewportToMapRatio,
  zoomView,
} from '../geometry';
import { readStored, writeStored } from '../../../utils/storage';
import { readMapView, writeMapView } from '../../../state/mapViewStore';
import type { MapBounds, MapId, MapTransform, MapZoomSettings, Point, Size } from '../../../types/map';

const NO_SIZE: Size = { width: 0, height: 0 };
const PRIMARY_BUTTON = 0;
/** A press that travels further than this (px) is a drag, not a click. */
const CLICK_TOLERANCE = 4;
/** Browser storage is written once the view settles, not on every frame. */
const STORE_DELAY_MS = 250;

/** Tracks an element's size, re-rendering only when it actually changes. */
function useElementSize(elementRef: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>(NO_SIZE);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;

    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, [elementRef]);

  return size;
}

/** Position of a mouse/pointer event relative to the element handling it. */
function pointWithin(element: Element, event: { clientX: number; clientY: number }): Point {
  const rect = element.getBoundingClientRect();

  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function isStoredView(value: unknown): value is MapTransform {
  const view = value as Partial<MapTransform> | null;
  const numbers = [view?.scale, view?.translateX, view?.translateY];

  return numbers.every((n) => typeof n === 'number' && Number.isFinite(n)) && (view?.scale ?? 0) > 0;
}

/** The view left earlier this session, else the one stored before the last browser refresh. */
function restoreView(key: MapId, fallback: MapTransform, settings: MapZoomSettings, persist: boolean): MapTransform {
  const inSession = readMapView(key, null);
  if (inSession) return inSession;
  if (!persist) return fallback;

  const stored = readStored(`${key}:view`);
  if (!isStoredView(stored)) return fallback;

  return { ...stored, scale: Math.min(settings.maxZoom, Math.max(settings.minZoom, stored.scale)) };
}

export interface TapModifiers {
  additive: boolean;
}

export interface MapViewportOptions {
  /** Zoom limits and steps; `fitPadding` (px) is only read when there is a `fitBox`. */
  settings: MapZoomSettings & { fitPadding?: number };
  /** Key the view is persisted under, unique per map. */
  viewKey: MapId;
  /** Elements a drag must not start on (markers, controls), as a CSS selector. */
  dragIgnoreSelector: string;
  /** Floating panels that keep the wheel and double-click for themselves. */
  overlaySelector: string;
  /** UTM rectangle the base map covers: with its drawn width, it sets the scale bar zoom limit. */
  bounds: MapBounds;
  /** Box (map ratios) Reset fits into view; without one, Reset restores the initial view. */
  fitBox?: MapBounds | null;
  /**
   * Also keep the view across browser refreshes (localStorage), not only
   * across page switches. The Techno Map does; the Exploration Map does not.
   */
  persist?: boolean;
  /**
   * Called with the map position (0-1 ratios) of a click that did not drag.
   * While set, double-click does not zoom, so two quick clicks stay two clicks.
   */
  onMapClick?: ((ratio: Point) => void) | undefined;
  /**
   * Called with the viewport position of every click that did not drag, after
   * `onMapClick`. Unlike it, leaves double-click zoom alone. `additive` is
   * true when Ctrl (Cmd on a Mac) was held: a click that adds to a selection.
   */
  onMapTap?: ((point: Point, modifiers: TapModifiers) => void) | undefined;
}

export function useMapViewport({
  settings,
  viewKey,
  dragIgnoreSelector,
  overlaySelector,
  bounds,
  fitBox = null,
  persist = false,
  onMapClick,
  onMapTap,
}: MapViewportOptions) {
  const initialView = useMemo<MapTransform>(
    () => ({ scale: settings.minZoom, translateX: 0, translateY: 0 }),
    [settings.minZoom],
  );
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const viewportSize = useElementSize(viewportRef);
  const [imageSize, setImageSize] = useState<Size>(NO_SIZE);
  const [imageFailed, setImageFailed] = useState(false);

  // Pointer and wheel events fire faster than React can usefully render, so
  // the live view sits in a ref and is committed to state once per frame.
  const [restoredView] = useState(() => restoreView(viewKey, initialView, settings, persist));
  const viewRef = useRef<MapTransform>(restoredView);
  const frameRef = useRef<number | null>(null);
  const [view, setView] = useState(restoredView);

  const updateView = useCallback((updater: (current: MapTransform) => MapTransform) => {
    const next = updater(viewRef.current);
    if (next === viewRef.current) return;

    viewRef.current = next;
    frameRef.current ??= window.requestAnimationFrame(() => {
      frameRef.current = null;
      setView(viewRef.current);
    });
  }, []);

  // Restored on mount; the last pan/zoom (which can lag a frame behind state)
  // is flushed on unmount.
  useEffect(() => {
    writeMapView(viewKey, view);
    if (!persist) return undefined;
    const timer = window.setTimeout(() => writeStored(`${viewKey}:view`, view), STORE_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [view, viewKey, persist]);
  useEffect(() => () => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    writeMapView(viewKey, viewRef.current);
    if (persist) writeStored(`${viewKey}:view`, viewRef.current);
  }, [viewKey, persist]);

  const renderedMapSize = useMemo(() => computeRenderedMapSize(imageSize, viewportSize), [imageSize, viewportSize]);
  const mapOrigin = useMemo(() => computeMapOrigin(viewportSize, renderedMapSize), [viewportSize, renderedMapSize]);
  // The deepest zoom: where the scale bar reads minScaleBarMeters, for this
  // base map at this window size. Every zoom path is clamped to it.
  const maxZoom = useMemo(
    () => maxZoomForScaleBar(settings, measuredMapSize(renderedMapSize)?.width, bounds),
    [settings, renderedMapSize, bounds],
  );
  const limits = useMemo(() => ({ ...settings, maxZoom }), [settings, maxZoom]);

  // A smaller window or another base map can bring the limit below the
  // current view: zoom out to it about the centre.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewRef.current.scale <= maxZoom) return;
    const rect = viewport.getBoundingClientRect();
    const centre = { x: rect.width / 2, y: rect.height / 2 };
    updateView((current) => zoomView(current, maxZoom, centre, computeMapOrigin(rect, renderedMapSize), limits));
  }, [maxZoom, limits, renderedMapSize, updateView]);

  /** Zooms keeping `anchor` fixed; without an anchor, zooms about the centre. */
  const zoomBy = useCallback((delta: number | ((scale: number) => number), anchor?: Point) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const rect = viewport.getBoundingClientRect();
    const origin = computeMapOrigin(rect, renderedMapSize);
    const point = anchor ?? { x: rect.width / 2, y: rect.height / 2 };

    updateView((current) => zoomView(current, current.scale + (typeof delta === 'function' ? delta(current.scale) : delta), point, origin, limits));
  }, [renderedMapSize, limits, updateView]);

  // Registered natively: React attaches wheel listeners passively, and this
  // one must call preventDefault to stop the page scrolling.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const handleWheel = (event: WheelEvent) => {
      // A floating panel scrolls itself; it does not zoom the map underneath.
      if (event.target instanceof Element && event.target.closest(overlaySelector)) return;
      event.preventDefault();
      const input = wheelZoomDelta(event, 1);
      if (input === 0) return;
      // Evaluate against the live view, even when several events share a frame.
      zoomBy((scale) => stepZoomDelta(scale, settings.wheelZoomStep, input), pointWithin(viewport, event));
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });

    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [overlaySelector, settings, zoomBy]);

  // Drag-to-pan. The pointer is captured, so a fast drag that leaves the
  // viewport keeps panning instead of stopping dead. `moved` turns true once
  // the press travels past the click tolerance; until then it may be a click.
  const dragRef = useRef<{ pointerId: number; start: Point; origin: Point; moved: boolean } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handlers = {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      if (event.button !== PRIMARY_BUTTON) return;
      if (event.target instanceof Element && event.target.closest(dragIgnoreSelector)) return;

      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origin: { x: viewRef.current.translateX, y: viewRef.current.translateY },
        moved: false,
      };
      setIsDragging(true);
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const drag = dragRef.current;
      if (drag?.pointerId !== event.pointerId) return;

      drag.moved ||= Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > CLICK_TOLERANCE;
      updateView((current) => ({
        ...current,
        translateX: drag.origin.x + event.clientX - drag.start.x,
        translateY: drag.origin.y + event.clientY - drag.start.y,
      }));
    },
    onPointerUp(this: void, event: ReactPointerEvent<HTMLElement>) {
      const drag = dragRef.current;
      if (drag?.pointerId !== event.pointerId) return;

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragRef.current = null;
      setIsDragging(false);

      const mapSize = measuredMapSize(renderedMapSize);
      if (event.type !== 'pointerup' || drag.moved || !mapSize) return;
      const point = pointWithin(event.currentTarget, event);
      onMapClick?.(viewportToMapRatio(point, viewRef.current, mapOrigin, mapSize));
      onMapTap?.(point, { additive: event.ctrlKey || event.metaKey });
    },
    onDoubleClick(event: ReactMouseEvent<HTMLElement>) {
      if (onMapClick) return;
      if (event.target instanceof Element && event.target.closest(overlaySelector)) return;
      zoomBy((scale) => stepZoomDelta(scale, settings.zoomStep, 1), pointWithin(event.currentTarget, event));
    },
  };

  return {
    viewportRef,
    view,
    renderedMapSize,
    /** Top-left of the untransformed map within the viewport. */
    mapOrigin,
    viewportSize,
    /** The current zoom limit (scale bar at minScaleBarMeters), for the + button. */
    maxZoom,
    isDragging,
    viewportHandlers: { ...handlers, onPointerCancel: handlers.onPointerUp, onLostPointerCapture: handlers.onPointerUp },
    image: {
      hasFailed: imageFailed,
      onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
        setImageFailed(false);
        setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
      },
      onError: () => setImageFailed(true),
    },
    controls: {
      zoomIn: () => zoomBy((scale) => stepZoomDelta(scale, settings.zoomStep, 1)),
      zoomOut: () => zoomBy((scale) => stepZoomDelta(scale, settings.zoomStep, -1)),
      /** Fits `fitBox` into view, or restores the initial view without one. */
      reset: () => {
        const mapSize = measuredMapSize(renderedMapSize);
        updateView(() => (fitBox && mapSize
          ? fitView(fitBox, viewportSize, mapSize, limits, settings.fitPadding ?? 0)
          : initialView));
      },
    },
  };
}
