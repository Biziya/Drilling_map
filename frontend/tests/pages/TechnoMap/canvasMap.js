// Page-test helpers for the canvas markers of both maps (one page is rendered
// at a time, so selectors need no page class). What a frame drew is
// read off the canvas (data-drawn, data-lines, and the recording 2D stub from
// tests/setup/canvas.js); a hole is found on screen with the app's own
// coordinate maths and hovered to bring up its tooltip.
import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";
import { MAP_ID, MAP_UTM_BOUNDS } from "../../../src/pages/TechnoMap/config/technoMapConfig.js";
import { MAP_ID as EXPLORATION_MAP_ID, MAP_UTM_BOUNDS as EXPLORATION_BOUNDS } from "../../../src/pages/DrillMap/config/drillMapConfig.js";
import { utmToMapRatio } from "../../../src/shared/map/projection.js";
import { computeMapOrigin, computeRenderedMapSize, mapRatioToViewport } from "../../../src/shared/map/geometry.js";
import { readMapView } from "../../../src/state/mapViewStore.js";

export const VIEWPORT = { width: 1000, height: 700 };
/** Which map's view and default base map corners turn UTM into screen points. */
export const TECHNO_PAGE = { mapId: MAP_ID, bounds: MAP_UTM_BOUNDS };
export const EXPLORATION_PAGE = { mapId: EXPLORATION_MAP_ID, bounds: EXPLORATION_BOUNDS };
/** The real base map image's size. */
export const IMAGE = { width: 1191, height: 842 };

/** jsdom has no layout: every element gets the viewport's box. Undone by vi.restoreAllMocks. */
export function mockViewportBox() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    ...VIEWPORT, top: 0, left: 0, right: VIEWPORT.width, bottom: VIEWPORT.height, x: 0, y: 0,
  });
}

/** Fires the base map's and the rig icon's load events, so the canvas can draw everything. */
export async function loadMapImages(container) {
  const image = container.querySelector(".base-map");
  Object.defineProperty(image, "naturalWidth", { value: IMAGE.width, configurable: true });
  Object.defineProperty(image, "naturalHeight", { value: IMAGE.height, configurable: true });
  await act(async () => fireEvent.load(image));
  const rig = container.querySelector(".rig-sprite-source");
  if (rig) await act(async () => fireEvent.load(rig));
}

export const markerCanvas = (container) => container.querySelector("canvas.drillhole-layer");
export const drawnMarkerCount = (container) => Number(markerCanvas(container)?.dataset.drawn ?? 0);
export const drawnLineCount = (container) => Number(markerCanvas(container)?.dataset.lines ?? 0);

export const selectedRingCount = (container) => Number(markerCanvas(container)?.dataset.selected ?? 0);

/** The kind of every marker the last frame stamped, in drawing order (selection rings left out). */
export const drawnKinds = (container) => (markerCanvas(container)?.__calls ?? [])
  .filter(([name]) => name === "drawImage")
  .map(([, image]) => image.dataset.sprite)
  .filter((sprite) => !sprite.startsWith("ring:"));

/** Where a UTM point is in the viewport under the page's current view. */
export function screenPointOf(utm, page = TECHNO_PAGE) {
  const rendered = computeRenderedMapSize(IMAGE, VIEWPORT);
  const view = readMapView(page.mapId, { scale: 1, translateX: 0, translateY: 0 });

  return mapRatioToViewport(utmToMapRatio(utm, page.bounds), view, computeMapOrigin(VIEWPORT, rendered), rendered);
}

const viewportOf = (container) => container.querySelector(".map-viewport");

/** Moves the pointer onto a UTM point and returns the tooltip it brought up, or null. */
export function hoverAt(container, utm, page) {
  const { x, y } = screenPointOf(utm, page);
  fireEvent.pointerMove(viewportOf(container), { clientX: x, clientY: y, buttons: 0, pointerId: 1 });

  return container.querySelector(".marker-tooltip");
}

/** A press and release, without moving, on a UTM point: a click on the map. */
export function clickAt(container, utm, page) {
  const { x, y } = screenPointOf(utm, page);
  const viewport = viewportOf(container);
  fireEvent.pointerDown(viewport, { clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1 });
  fireEvent.pointerUp(viewport, { clientX: x, clientY: y, button: 0, buttons: 0, pointerId: 1 });
}

/** A Ctrl+click on a UTM point: adds the hole there to the selection, or takes it out. */
export function ctrlClickAt(container, utm, page) {
  const { x, y } = screenPointOf(utm, page);
  const viewport = viewportOf(container);
  fireEvent.pointerDown(viewport, { clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, ctrlKey: true });
  fireEvent.pointerUp(viewport, { clientX: x, clientY: y, button: 0, buttons: 0, pointerId: 1, ctrlKey: true });
}

/** With the rectangle tool on, drags a box of `half` px around a UTM point. */
export function dragBoxAround(container, utm, half = 6, page = TECHNO_PAGE) {
  const { x, y } = screenPointOf(utm, page);
  const overlay = container.querySelector(".box-select");
  fireEvent.pointerDown(overlay, { clientX: x - half, clientY: y - half, button: 0, buttons: 1, pointerId: 1 });
  fireEvent.pointerMove(overlay, { clientX: x + half, clientY: y + half, buttons: 1, pointerId: 1 });
  fireEvent.pointerUp(overlay, { clientX: x + half, clientY: y + half, button: 0, buttons: 0, pointerId: 1 });
}
