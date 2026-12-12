// src/shared/map/hooks/useMapViewport.ts: the options the two maps set
// differently. The Techno Map keeps its view across browser refreshes
// (persist); the Exploration Map keeps it only across page switches.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useMapViewport } from "../../src/shared/map/hooks/useMapViewport.js";
import { clearAllMapViews, readMapView } from "../../src/state/mapViewStore.js";

const SETTINGS = { minZoom: 1, maxZoom: 90, minScaleBarMeters: 5, zoomStep: 0.4, wheelZoomStep: 0.2, deviationMinZoom: 10, fitPadding: 20 };
const BOUNDS = { minX: 0, maxX: 10000, minY: 0, maxY: 7000 };
const KEY = "test-map";

let frames;
beforeEach(() => {
  clearAllMapViews();
  localStorage.clear();
  frames = new Map();
  let frameId = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 1000, height: 700, right: 1000, bottom: 700 });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => frames.delete(id));
});

afterEach(() => {
  cleanup();
  clearAllMapViews();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flushFrame = () => act(() => {
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach((callback) => callback(0));
});

function mount(options = {}) {
  let latest;
  function Viewport() {
    latest = useMapViewport({ settings: SETTINGS, viewKey: KEY, bounds: BOUNDS, dragIgnoreSelector: ".skip", overlaySelector: ".skip", ...options });
    return (
      <div ref={latest.viewportRef} {...latest.viewportHandlers} data-testid="viewport">
        <img alt="map" onLoad={latest.image.onLoad} />
      </div>
    );
  }
  const result = render(<Viewport />);
  const image = result.getByAltText("map");
  Object.defineProperties(image, { naturalWidth: { value: 1000 }, naturalHeight: { value: 700 } });
  fireEvent.load(image);
  flushFrame();

  return { ...result, latest: () => latest, element: result.getByTestId("viewport") };
}

const zoomIn = (viewport) => {
  act(() => viewport.latest().controls.zoomIn());
  flushFrame();
};

/** A press and release without moving: a click on the map. */
const click = (element, init = {}) => {
  fireEvent.pointerDown(element, { clientX: 300, clientY: 200, button: 0, buttons: 1, pointerId: 1, ...init });
  fireEvent.pointerUp(element, { clientX: 300, clientY: 200, button: 0, buttons: 0, pointerId: 1, ...init });
};

describe("view across a page switch", () => {
  it.each([false, true])("comes back after an unmount (persist %s)", (persist) => {
    const first = mount({ persist });
    zoomIn(first);
    const zoomed = first.latest().view;
    first.unmount();

    expect(mount({ persist }).latest().view).toEqual(zoomed);
  });
});

describe("view across a browser refresh", () => {
  // A refresh empties the in-memory view store; only localStorage is left.
  const refresh = (viewport) => {
    viewport.unmount();
    clearAllMapViews();
  };

  it("is restored with persist (the Techno Map)", () => {
    const first = mount({ persist: true });
    zoomIn(first);
    const zoomed = first.latest().view;
    refresh(first);

    expect(JSON.parse(localStorage.getItem(`${KEY}:view`))).toEqual(zoomed);
    expect(mount({ persist: true }).latest().view).toEqual(zoomed);
  });

  it("starts fresh without persist (the Exploration Map), and stores nothing", () => {
    const first = mount();
    zoomIn(first);
    refresh(first);

    expect(localStorage.getItem(`${KEY}:view`)).toBeNull();
    expect(mount().latest().view).toEqual({ scale: SETTINGS.minZoom, translateX: 0, translateY: 0 });
  });

  it("ignores a stored view without persist", () => {
    localStorage.setItem(`${KEY}:view`, JSON.stringify({ scale: 4, translateX: -10, translateY: -20 }));

    expect(mount().latest().view.scale).toBe(SETTINGS.minZoom);
    expect(readMapView(KEY, null)).toEqual({ scale: SETTINGS.minZoom, translateX: 0, translateY: 0 });
  });
});

describe("clicks on the map", () => {
  it("calls onMapTap with the point, flagging Ctrl as additive", () => {
    const onMapTap = vi.fn();
    const { element } = mount({ onMapTap });

    click(element);
    click(element, { ctrlKey: true });

    expect(onMapTap.mock.calls).toEqual([[{ x: 300, y: 200 }, { additive: false }], [{ x: 300, y: 200 }, { additive: true }]]);
  });

  it("does not call onMapTap for a drag", () => {
    const onMapTap = vi.fn();
    const { element } = mount({ onMapTap });

    fireEvent.pointerDown(element, { clientX: 300, clientY: 200, button: 0, buttons: 1, pointerId: 1 });
    fireEvent.pointerMove(element, { clientX: 340, clientY: 230, buttons: 1, pointerId: 1 });
    fireEvent.pointerUp(element, { clientX: 340, clientY: 230, button: 0, buttons: 0, pointerId: 1 });

    expect(onMapTap).not.toHaveBeenCalled();
  });

  it("passes measuring clicks to onMapClick as map ratios, before onMapTap", () => {
    const calls = [];
    const { element } = mount({ onMapClick: (ratio) => calls.push(["click", ratio]), onMapTap: () => calls.push(["tap"]) });

    click(element);

    expect(calls.map(([name]) => name)).toEqual(["click", "tap"]);
    expect(calls[0][1].x).toBeCloseTo(0.3, 6);
    expect(calls[0][1].y).toBeCloseTo(200 / 700, 6);
  });
});

describe("Reset", () => {
  it("restores the initial view without a fitBox", () => {
    const viewport = mount();
    zoomIn(viewport);
    act(() => viewport.latest().controls.reset());
    flushFrame();

    expect(viewport.latest().view).toEqual({ scale: SETTINGS.minZoom, translateX: 0, translateY: 0 });
  });

  it("fits the fitBox into view when there is one", () => {
    const viewport = mount({ fitBox: { minX: 0.4, maxX: 0.5, minY: 0.4, maxY: 0.5 } });
    act(() => viewport.latest().controls.reset());
    flushFrame();

    expect(viewport.latest().view.scale).toBeGreaterThan(SETTINGS.minZoom);
  });
});
