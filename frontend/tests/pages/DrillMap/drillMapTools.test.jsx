// Isolated map interactions run with upload and export enabled.
vi.mock("../../../src/auth/access", () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock("../../../src/auth/actions", () => ({ authorize: vi.fn(async () => true) }));
// Exploration Map tools, laid out like the Techno Map: zoom, reset, measurement,
// area select and export in the toolbar, the Layers panel, the selection
// table and the one floating tooltip.
import { authorize } from "../../../src/auth/actions";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
// The site-feature icons (public/site_features) are covered in tests/services/siteFeatures.test.js;
// none here unless a test sets siteFeatureMock.features.
const siteFeatureMock = vi.hoisted(() => ({ features: [] }));
vi.mock("../../../src/services/siteFeatures/siteFeatures.js", async (importOriginal) => ({ ...(await importOriginal()), loadSiteFeatures: () => Promise.resolve(siteFeatureMock.features) }));
import "fake-indexeddb/auto";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import DrillMap from "../../../src/pages/DrillMap/DrillMap.jsx";
import ToastContainer from "../../../src/components/Toast/ToastContainer.jsx";
import { MAP_UTM_BOUNDS, baseMapLayout } from "../../../src/pages/DrillMap/config/drillMapConfig.js";
import { formatDistance, measureDistance } from "../../../src/shared/map/measurement.js";
import { buildMapSvg, exportFileName } from "../../../src/pages/DrillMap/utils/exportMap.js";
import { convertUtmToMapPosition } from "../../../src/shared/map/projection.js";
import { clearAllMapViews } from "../../../src/state/mapViewStore.js";
import { clearMapData } from "../../../src/state/mapDataStore.js";
import { clearToasts } from "../../../src/components/Toast/toastStore.js";
import { DATASET_IDS, clearCachedDataset } from "../../../src/services/cache/drillholeCache.js";
import { parseSiteFeatures } from "../../../src/services/siteFeatures/siteFeatures.js";
import {
  EXPLORATION_PAGE, clickAt, ctrlClickAt, drawnKinds, drawnMarkerCount, hoverAt, loadMapImages, screenPointOf, selectedRingCount,
} from "../TechnoMap/canvasMap.js";
import { load } from "js-yaml";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const RECORDS = [
  { holeId: "P-1", x: 418000, y: 4894000, holePurpose: "PRODUCT", gt: 0.18 },
  { holeId: "S-1", x: 418500, y: 4894500, holePurpose: "SEDIMENT" },
  { holeId: "R-1", x: 419000, y: 4895000, holePurpose: "DEVELOP", holeStatus: "INPROGRESS" },
];
const VIEWPORT = { width: 1000, height: 700 };
// 300 px at zoom 1: the 1191 x 842 base map is fitted to 700 px high, and spans the UTM bounds.
const THREE_HUNDRED_PX = formatDistance((300 / ((1191 * 700) / 842)) * (MAP_UTM_BOUNDS.maxX - MAP_UTM_BOUNDS.minX));

beforeAll(() => {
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
  await clearCachedDataset(DATASET_IDS.explorationMap);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    ...VIEWPORT, top: 0, left: 0, right: VIEWPORT.width, bottom: VIEWPORT.height, x: 0, y: 0,
  });
  globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify(RECORDS)) }));
});

afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

async function renderLoaded() {
  const result = render(<><DrillMap /><ToastContainer /></>);
  await waitFor(() => expect(screen.getByText(`${RECORDS.length} drillholes`)).toBeTruthy());
  await loadMapImages(result.container);
  expect(drawnMarkerCount(result.container)).toBe(RECORDS.length);

  return result;
}

const viewport = (container) => container.querySelector(".map-viewport");
/** A hole's UTM position by id. */
const utmOf = (holeId) => {
  const { x, y } = RECORDS.find((record) => record.holeId === holeId);

  return { x, y };
};
const press = (target, release, x, y) => {
  fireEvent.pointerDown(target, { button: 0, pointerId: 1, clientX: x, clientY: y });
  fireEvent.pointerUp(release, { button: 0, pointerId: 1, clientX: x, clientY: y });
};
const ends = (container) => container.querySelectorAll(".measurement-layer path").length;
const label = (container) => container.querySelector(".measurement-label")?.textContent;

describe("Exploration Map toolbar", () => {
  it("has zoom, reset, measure, area select and a single export button, in that order, and no upload", async () => {
    const { container } = await renderLoaded();
    const toolbar = container.querySelector(".map-toolbar");
    const names = [...toolbar.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent);

    expect(names).toEqual(["Zoom in", "Zoom out", "Reset", "Measure distance", "Select drillholes by area", "Screenshot map"]);
    expect(screen.queryByRole("button", { name: "Export as SVG" })).toBeNull();
    expect(screen.queryByRole("button", { name: /upload/i })).toBeNull();
  });

  it("keeps the legend card top-left and the Layers panel top-right, with no compass", async () => {
    const { container } = await renderLoaded();
    const side = viewport(container).querySelector(".map-side");

    expect([...side.children].map((child) => child.className.split(" ")[0])).toEqual(["map-layers"]);
    expect(viewport(container).querySelector(":scope > .map-legend")).toBeTruthy();
    expect(container.querySelector(".north-arrow")).toBeNull();
  });

  it("groups the Layers panel into Drillhole Types and Overlays, as on the Techno Map", async () => {
    await renderLoaded();
    const panel = screen.getByRole("complementary", { name: "Layers" });
    const groups = [...panel.querySelectorAll("fieldset")].map((set) => [set.querySelector("legend").textContent, [...set.querySelectorAll("label")].map((label) => label.textContent)]);

    expect(groups).toEqual([["Drillhole Types", ["Producer", "Drillhole", "Drill Rig"]], ["Overlays", ["Deviation line", "Pilot Factory", "Mud Pit"]]]);
  });

  it("camera cancels on a second click, suspends the ruler and removes zoom percentage", async () => {
    const { container } = await renderLoaded();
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
    await renderLoaded();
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
    await renderLoaded();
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

  it("keeps Reset returning to the full map", async () => {
    const { container } = await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(container.querySelector(".map-canvas").style.transform).not.toContain("scale(1)"));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    await waitFor(() => expect(container.querySelector(".map-canvas").style.transform).toBe("translate(0px, 0px) scale(1)"));
  });
});

describe("Exploration Map measurement", () => {
  it("places A, then B with a distance, then starts over", async () => {
    const { container } = await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    press(viewport(container), viewport(container), 200, 300);
    expect(ends(container)).toBe(1);
    press(viewport(container), viewport(container), 500, 300);
    expect(label(container)).toBe(THREE_HUNDRED_PX);
    press(viewport(container), viewport(container), 600, 400);
    expect(ends(container)).toBe(1);
  });

  it("places a point when the press lands on a drillhole marker", async () => {
    const { container } = await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    const at = screenPointOf(utmOf("P-1"), EXPLORATION_PAGE);
    press(viewport(container), viewport(container), at.x, at.y);

    expect(ends(container)).toBe(1);
    expect(container.querySelector(".marker-tooltip")).toBeNull();
    expect(viewport(container).dataset.cursor).toBe("crosshair");
  });

  it("pans on drag without placing a point", async () => {
    const { container } = await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));

    fireEvent.pointerDown(viewport(container), { button: 0, pointerId: 1, clientX: 200, clientY: 300 });
    fireEvent.pointerMove(viewport(container), { button: 0, pointerId: 1, clientX: 260, clientY: 330 });
    fireEvent.pointerUp(viewport(container), { button: 0, pointerId: 1, clientX: 260, clientY: 330 });

    expect(ends(container)).toBe(0);
  });

  describe("on site features and markers", () => {
    const SITES = parseSiteFeatures(load(readFileSync(resolve(import.meta.dirname, "../../../public/site_features/site_features.yaml"), "utf8")));
    const [pilot, mudPit] = SITES;
    beforeEach(() => { localStorage.clear(); siteFeatureMock.features = SITES; });
    afterEach(() => { siteFeatureMock.features = []; });

    const icon = (container, id) => container.querySelector(`[data-site-feature="${id}"]`);
    const centre = (node) => ({ x: parseFloat(node.style.left), y: parseFloat(node.style.top) });
    const distance = (a, b) => formatDistance(measureDistance(a, b));
    async function renderWithSites() {
      const result = await renderLoaded();
      await waitFor(() => expect(icon(result.container, "mud_pit")).toBeTruthy());
      return result;
    }

    it("snaps to the pilot factory and the mud pit, wherever on the icon the press lands", async () => {
      const { container } = await renderWithSites();
      fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));
      const a = centre(icon(container, "pilot_factory"));
      const b = centre(icon(container, "mud_pit"));

      press(icon(container, "pilot_factory"), viewport(container), a.x + 6, a.y - 5);
      expect(ends(container)).toBe(1);
      press(icon(container, "mud_pit"), viewport(container), b.x - 4, b.y + 7);

      expect(label(container)).toBe(distance(pilot.utm, mudPit.utm));
      // No popup opens while measuring.
      expect(container.querySelector(".site-feature-tooltip")).toBeNull();
    });

    it("snaps to a drillhole marker's collar", async () => {
      const { container } = await renderWithSites();
      fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));
      // UTM -> viewport px, from the two icons (the map keeps its aspect ratio).
      const a = centre(icon(container, "pilot_factory"));
      const b = centre(icon(container, "mud_pit"));
      const scale = (b.x - a.x) / (mudPit.utm.x - pilot.utm.x);
      const hole = { x: RECORDS[0].x, y: RECORDS[0].y };
      const at = { x: a.x + (hole.x - pilot.utm.x) * scale, y: a.y - (hole.y - pilot.utm.y) * scale };

      press(icon(container, "pilot_factory"), viewport(container), a.x, a.y);
      press(viewport(container), viewport(container), at.x + 3, at.y - 2);

      expect(label(container)).toBe(distance(pilot.utm, hole));
    });

    it("opens the site popup again, and places no point, once measuring is off", async () => {
      const { container } = await renderWithSites();
      const ruler = screen.getByRole("button", { name: "Measure distance" });
      fireEvent.click(ruler);
      fireEvent.click(ruler);

      fireEvent.click(icon(container, "mud_pit"));

      expect(container.querySelector(".site-feature-tooltip")).toBeTruthy();
      expect(container.querySelector(".measurement-layer")).toBeNull();
    });
  });

  it("clears the measurement and gives markers back their tooltips when switched off", async () => {
    const { container } = await renderLoaded();
    const ruler = screen.getByRole("button", { name: "Measure distance" });
    fireEvent.click(ruler);
    press(viewport(container), viewport(container), 200, 300);

    fireEvent.click(ruler);
    clickAt(container, utmOf("P-1"), EXPLORATION_PAGE);

    expect(container.querySelector(".measurement-layer")).toBeNull();
    expect(viewport(container).dataset.cursor).not.toBe("crosshair");
    expect(container.querySelector(".marker-highlight.is-pinned")).toBeTruthy();
    expect(container.querySelector(".marker-tooltip.is-pinned")).toBeTruthy();
  });
});

describe("Exploration Map export", () => {
  const ASSETS = { baseMap: "data:image/svg+xml;base64,AAAA", rigIcon: "data:image/svg+xml;base64,BBBB" };
  const snapshot = {
    viewport: VIEWPORT,
    view: { scale: 1, translateX: 0, translateY: 0 },
    mapOrigin: { x: 5, y: 0 },
    mapSize: { width: 990, height: 700 },
    drillholes: RECORDS.map((record) => convertUtmToMapPosition(record, MAP_UTM_BOUNDS)),
    measurement: [{ x: 418000, y: 4894000 }, { x: 418300, y: 4894400 }],
    title: "Exploration Map",
    src: "/base-map3.svg",
    bounds: MAP_UTM_BOUNDS,
  };

  it("names files after the page and the local time", () => {
    expect(exportFileName("png", new Date(2026, 9, 21, 9, 5))).toBe("DrillMap_2026-10-21_09-05-00.png");
  });

  it("builds a well-formed SVG with the markers, measurement and title", () => {
    const doc = new DOMParser().parseFromString(buildMapSvg(snapshot, ASSETS, 2), "image/svg+xml");
    const text = [...doc.querySelectorAll("text")].map((node) => node.textContent);

    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.documentElement.getAttribute("width")).toBe("2000");
    expect(doc.querySelectorAll(`image[href='${ASSETS.rigIcon}']`)).toHaveLength(1);
    expect(text).toEqual(expect.arrayContaining(["Exploration Map", "N", "500 m"]));
  });
});

describe("Exploration Map base maps", () => {
  // The choice is remembered in localStorage; every test starts on the default.
  beforeEach(() => localStorage.clear());

  const image = (container) => container.querySelector(".base-map");
  // The centre of every marker the last frame stamped, in drawing order (rings left out).
  const markerPositions = (container) => container.querySelector("canvas.drillhole-layer").__calls
    .filter(([name, sprite]) => name === "drawImage" && !sprite.dataset.sprite.startsWith("ring:"))
    .map(([, , x, y, w, h]) => ({ x: x + w / 2, y: y + h / 2 }));
  const choose = (name) => {
    fireEvent.click(screen.getByRole("button", { name: "Base map" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name }));
  };

  it("lists Redox Map first in the base map menu, selected by default", async () => {
    const { container } = await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Base map" }));
    const items = within(screen.getByRole("menu", { name: "Base map" })).getAllByRole("menuitemradio");

    expect(items.map((item) => item.textContent)).toEqual(["Redox Map", "Geological Map", "White Grid Map"]);
    expect(items.map((item) => item.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    expect(image(container).getAttribute("src")).toBe("/base-map3.svg");
  });

  it("switching to Geological shows its image, re-places the drillholes on its corners, and clears the measurement", async () => {
    const { container } = await renderLoaded();
    const onRedox = markerPositions(container);
    fireEvent.click(screen.getByRole("button", { name: "Measure distance" }));
    press(viewport(container), viewport(container), 400, 300);
    expect(ends(container)).toBe(1);

    choose("Geological Map");

    const geological = baseMapLayout("geological");
    expect(image(container).getAttribute("src")).toBe(geological.imageSrc);
    expect(image(container).getAttribute("src")).not.toBe("/base-map3.svg");
    expect(ends(container)).toBe(0);
    // Both images are 1191 x 842 here, so only the corners move the holes.
    // RECORDS are in drawing order (the rig, R-1, is last); stamps snap to whole px.
    const expected = RECORDS.map((record) => screenPointOf(record, { ...EXPLORATION_PAGE, bounds: geological.bounds }));
    const placed = markerPositions(container);
    expect(placed).toHaveLength(RECORDS.length);
    placed.forEach((point, index) => {
      expect(Math.abs(point.x - expected[index].x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(point.y - expected[index].y)).toBeLessThanOrEqual(0.5);
    });
    expect(placed).not.toEqual(onRedox);
  });

  it("resets the view once the newly chosen image has loaded", async () => {
    const { container } = await renderLoaded();
    const canvas = () => container.querySelector(".map-canvas").style.transform;
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(canvas()).not.toContain("scale(1)"));

    choose("Geological Map");
    expect(canvas()).not.toContain("scale(1)");
    await act(async () => fireEvent.load(image(container)));

    await waitFor(() => expect(canvas()).toBe("translate(0px, 0px) scale(1)"));
  });
});

describe("help", () => {
  const accessibleName = (button) => button.getAttribute("aria-label") ?? button.textContent.trim();

  it("puts a round ? button last in the header, describing every toolbar and header button", async () => {
    const { container } = await renderLoaded();
    const headerButtons = [...container.querySelectorAll(".map-header button")];
    expect(headerButtons.at(-1)).toBe(screen.getByRole("button", { name: "Help" }));

    const labels = [...container.querySelectorAll(".map-controls button, .map-header button")].map(accessibleName);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    const help = screen.getByRole("dialog", { name: "Exploration Map help" });
    const names = [...help.querySelectorAll(".help-dialog__buttons strong")].map((name) => name.textContent);
    expect(names).toEqual(expect.arrayContaining(labels));
  });

  it("describes the Layers panel, area select and selection table, but not the hexagon upload", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    const help = screen.getByRole("dialog", { name: "Exploration Map help" });

    expect(help.textContent).toContain("Select drillholes by area");
    expect(help.textContent).toContain("Layers panel");
    expect(help.textContent).toContain("Selection table");
    expect(help.textContent).not.toContain("hexagon");
  });
});

describe("Exploration Map Layers panel", () => {
  // P-1 is the triangle, S-1 the square, R-1 the rig.
  const drawnShapes = (container) => drawnKinds(container).map((sprite) => sprite.split(":")[0]);

  it("hides producers, drillholes and drill rigs, fades them in the legend, and remembers the choice", async () => {
    const { container } = await renderLoaded();
    const panel = screen.getByRole("complementary", { name: "Layers" });

    expect(within(panel).getAllByRole("checkbox").map((box) => box.closest("label").textContent))
      .toEqual(["Producer", "Drillhole", "Drill Rig", "Deviation line", "Pilot Factory", "Mud Pit"]);

    fireEvent.click(within(panel).getByRole("checkbox", { name: "Producer" }));
    expect(drawnShapes(container)).toEqual(["square", "rig"]);
    const legendRow = within(container.querySelector(".map-legend")).getByText("Producer").closest("li");
    expect(legendRow.className).toContain("is-hidden");

    fireEvent.click(within(panel).getByRole("checkbox", { name: "Drill Rig" }));
    expect(drawnShapes(container)).toEqual(["square"]);
    expect(JSON.parse(localStorage.getItem("exploration-map:filters"))).toMatchObject({ producer: false, rig: false, drillhole: true });

    fireEvent.click(within(panel).getByRole("checkbox", { name: "Deviation line" }));
    expect(within(container.querySelector(".map-legend__features")).getByText("Deviation line").closest("li").className).toContain("is-hidden");
    fireEvent.click(within(panel).getByRole("button", { name: "Hide All" }));
    expect(drawnMarkerCount(container)).toBe(0);
    // GT and Redox are a key only: they stay, never faded.
    expect(container.querySelectorAll(".map-legend__gt li.is-hidden, .map-legend__redox li.is-hidden")).toHaveLength(0);
    fireEvent.click(within(panel).getByRole("button", { name: "Show All" }));
    expect(drawnMarkerCount(container)).toBe(RECORDS.length);
  });

  it("turns the pilot factory and the mud pit on and off independently", async () => {
    localStorage.clear();
    siteFeatureMock.features = parseSiteFeatures(load(readFileSync(resolve(import.meta.dirname, "../../../public/site_features/site_features.yaml"), "utf8")));
    try {
      const { container } = await renderLoaded();
      const panel = screen.getByRole("complementary", { name: "Layers" });
      const icons = () => [...container.querySelectorAll("[data-site-feature]")].map((icon) => icon.getAttribute("data-site-feature"));
      await waitFor(() => expect(icons()).toEqual(["pilot_factory", "mud_pit"]));

      fireEvent.click(within(panel).getByRole("checkbox", { name: "Mud Pit" }));
      expect(icons()).toEqual(["pilot_factory"]);
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Pilot Factory" }));
      expect(icons()).toEqual([]);
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Mud Pit" }));
      expect(icons()).toEqual(["mud_pit"]);
      expect(JSON.parse(localStorage.getItem("exploration-map:filters"))).toMatchObject({ "pilot-factory": false, "mud-pit": true });
      // The Layers panel shows each feature's own icon, in the shared symbol box.
      expect(within(panel).getByRole("checkbox", { name: "Mud Pit" }).closest("label").querySelector(".legend-symbol > img.legend-image").getAttribute("src")).toBe("/mud_pit.svg");
    } finally {
      siteFeatureMock.features = [];
    }
  });
});

describe("Exploration Map area select and table", () => {
  beforeEach(() => localStorage.clear());

  const dragBox = () => {
    const overlay = screen.getByLabelText("Area selection");
    fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(overlay, { pointerId: 1, clientX: 1000, clientY: 700 });
    expect(overlay.closest(".map-viewport").dataset.cursor).toBe("crosshair");
    expect(overlay.querySelector(".box-select__rect").style.width).toBe("1000px");
    fireEvent.pointerUp(overlay, { pointerId: 1, clientX: 1000, clientY: 700 });
  };

  it("selects the shown holes in the box into a table of exploration fields only", async () => {
    const { container } = await renderLoaded();
    fireEvent.click(within(screen.getByRole("complementary", { name: "Layers" })).getByRole("checkbox", { name: "Drill Rig" }));
    fireEvent.click(screen.getByRole("button", { name: "Select drillholes by area" }));
    dragBox();

    const table = screen.getByRole("region", { name: "Selected drillholes" });
    expect(container.querySelector(".map-panel").className).toContain("has-selection");
    const headers = [...table.querySelectorAll("th .selection-table__header span:first-child")].map((node) => node.textContent);
    expect(headers).toEqual(["Hole ID", "Hole Purpose", "Hole Status", "X (m)", "Y (m)", "Z (m)", "Coordinate Type", "Year", "Campaign", "GT", "Max Depth (m)", "Azimuth", "Final Deviation (m)"]);
    // The hidden rig is not picked up.
    expect([...table.querySelectorAll("tbody tr[data-key]")].map((row) => row.querySelector("td:nth-child(2)").textContent).sort()).toEqual(["P-1", "S-1"]);
    expect(selectedRingCount(container)).toBe(2);

    fireEvent.click(within(table).getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("region", { name: "Selected drillholes" })).toBeNull();
  });

  it("exports the table under the Exploration Map's own file name", async () => {
    await renderLoaded();
    URL.createObjectURL = vi.fn(() => "blob:table");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Select drillholes by area" }));
    dragBox();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /CSV/ }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    authorize.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /CSV/ }));
    await Promise.resolve();
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.instances[0].download).toMatch(/^ExplorationMap_selection_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.csv$/);
  });
});

describe("Exploration Map tooltip", () => {
  it("shows one floating tooltip on hover and pins it on click until Esc", async () => {
    const { container } = await renderLoaded();

    const tooltip = hoverAt(container, utmOf("P-1"), EXPLORATION_PAGE);
    expect(tooltip.getAttribute("data-hole")).toBe("P-1");
    expect(tooltip.className).toContain("drillhole-marker--producer");
    expect(tooltip.querySelector("strong").textContent).toBe("P-1");
    expect(tooltip.querySelectorAll(".drillhole-tooltip__fields dt")).toHaveLength(13);
    expect(container.querySelector(".marker-highlight.is-hovered")).toBeTruthy();
    fireEvent.pointerLeave(viewport(container));
    expect(container.querySelector(".marker-tooltip")).toBeNull();

    clickAt(container, utmOf("P-1"), EXPLORATION_PAGE);
    expect(container.querySelector(".marker-tooltip.is-pinned")).toBeTruthy();
    expect(container.querySelector(".marker-highlight.is-pinned")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".marker-tooltip")).toBeNull();
  });

  it("adds a hole to the selection with Ctrl+click", async () => {
    const { container } = await renderLoaded();
    ctrlClickAt(container, utmOf("S-1"), EXPLORATION_PAGE);

    expect(screen.getByRole("region", { name: "Selected drillholes" })).toBeTruthy();
    expect(selectedRingCount(container)).toBe(1);
    expect(container.querySelector(".marker-tooltip")).toBeNull();
  });
});
