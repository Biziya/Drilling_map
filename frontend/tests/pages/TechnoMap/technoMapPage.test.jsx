// Isolated map interactions run with upload and export enabled.
vi.mock("../../../src/auth/access", () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock("../../../src/auth/actions", () => ({ authorize: async () => true }));
// The Techno Map page on a fixed 130-hole dataset: filters, measurement,
// selection, export menu. Loading and errors are covered in mapPages.test.jsx.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
// The site-feature icons (public/site_features) are covered in tests/services/siteFeatures.test.js;
// none here unless a test sets siteFeatureMock.features.
const siteFeatureMock = vi.hoisted(() => ({ features: [] }));
vi.mock("../../../src/services/siteFeatures/siteFeatures.js", async (importOriginal) => ({ ...(await importOriginal()), loadSiteFeatures: () => Promise.resolve(siteFeatureMock.features) }));
import "fake-indexeddb/auto";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import TechnoMap from "../../../src/pages/TechnoMap/TechnoMap.jsx";
import ToastContainer from "../../../src/components/Toast/ToastContainer.jsx";
import { MAP_CONFIG, MAP_UTM_BOUNDS } from "../../../src/pages/TechnoMap/config/technoMapConfig.js";
import { formatDistance, measureDistance } from "../../../src/shared/map/measurement.js";
import { parseSiteFeatures } from "../../../src/services/siteFeatures/siteFeatures.js";
import { load } from "js-yaml";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FILTERS_STORAGE_KEY } from "../../../src/pages/TechnoMap/hooks/useMapFilters.js";
import { clearAllMapViews, readMapView, writeMapView } from "../../../src/state/mapViewStore.js";
import { clearMapData, getMapData } from "../../../src/state/mapDataStore.js";
import { clearToasts } from "../../../src/components/Toast/toastStore.js";
import { DATASET_IDS, clearCachedDataset } from "../../../src/services/cache/drillholeCache.js";
import { DEMO_DRILLHOLES } from "./demoDataset.js";
import { buildXlsx } from "../../../src/pages/TechnoMap/utils/xlsx.js";
import { clickAt, ctrlClickAt, dragBoxAround, drawnKinds, drawnMarkerCount, hoverAt, loadMapImages, selectedRingCount } from "./canvasMap.js";

// The page loads this fixed dataset through its normal backend path.
vi.mock("../../../src/services/api/mapData.js", async (importOriginal) => {
  const actual = await importOriginal();
  const { DEMO_DRILLHOLES } = await import("./demoDataset.js");

  return { ...actual, fetchTechnoMap: vi.fn(() => Promise.resolve(DEMO_DRILLHOLES.map((hole) => ({ ...hole })))) };
});

const VIEWPORT = { width: 1000, height: 700 };
// 300 px at zoom 1: the 1191 x 842 base map is fitted to 700 px high, and spans the UTM bounds.
const THREE_HUNDRED_PX = formatDistance((300 / ((1191 * 700) / 842)) * (MAP_UTM_BOUNDS.maxX - MAP_UTM_BOUNDS.minX));

beforeAll(() => {
  // jsdom has no layout or pointer events; give the map a size and real pointer events.
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.PointerEvent ??= class PointerEvent extends MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  };
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
});

beforeEach(async () => {
  clearAllMapViews();
  clearMapData();
  clearToasts();
  localStorage.clear();
  await clearCachedDataset(DATASET_IDS.technoMap);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    ...VIEWPORT, top: 0, left: 0, right: VIEWPORT.width, bottom: VIEWPORT.height, x: 0, y: 0,
  });
  globalThis.fetch = vi.fn(() => new Promise(() => {}));
});

afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

/** The page with its base map and rig icon loaded, so the canvas draws every marker. */
async function renderPage({ loadImages = true } = {}) {
  const result = render(<><TechnoMap /><ToastContainer /></>);
  await waitFor(() => expect(getMapData("techno-map").records).not.toBeNull());
  if (loadImages) await loadMapImages(result.container);

  return result;
}

const rigCount = (container) => drawnKinds(container).filter((kind) => kind === "rig").length;
const checkbox = (name) => within(screen.getByRole("complementary", { name: "Layers" })).getByRole("checkbox", { name });
// A demo hole that is not being drilled, to point at.
const HOLE = DEMO_DRILLHOLES.find((hole) => hole.holeStatus !== "INPROGRESS");
// Empty map well clear of the demo wellfield: 100 px south of HOLE at zoom 1.
const EMPTY = { x: HOLE.x, y: HOLE.y - (100 * (MAP_UTM_BOUNDS.maxY - MAP_UTM_BOUNDS.minY)) / VIEWPORT.height };

describe("data", () => {
  it("shows the 130 drillholes, 10 of them as rigs", async () => {
    const { container } = await renderPage();

    expect(container.querySelector(".map-header strong").textContent).toBe("130 drillholes");
    expect(drawnMarkerCount(container)).toBe(130);
    expect(rigCount(container)).toBe(10);
  });
});

describe("Layers panel", () => {
  it("lists 13 checked filters in two groups, expanded, with no Hexagons before an upload", async () => {
    await renderPage();
    const panel = screen.getByRole("complementary", { name: "Layers" });

    expect(within(panel).getAllByRole("checkbox")).toHaveLength(13);
    expect(within(panel).queryByRole("checkbox", { name: "Hexagons" })).toBeNull();
    expect(within(screen.getByRole("complementary", { name: "Map legend" })).queryByText("Hexagons")).toBeNull();
    expect(within(panel).getAllByRole("checkbox").every((box) => box.checked)).toBe(true);
    expect(within(panel).getByRole("group", { name: "Drillhole Types" })).toBeTruthy();
    expect(within(panel).getByRole("group", { name: "Overlays" })).toBeTruthy();
    expect(within(panel).getByText("13/13")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /^Layers/ })).toBeTruthy();
  });

  it("colours each type's label like its marker, from technoMap.yaml", async () => {
    await renderPage();
    const labelColour = (name) => checkbox(name).closest("label").querySelector(".map-layers__label").style.color;
    const hex = (colour) => {
      const probe = document.createElement("span");
      probe.style.color = colour;

      return probe.style.color;
    };

    MAP_CONFIG.drillholeTypes.forEach(({ label, color }) => expect(labelColour(label)).toBe(hex(color)));
    expect(labelColour("Deviation line")).toBe(hex(MAP_CONFIG.deviationLine.color));
    expect(labelColour("Drilling in progress")).toBe("");
  });

  it("hides a type's markers and fades it in the legend", async () => {
    const { container } = await renderPage();

    fireEvent.click(checkbox("Water"));

    expect(drawnMarkerCount(container)).toBe(120);
    expect(drawnKinds(container)).not.toContain("water");
    expect([...container.querySelectorAll(".map-legend li.is-hidden")].map((li) => li.textContent)).toEqual(["Water"]);
  });

  it("hides rigs, and only rigs, when Drilling in progress is unchecked", async () => {
    const { container } = await renderPage();

    fireEvent.click(checkbox("Drilling in progress"));

    expect(drawnMarkerCount(container)).toBe(120);
    expect(rigCount(container)).toBe(0);
  });

  it("hides an in-progress producer when Producer is unchecked, instead of showing a plain marker", async () => {
    const { container } = await renderPage();
    const before = rigCount(container);

    fireEvent.click(checkbox("Producer"));

    expect(drawnKinds(container)).not.toContain("producer");
    expect(rigCount(container)).toBe(before - 3);
  });

  it("Hide All hides every layer but keeps the base map, chrome and view; Show All restores them", async () => {
    // Zoomed 3x onto the demo wellfield, so there are markers on screen to hide.
    writeMapView("techno-map", { scale: 3, translateX: -1100, translateY: -750 });
    const { container } = await renderPage();
    const drawn = drawnMarkerCount(container);

    fireEvent.click(screen.getByRole("button", { name: "Hide All" }));

    expect(drawnMarkerCount(container)).toBe(0);
    expect(container.querySelector(".base-map")).toBeTruthy();
    expect(container.querySelector(".map-legend")).toBeTruthy();
    expect(container.querySelector(".map-scale-bar")).toBeTruthy();
    expect(container.querySelector(".map-canvas").style.transform).toBe("translate(-1100px, -750px) scale(3)");
    expect(screen.getByText("0/13")).toBeTruthy();
    expect(container.querySelectorAll(".map-legend li")).toHaveLength(11);

    fireEvent.click(screen.getByRole("button", { name: "Show All" }));

    expect(drawn).toBeGreaterThan(0);
    expect(drawnMarkerCount(container)).toBe(drawn);
  });

  it("collapses and expands without changing the filters", async () => {
    const { container } = await renderPage();
    fireEvent.click(checkbox("Water"));
    const header = screen.getByRole("button", { name: /^Layers/ });

    fireEvent.click(header);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(drawnMarkerCount(container)).toBe(120);

    fireEvent.click(header);
    expect(checkbox("Water").checked).toBe(false);
  });

  it("remembers the filters across remounts and refreshes, under its own key", async () => {
    await renderPage();
    fireEvent.click(checkbox("Monitoring"));
    cleanup();

    expect(JSON.parse(localStorage.getItem(FILTERS_STORAGE_KEY)).monitoring).toBe(false);
    expect(FILTERS_STORAGE_KEY).toBe("techno-map:filters");

    const { container } = await renderPage();
    expect(checkbox("Monitoring").checked).toBe(false);
    expect(drawnMarkerCount(container)).toBe(120);
  });

  it("does not let a double-click in the panel zoom the map", async () => {
    const { container } = await renderPage();

    fireEvent.doubleClick(checkbox("Water"));
    await act(async () => {});

    expect(container.querySelector(".map-canvas").style.transform).toContain("scale(1)");
  });
});

describe("toolbar", () => {
  it("has zoom, upload, reset, measure, area select and a single export button, in that order", async () => {
    await renderPage();

    const ORDER = ["Zoom in", "Zoom out", "Upload hexagons from Excel", "Reset", "Measure distance", "Select drillholes by area", "Screenshot map"];
    ORDER.forEach((name) => {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "Export as SVG" })).toBeNull();
    expect([...document.querySelectorAll(".map-controls button")].map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(ORDER);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Upload opens a window to choose, show and remove the hexagon file; Layers only has the checkbox", async () => {
    const { container } = await renderPage();
    const upload = screen.getByRole("button", { name: "Upload hexagons from Excel" });
    fireEvent.click(upload);
    const dialog = screen.getByRole("dialog", { name: "Hexagons from Excel" });
    expect(upload.getAttribute("aria-expanded")).toBe("true");
    expect(within(dialog).getByText("No file uploaded")).toBeTruthy();

    const rows = [[0, 0], [100, 0], [50, 80]].map(([dx, dy], i) => [`IZO_T${i}`, "Injector", 420000 + dx, 4894000 + dy, "CZO_T"]);
    const bytes = buildXlsx({ name: "Wells", header: ["Name", "Type", "X [m]", "Y [m]", "Associated production cells"], rows });
    const file = new File([bytes], "wells.xlsx");
    file.arrayBuffer ??= () => Promise.resolve(bytes.buffer);
    fireEvent.change(screen.getByTestId("hexagon-file-input"), { target: { files: [file] } });

    await waitFor(() => expect(within(dialog).getByText("wells.xlsx")).toBeTruthy());
    expect(within(dialog).getByText("1 hexagon cell")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Replace file" })).toBeTruthy();
    expect(container.querySelector(".hexagon-layer")?.getAttribute("data-cells")).toBe("1");
    const legends = screen.getByRole("complementary", { name: "Layers" });
    // The upload adds the Hexagons row, checked, to Layers and the legend.
    const hexagonBox = within(legends).getByRole("checkbox", { name: "Hexagons" });
    expect(hexagonBox.checked).toBe(true);
    expect(hexagonBox.closest("label").querySelector(".map-layers__label").style.color).not.toBe("");
    expect(within(legends).getByText("14/14")).toBeTruthy();
    expect(within(screen.getByRole("complementary", { name: "Map legend" })).getByText("Hexagons")).toBeTruthy();
    expect(within(legends).queryByText("wells.xlsx")).toBeNull();
    expect(within(legends).queryByRole("button", { name: /Clear|Remove/ })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove file" }));
    expect(within(dialog).getByText("No file uploaded")).toBeTruthy();
    expect(container.querySelector(".hexagon-layer")).toBeNull();
    expect(within(legends).queryByRole("checkbox", { name: "Hexagons" })).toBeNull();
    expect(within(screen.getByRole("complementary", { name: "Map legend" })).queryByText("Hexagons")).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Hexagons from Excel" })).toBeNull();
    expect(document.activeElement).toBe(upload);
  });

  it("camera cancels on a second click, suspends the ruler and removes zoom percentage", async () => {
    const { container } = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));
    const camera = screen.getByRole("button", { name: "Screenshot map" });
    fireEvent.click(camera);
    expect(screen.getByRole("button", { name: "Measure distance" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Zoom in" }).disabled).toBe(true);
    expect(container.querySelector(".map-controls__level")).toBeNull();
    expect(container.querySelector(".map-scale-bar")).toBeTruthy();
    fireEvent.click(camera);
    expect(screen.queryByLabelText("Screenshot selection")).toBeNull();
    expect(screen.getByRole("button", { name: "Zoom in" }).disabled).toBe(false);
  });

  it("restores map interaction after a selected capture fails", async () => {
    await renderPage();
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Asset unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Screenshot map" }));
    const overlay = screen.getByLabelText("Screenshot selection");
    Object.defineProperties(overlay, { clientWidth: { value: 1000 }, clientHeight: { value: 700 } });
    fireEvent.pointerDown(overlay, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(overlay, { clientX: 400, clientY: 300 });
    expect(screen.getByRole("dialog", { name: "Export Screenshot" })).toBeTruthy();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Export", exact: true }));
    expect(screen.queryByLabelText("Screenshot selection")).toBeNull();
    expect(await screen.findByText("Map export failed.")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Screenshot map" }).disabled).toBe(false));
    expect(screen.getByRole("button", { name: "Zoom in" }).disabled).toBe(false);
  });

  it("offers PNG and SVG through the camera without a standalone SVG button", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Screenshot map" }));
    expect(screen.getByLabelText("Screenshot selection")).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByRole("button", { name: "Export as SVG" })).toBeNull();
    const overlay = screen.getByLabelText("Screenshot selection");
    fireEvent.pointerDown(overlay, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(overlay, { clientX: 400, clientY: 300 });
    expect(screen.getByRole("dialog", { name: "Export Screenshot" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "PNG" }).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "SVG" }));
    expect(screen.getByRole("radio", { name: "SVG" }).checked).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByLabelText("Screenshot selection")).toBeNull();
  });

  it("refuses to export before the base map has loaded", async () => {
    await renderPage({ loadImages: false });

    fireEvent.click(screen.getByRole("button", { name: "Screenshot map" }));
    const overlay = screen.getByLabelText("Screenshot selection");
    fireEvent.pointerDown(overlay, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(overlay, { clientX: 400, clientY: 300 });
    fireEvent.click(screen.getByRole("radio", { name: "SVG" }));
    fireEvent.click(screen.getByRole("button", { name: "Export", exact: true }));

    expect(await screen.findByText("Map export failed: the base map is not loaded.")).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Reset fits all drillholes rather than returning to the full map", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(readMapView("techno-map", null)?.scale).toBeGreaterThan(1));
  });
});

describe("measurement", () => {
  const viewport = (container) => container.querySelector(".map-viewport");
  const click = (container, x, y) => {
    fireEvent.pointerDown(viewport(container), { button: 0, pointerId: 1, clientX: x, clientY: y });
    fireEvent.pointerUp(viewport(container), { button: 0, pointerId: 1, clientX: x, clientY: y });
  };
  const ends = (container) => container.querySelectorAll(".measurement-layer path").length;
  const label = (container) => container.querySelector(".measurement-label")?.textContent;

  async function startMeasuring() {
    const result = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    return result;
  }

  it("places A, then B with a distance, then starts over on the third click", async () => {
    const { container } = await startMeasuring();

    click(container, 200, 300);
    expect(ends(container)).toBe(1);
    expect(label(container)).toBeUndefined();

    click(container, 500, 300);
    expect(ends(container)).toBe(2);
    expect(container.querySelector(".measurement-layer line")).toBeTruthy();
    expect(label(container)).toBe(THREE_HUNDRED_PX);

    click(container, 600, 400);
    expect(ends(container)).toBe(1);
    expect(label(container)).toBeUndefined();
  });

  it("pans on drag without placing a point", async () => {
    const { container } = await startMeasuring();

    fireEvent.pointerDown(viewport(container), { button: 0, pointerId: 1, clientX: 200, clientY: 300 });
    fireEvent.pointerMove(viewport(container), { button: 0, pointerId: 1, clientX: 260, clientY: 330 });
    fireEvent.pointerUp(viewport(container), { button: 0, pointerId: 1, clientX: 260, clientY: 330 });

    expect(ends(container)).toBe(0);
  });

  it("keeps the distance when the map is zoomed and survives Hide All", async () => {
    const { container } = await startMeasuring();
    click(container, 200, 300);
    click(container, 500, 300);

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(container.querySelector(".map-canvas").style.transform).not.toContain("scale(1)"));
    fireEvent.click(screen.getByRole("button", { name: "Hide All" }));

    expect(label(container)).toBe(THREE_HUNDRED_PX);
    expect(ends(container)).toBe(2);
  });

  it("clears everything when the tool is switched off", async () => {
    const { container } = await startMeasuring();
    click(container, 200, 300);
    click(container, 500, 300);

    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    expect(ends(container)).toBe(0);
    expect(label(container)).toBeUndefined();
    click(container, 200, 300);
    expect(ends(container)).toBe(0);
  });

  // Markers are drawn on a canvas that takes no pointer events, so a press on
  // one is a press on the map: it places a point there and opens no tooltip.
  it("places a point when the press lands on a drillhole marker, with no tooltip", async () => {
    const { container } = await startMeasuring();

    expect(hoverAt(container, HOLE)).toBeNull();
    clickAt(container, HOLE);

    expect(ends(container)).toBe(1);
    expect(container.querySelector(".marker-tooltip")).toBeNull();
    expect(viewport(container).dataset.cursor).toBe("crosshair");
  });

  it("leaves markers to their tooltips again once the tool is off", async () => {
    const { container } = await startMeasuring();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    clickAt(container, HOLE);

    expect(viewport(container).dataset.cursor).not.toBe("crosshair");
    expect(container.querySelector(".measurement-layer")).toBeNull();
    const tooltip = container.querySelector(".marker-tooltip");
    expect(tooltip.dataset.hole).toBe(HOLE.holeId);
    expect(tooltip.className).toContain("is-pinned");
  });

  describe("on site features and markers", () => {
    const SITES = parseSiteFeatures(load(readFileSync(resolve(import.meta.dirname, "../../../public/site_features/site_features.yaml"), "utf8")));
    const [pilot, mudPit] = SITES;
    beforeEach(() => { siteFeatureMock.features = SITES; });
    afterEach(() => { siteFeatureMock.features = []; });

    const icon = (container, id) => container.querySelector(`[data-site-feature="${id}"]`);
    const centre = (node) => ({ x: parseFloat(node.style.left), y: parseFloat(node.style.top) });
    const distance = (a, b) => formatDistance(measureDistance(a, b));
    const press = (container, target, { x, y }) => {
      fireEvent.pointerDown(target, { button: 0, pointerId: 1, clientX: x, clientY: y });
      fireEvent.pointerUp(viewport(container), { button: 0, pointerId: 1, clientX: x, clientY: y });
    };
    async function startMeasuringWithSites() {
      const result = await startMeasuring();
      await waitFor(() => expect(icon(result.container, "mud_pit")).toBeTruthy());
      // Zoomed in, so the two sites and the holes are well apart on screen.
      const transform = () => result.container.querySelector(".map-canvas").style.transform;
      for (let step = 0; step < 7; step += 1) {
        const before = transform();
        fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
        await waitFor(() => expect(transform()).not.toBe(before));
      }
      return result;
    }

    it("snaps to the pilot factory and the mud pit, wherever on the icon the press lands", async () => {
      const { container } = await startMeasuringWithSites();
      const a = centre(icon(container, "pilot_factory"));
      const b = centre(icon(container, "mud_pit"));

      press(container, icon(container, "pilot_factory"), { x: a.x + 6, y: a.y - 5 });
      expect(ends(container)).toBe(1);
      press(container, icon(container, "mud_pit"), { x: b.x - 4, y: b.y + 7 });

      expect(label(container)).toBe(distance(pilot.utm, mudPit.utm));
      expect(container.querySelector(".site-feature-tooltip")).toBeNull();
    });

    it("snaps to a drillhole marker's collar", async () => {
      const { container } = await startMeasuringWithSites();
      // A hole well clear of the rigs, which are drawn (and hit) on top of nearby holes.
      const rigs = DEMO_DRILLHOLES.filter((hole) => hole.holeStatus === "INPROGRESS");
      const lone = DEMO_DRILLHOLES.find((hole) => hole.holeStatus !== "INPROGRESS" && rigs.every((rig) => Math.hypot(rig.x - hole.x, rig.y - hole.y) > 500));
      // UTM -> viewport px, from the two icons (the map keeps its aspect ratio).
      const a = centre(icon(container, "pilot_factory"));
      const b = centre(icon(container, "mud_pit"));
      const scale = (b.x - a.x) / (mudPit.utm.x - pilot.utm.x);
      const at = { x: a.x + (lone.x - pilot.utm.x) * scale, y: a.y - (lone.y - pilot.utm.y) * scale };

      press(container, viewport(container), { x: at.x + 2, y: at.y - 2 });
      press(container, icon(container, "pilot_factory"), centre(icon(container, "pilot_factory")));

      expect(label(container)).toBe(distance({ x: lone.x, y: lone.y }, pilot.utm));
    });

    it("opens the site popup again, and places no point, once measuring is off", async () => {
      const { container } = await startMeasuringWithSites();
      fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

      fireEvent.click(icon(container, "mud_pit"));

      expect(container.querySelector(".site-feature-tooltip")).toBeTruthy();
      expect(container.querySelector(".measurement-layer")).toBeNull();
    });
  });

  it("does nothing while the tool is off", async () => {
    const { container } = await renderPage();

    click(container, 200, 300);

    expect(container.querySelector(".measurement-layer")).toBeNull();
  });
});

describe("tooltip", () => {
  it("shows the hovered hole's details, and only that one tooltip", async () => {
    const { container } = await renderPage();
    const tooltip = hoverAt(container, HOLE);

    expect(tooltip.dataset.hole).toBe(HOLE.holeId);
    expect(container.querySelectorAll(".drillhole-tooltip")).toHaveLength(1);
    expect(tooltip.textContent).toContain(HOLE.holeId);
    expect(container.querySelector(".map-viewport").dataset.cursor).toBe("default");
  });

  it("goes when the pointer moves off the marker or leaves the map", async () => {
    const { container } = await renderPage();
    hoverAt(container, HOLE);

    expect(hoverAt(container, EMPTY)).toBeNull();
    hoverAt(container, HOLE);
    fireEvent.pointerLeave(container.querySelector(".map-viewport"));
    expect(container.querySelector(".marker-tooltip")).toBeNull();
  });

  it("stays pinned after a click until a click on empty map", async () => {
    const { container } = await renderPage();
    clickAt(container, HOLE);
    fireEvent.pointerLeave(container.querySelector(".map-viewport"));

    expect(container.querySelector(".marker-tooltip.is-pinned").dataset.hole).toBe(HOLE.holeId);
    clickAt(container, EMPTY);
    expect(container.querySelector(".marker-tooltip")).toBeNull();
  });

  it("keeps the wheel for a pinned tooltip's own scrolling, not for zooming the map", async () => {
    const { container } = await renderPage();
    clickAt(container, HOLE);
    const tooltip = container.querySelector(".marker-tooltip.is-pinned .drillhole-tooltip__fields");
    const before = container.querySelector(".map-canvas").style.transform;

    fireEvent.wheel(tooltip, { deltaY: -100 });
    await act(async () => {});

    expect(container.querySelector(".map-canvas").style.transform).toBe(before);
    expect(container.querySelector(".marker-tooltip.is-pinned")).toBeTruthy();
  });

  it("rings a hovered marker blue, and takes the ring away when the pointer leaves", async () => {
    const { container } = await renderPage();
    const rings = () => [...container.querySelectorAll(".marker-highlight")].map((ring) => ring.className);

    hoverAt(container, HOLE);
    expect(rings()).toEqual(["marker-highlight is-hovered"]);
    fireEvent.pointerLeave(container.querySelector(".map-viewport"));
    expect(rings()).toEqual([]);
  });

  it("turns the ring green when clicked, keeps it green under the pointer, and a second click unpins", async () => {
    const { container } = await renderPage();
    const rings = () => [...container.querySelectorAll(".marker-highlight")].map((ring) => ring.className);

    hoverAt(container, HOLE);
    clickAt(container, HOLE);
    expect(rings()).toEqual(["marker-highlight is-pinned"]);
    hoverAt(container, HOLE);
    expect(rings()).toEqual(["marker-highlight is-pinned"]);
    fireEvent.pointerLeave(container.querySelector(".map-viewport"));
    expect(container.querySelector(".marker-tooltip").dataset.hole).toBe(HOLE.holeId);
    expect(rings()).toEqual(["marker-highlight is-pinned"]);

    hoverAt(container, HOLE);
    clickAt(container, HOLE);
    // Unpinned, and still under the pointer: blue again.
    expect(rings()).toEqual(["marker-highlight is-hovered"]);
  });

  it("keeps one pin: clicking another hole moves it, while hovering a third rings that one blue", async () => {
    const { container } = await renderPage();
    const others = DEMO_DRILLHOLES.filter((hole) => hole.holeStatus !== "INPROGRESS" && Math.abs(hole.x - HOLE.x) > 300);
    const ringFor = (state) => container.querySelector(`.marker-highlight.is-${state}`)?.dataset.key;

    clickAt(container, HOLE);
    clickAt(container, others[0]);
    expect(container.querySelectorAll(".marker-highlight.is-pinned")).toHaveLength(1);
    expect(ringFor("pinned")).toBe(`id:${others[0].id}`);

    hoverAt(container, others[1]);
    expect(ringFor("hovered")).toBe(`id:${others[1].id}`);
    expect(ringFor("pinned")).toBe(`id:${others[0].id}`);
    // The popup follows the pointer; the pin stays.
    expect(container.querySelector(".marker-tooltip").dataset.hole).toBe(others[1].holeId);
  });

  it("neither rings nor pins while measuring, and clears the pin when the ruler turns on", async () => {
    const { container } = await renderPage();
    clickAt(container, HOLE);
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    expect(container.querySelector(".marker-highlight")).toBeNull();
    hoverAt(container, HOLE);
    clickAt(container, HOLE);
    expect(container.querySelector(".marker-highlight, .marker-tooltip")).toBeNull();
    expect(container.querySelectorAll(".measurement-layer path")).toHaveLength(1);
  });

  it("closes when its hole is filtered out", async () => {
    const { container } = await renderPage();
    clickAt(container, HOLE);

    fireEvent.click(screen.getByRole("button", { name: "Hide All" }));

    expect(container.querySelector(".marker-tooltip")).toBeNull();
  });
});

describe("layout", () => {
  it("anchors the legend inside the map, and has no compass", async () => {
    const { container } = await renderPage();

    expect(container.querySelector(".map-viewport .map-legend")).toBeTruthy();
    expect(container.querySelector(".north-arrow")).toBeNull();
  });

  it("shows a camera on the export button", async () => {
    await renderPage();

    expect(screen.getByRole("button", { name: "Screenshot map" }).querySelector('svg[data-icon="camera"]')).toBeTruthy();
  });
});

describe("selection", () => {
  const table = (container) => container.querySelector(".selection-table");
  const tableKeys = (container) => [...container.querySelectorAll(".selection-table tbody tr[data-key]")].map((row) => row.dataset.key);
  const OTHER = DEMO_DRILLHOLES.find((hole) => hole.holeStatus !== "INPROGRESS" && Math.abs(hole.x - HOLE.x) > 300);

  it("Ctrl+click adds a hole with a green ring and a table row; a second Ctrl+click takes it out", async () => {
    const { container } = await renderPage();
    expect(table(container)).toBeNull();

    ctrlClickAt(container, HOLE);
    expect(tableKeys(container)).toEqual([`id:${HOLE.id}`]);
    expect(selectedRingCount(container)).toBe(1);
    // A selection is not a pin.
    expect(container.querySelector(".marker-tooltip.is-pinned")).toBeNull();

    ctrlClickAt(container, OTHER);
    expect(tableKeys(container)).toEqual([`id:${HOLE.id}`, `id:${OTHER.id}`]);

    ctrlClickAt(container, HOLE);
    expect(tableKeys(container)).toEqual([`id:${OTHER.id}`]);
    ctrlClickAt(container, OTHER);
    expect(table(container)).toBeNull();
  });

  it("a plain click still only pins, and Ctrl+click on empty map keeps the selection", async () => {
    const { container } = await renderPage();
    clickAt(container, HOLE);
    expect(table(container)).toBeNull();

    ctrlClickAt(container, OTHER);
    // Far off the map, where no hole can be.
    ctrlClickAt(container, { x: MAP_UTM_BOUNDS.minX - 50000, y: MAP_UTM_BOUNDS.minY - 50000 });
    expect(tableKeys(container)).toEqual([`id:${OTHER.id}`]);
  });

  it("the area tool sits right of the ruler, turns the ruler off, and adds the holes inside a box", async () => {
    const { container } = await renderPage();
    const buttons = [...container.querySelectorAll(".map-controls button")].map((button) => button.getAttribute("aria-label"));
    expect(buttons.indexOf("Select drillholes by area")).toBe(buttons.indexOf("Measure distance") + 1);

    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));
    const tool = screen.getByRole("button", { name: "Select drillholes by area" });
    fireEvent.click(tool);
    expect(tool.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Measure distance" }).getAttribute("aria-pressed")).toBe("false");

    const before = readMapView("techno-map", null);
    dragBoxAround(container, HOLE);
    expect(container.querySelector(".map-viewport").dataset.cursor).toBe("crosshair");
    expect(tableKeys(container)).toContain(`id:${HOLE.id}`);
    // The drag drew a box; it did not pan.
    expect(readMapView("techno-map", null)).toEqual(before);

    // The tool stays on for another box, which adds to the selection.
    const count = () => Number(container.querySelector(".selection-table__count").textContent);
    const first = count();
    dragBoxAround(container, OTHER);
    expect(count()).toBeGreaterThan(first);
    // Only the rows in view are rendered, so look the hole up in the Key filter.
    fireEvent.click(within(table(container)).getByRole("button", { name: /^Key/ }));
    const menu = screen.getByRole("dialog", { name: "Filter Key" });
    fireEvent.change(within(menu).getByRole("searchbox"), { target: { value: OTHER.holeId } });
    expect(within(menu).getByRole("checkbox", { name: new RegExp(`^${OTHER.holeId}`) })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".box-select")).toBeNull();
    expect(tool.getAttribute("aria-pressed")).toBe("false");
  });

  it("a row click pins that hole; × removes it; Clear selection closes the table", async () => {
    const { container } = await renderPage();
    ctrlClickAt(container, HOLE);
    ctrlClickAt(container, OTHER);

    fireEvent.click(container.querySelector(`.selection-table tr[data-key="id:${OTHER.id}"]`));
    expect(container.querySelector(".marker-tooltip.is-pinned").dataset.hole).toBe(OTHER.holeId);

    fireEvent.click(within(table(container)).getByRole("button", { name: `Remove ${HOLE.holeId} from selection` }));
    expect(tableKeys(container)).toEqual([`id:${OTHER.id}`]);

    fireEvent.click(within(table(container)).getByRole("button", { name: "Clear selection" }));
    expect(table(container)).toBeNull();
    expect(selectedRingCount(container)).toBe(0);
  });

  it("filters and sorts rows from a column menu", async () => {
    const { container } = await renderPage();
    ctrlClickAt(container, HOLE);
    ctrlClickAt(container, OTHER);

    fireEvent.click(within(table(container)).getByRole("button", { name: /^Key/ }));
    const menu = screen.getByRole("dialog", { name: "Filter Key" });
    fireEvent.click(within(menu).getByRole("button", { name: "Unselect all" }));
    expect(tableKeys(container)).toEqual([]);
    expect(table(container).textContent).toContain("No selected drillholes match the filters.");

    fireEvent.click(within(menu).getByRole("checkbox", { name: new RegExp(`^${OTHER.holeId}`) }));
    expect(tableKeys(container)).toEqual([`id:${OTHER.id}`]);

    fireEvent.click(within(menu).getByRole("button", { name: "Select all" }));
    expect(tableKeys(container)).toHaveLength(2);

    const ordered = [HOLE, OTHER].sort((a, b) => a.holeId.localeCompare(b.holeId, undefined, { numeric: true }));
    fireEvent.click(within(menu).getByRole("button", { name: "Sort Z → A" }));
    expect(tableKeys(container)).toEqual(ordered.reverse().map((hole) => `id:${hole.id}`));

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Filter Key" })).toBeNull();
  });

  it("offers ascending/descending, not A-Z, on number columns", async () => {
    const { container } = await renderPage();
    ctrlClickAt(container, HOLE);

    fireEvent.click(within(table(container)).getByRole("button", { name: /^X \(m\)/ }));
    const menu = screen.getByRole("dialog", { name: "Filter X (m)" });
    expect(within(menu).getByRole("button", { name: "Sort ascending" })).toBeTruthy();
    expect(within(menu).getByRole("button", { name: "Sort descending" })).toBeTruthy();
  });
});

describe("help", () => {
  const accessibleName = (button) => button.getAttribute("aria-label") ?? button.textContent.trim();

  it("puts a round ? button last in the header", async () => {
    const { container } = await renderPage();
    const headerButtons = [...container.querySelectorAll(".map-header button")];
    expect(headerButtons.at(-1)).toBe(screen.getByRole("button", { name: "Help" }));
  });

  it("describes every toolbar and header button, Ctrl+click, area select and the table filters", async () => {
    const { container } = await renderPage();
    const labels = [...container.querySelectorAll(".map-controls button, .map-header button")].map(accessibleName);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    const help = screen.getByRole("dialog", { name: `${MAP_CONFIG.title} help` });
    const names = [...help.querySelectorAll(".help-dialog__buttons strong")].map((name) => name.textContent);

    expect(names).toEqual(expect.arrayContaining(labels));
    expect([...help.querySelectorAll("kbd")].map((key) => key.textContent)).toEqual(expect.arrayContaining(["Ctrl", "Click", "Esc", "?"]));
    expect(help.textContent).toContain("Select drillholes by area");
    expect(help.textContent).toContain("Selection table");
  });
});

describe("selection table tools", () => {
  const table = (container) => container.querySelector(".selection-table");
  const headers = (container) => [...container.querySelectorAll(".selection-table thead th button")].map((button) => button.textContent);
  const OTHER = DEMO_DRILLHOLES.find((hole) => hole.holeStatus !== "INPROGRESS" && Math.abs(hole.x - HOLE.x) > 300);

  async function withSelection() {
    const result = await renderPage();
    ctrlClickAt(result.container, HOLE);
    ctrlClickAt(result.container, OTHER);

    return result;
  }

  it("hides a column from its menu and brings it back from Columns, remembered across remounts", async () => {
    const { container, unmount } = await withSelection();
    expect(headers(container).some((text) => text.startsWith("License"))).toBe(true);

    fireEvent.click(within(table(container)).getByRole("button", { name: /^License/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Filter License" })).getByRole("button", { name: "Hide column" }));
    expect(headers(container).some((text) => text.startsWith("License"))).toBe(false);
    expect(within(table(container)).getByRole("button", { name: /Columns/ }).textContent).toContain("1 hidden");

    unmount();
    const again = await renderPage();
    ctrlClickAt(again.container, HOLE);
    expect(headers(again.container).some((text) => text.startsWith("License"))).toBe(false);

    fireEvent.click(within(table(again.container)).getByRole("button", { name: /Columns/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Show or hide columns" })).getByRole("checkbox", { name: "License" }));
    expect(headers(again.container).some((text) => text.startsWith("License"))).toBe(true);
  });

  it("exports as Excel or CSV with a timestamped name, and has nothing to export when filters hide every row", async () => {
    const saved = [];
    // jsdom has no object URLs; the download only needs a name and a click.
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { saved.push(this.download); });
    const { container } = await withSelection();

    fireEvent.click(within(table(container)).getByRole("button", { name: /Export/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Excel/ }));
    fireEvent.click(within(table(container)).getByRole("button", { name: /Export/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /CSV/ }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[0]).toMatch(/^TechnoMap_selection_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.xlsx$/);
    expect(saved[1]).toMatch(/\.csv$/);

    fireEvent.click(within(table(container)).getByRole("button", { name: /^Key/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Filter Key" })).getByRole("button", { name: "Unselect all" }));
    expect(within(table(container)).getByRole("button", { name: /Export/ }).disabled).toBe(true);
  });

  it("uses a down arrow in each header and marks filtered columns with a dot", async () => {
    const { container } = await withSelection();
    const keyHeader = within(table(container)).getByRole("button", { name: /^Key/ });
    expect(keyHeader.querySelector(".selection-table__chevron")).toBeTruthy();
    expect(keyHeader.querySelector(".selection-table__dot")).toBeNull();

    fireEvent.click(keyHeader);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Filter Key" })).getByRole("checkbox", { name: new RegExp(`^${OTHER.holeId}`) }));
    expect(keyHeader.querySelector(".selection-table__dot")).toBeTruthy();
  });
});
