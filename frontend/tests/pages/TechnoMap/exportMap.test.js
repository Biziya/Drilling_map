import { afterEach, describe, expect, it, vi } from "vitest";
import { buildMapSvg, exportFileName, exportMap } from "../../../src/pages/TechnoMap/utils/exportMap.js";
import { ALL_VISIBLE, setAllFilters } from "../../../src/pages/TechnoMap/utils/mapFilters.js";
import { convertUtmToMapPosition } from "../../../src/shared/map/projection.js";
import { MAP_CONFIG, MAP_UTM_BOUNDS } from "../../../src/pages/TechnoMap/config/technoMapConfig.js";
import { DEMO_DRILLHOLES } from "./demoDataset.js";

const ASSETS = { baseMap: "data:image/svg+xml;base64,AAAA", rigIcon: "data:image/svg+xml;base64,BBBB" };
const drillholes = DEMO_DRILLHOLES.map((hole) => convertUtmToMapPosition(hole, MAP_UTM_BOUNDS));

// The whole map in view at scale 1: 990 x 700 map in a 1000 x 700 viewport.
const snapshot = (overrides = {}) => ({
  viewport: { width: 1000, height: 700 },
  view: { scale: 1, translateX: 0, translateY: 0 },
  mapOrigin: { x: 5, y: 0 },
  mapSize: { width: 990, height: 700 },
  drillholes,
  filters: ALL_VISIBLE,
  measurement: [],
  title: "Techno Map",
  ...overrides,
});

const parse = (svg) => new DOMParser().parseFromString(svg, "image/svg+xml");
// Every shape is a white outline with its colour inset: count the outlines.
const markerCount = (doc) => doc.querySelectorAll("image").length - 1 // minus the base map
  + doc.querySelectorAll("circle[fill='#fff']").length
  + doc.querySelectorAll("polygon[fill='#fff']").length;

afterEach(() => vi.restoreAllMocks());

describe("exportFileName", () => {
  it("uses the local date and time", () => {
    const date = new Date(2026, 9, 21, 9, 5);

    expect(exportFileName("png", date)).toBe("TechnoMap_2026-10-21_09-05-00.png");
    expect(exportFileName("svg", date)).toBe("TechnoMap_2026-10-21_09-05-00.svg");
  });
});

describe("buildMapSvg", () => {
  it("is well-formed SVG at the viewport size", () => {
    const doc = parse(buildMapSvg(snapshot(), ASSETS));
    const root = doc.documentElement;

    expect(doc.querySelector("parsererror")).toBeNull();
    expect(root.getAttribute("width")).toBe("1000");
    expect(root.getAttribute("height")).toBe("700");
    expect(root.getAttribute("viewBox")).toBe("0 0 1000 700");
  });

  it("doubles the pixel size for PNG while keeping the aspect ratio", () => {
    const root = parse(buildMapSvg(snapshot(), ASSETS, 2)).documentElement;

    expect(root.getAttribute("width")).toBe("2000");
    expect(root.getAttribute("height")).toBe("1400");
    expect(root.getAttribute("viewBox")).toBe("0 0 1000 700");
  });

  it("embeds the base map under the current pan and zoom", () => {
    const view = { scale: 3, translateX: -1200, translateY: -600 };
    const base = parse(buildMapSvg(snapshot({ view }), ASSETS)).querySelector("image");

    expect(base.getAttribute("href")).toBe(ASSETS.baseMap);
    expect(base.getAttribute("x")).toBe(String(5 - 1200));
    expect(base.getAttribute("width")).toBe(String(990 * 3));
  });

  it("draws every shown drillhole as a vector shape or the rig icon, plus title and scale bar, and no compass", () => {
    const doc = parse(buildMapSvg(snapshot(), ASSETS));
    const text = [...doc.querySelectorAll("text")].map((node) => node.textContent);

    expect(markerCount(doc)).toBe(130);
    expect(doc.querySelectorAll(`image[href='${ASSETS.rigIcon}']`)).toHaveLength(10);
    expect(text).toContain("Techno Map");
    expect(text).not.toContain("N");
    expect(text.some((label) => /\d+ (m|km)$/.test(label))).toBe(true);
  });

  it("respects the filters but always keeps the base map and chrome", () => {
    const doc = parse(buildMapSvg(snapshot({ filters: setAllFilters(false) }), ASSETS));
    const text = [...doc.querySelectorAll("text")].map((node) => node.textContent);

    expect(markerCount(doc)).toBe(0);
    expect(doc.querySelector(`image[href='${ASSETS.baseMap}']`)).toBeTruthy();
    expect(text).not.toContain("TC-001");
    expect(text).toContain("Techno Map");
  });

  // /api/techno-map rows: an unmapped Type, a deviation endpoint.
  it("exports backend records by their category, with the API's deviation endpoint", () => {
    const records = [
      { holeId: "P-1", x: 418200, y: 4894300, holePurpose: "PRODUCT", category: "producer", deviationEndX: 418210, deviationEndY: 4894300 },
      { holeId: "U-1", x: 418250, y: 4894300, holePurpose: "SER", category: null },
    ].map((hole) => convertUtmToMapPosition(hole, MAP_UTM_BOUNDS));
    // Zoomed onto the wellfield, past the deviation zoom.
    const view = { scale: 12, translateX: -5730, translateY: -3900 };
    const doc = parse(buildMapSvg(snapshot({ drillholes: records, view }), ASSETS));

    expect(doc.querySelectorAll("polygon[fill='#fff']")).toHaveLength(1);
    expect(doc.querySelectorAll(`line[stroke='${MAP_CONFIG.deviationLine.color}']`)).toHaveLength(1);
  });

  // The export is the canvas's vector twin: same shapes, sizes and colours.
  it("draws each category's shape in its colour, and rigs above everything", () => {
    const at = { x: 418200, y: 4894300 };
    const records = [
      { holeId: "R", ...at, category: "producer", holeStatus: "INPROGRESS" },
      { holeId: "E", ...at, x: 418220, category: "exploration" },
      { holeId: "P", ...at, x: 418240, category: "producer" },
      { holeId: "I", ...at, x: 418260, category: "injector" },
    ].map((hole) => convertUtmToMapPosition(hole, MAP_UTM_BOUNDS));
    const view = { scale: 12, translateX: -5730, translateY: -3900 };
    const doc = parse(buildMapSvg(snapshot({ drillholes: records, view }), ASSETS));
    const fills = (selector) => [...doc.querySelectorAll(selector)].map((node) => node.getAttribute("fill"));
    const colour = (id) => MAP_CONFIG.drillholeTypes.find((type) => type.id === id).color;

    expect(fills("circle")).toEqual(["#fff", colour("exploration")]);
    expect(fills("polygon").filter((fill) => fill !== "#fff")).toEqual([colour("producer"), colour("injector")]);
    expect(doc.querySelector("circle").getAttribute("r")).toBe(String(MAP_CONFIG.markers.size / 2));
    // The rig is the last marker drawn.
    const markers = [...doc.querySelectorAll("circle, polygon, image")].filter((node) => node.getAttribute("href") !== ASSETS.baseMap);
    expect(markers.at(-1).getAttribute("href")).toBe(ASSETS.rigIcon);
  });

  it("draws deviation lines only past the deviation zoom and with the layer on", () => {
    const deviationLines = (overrides) => parse(buildMapSvg(snapshot(overrides), ASSETS))
      .querySelectorAll(`line[stroke='${MAP_CONFIG.deviationLine.color}']`).length;
    // Zoomed onto the wellfield so every deviated hole is in view.
    const zoomed = { scale: 12, translateX: -5730, translateY: -3900 };

    expect(deviationLines({})).toBe(0);
    expect(deviationLines({ view: zoomed })).toBeGreaterThan(0);
    expect(deviationLines({ view: zoomed, filters: { ...ALL_VISIBLE, "deviation-line": false } })).toBe(0);
  });

  it("draws uploaded hexagons in the hexagon colour while the Hexagons layer is on", () => {
    const hexagons = [{ id: "C1", points: [{ x: 421000, y: 4893600 }, { x: 421040, y: 4893600 }, { x: 421020, y: 4893640 }] }];
    const outlines = (overrides) => parse(buildMapSvg(snapshot({ hexagons, ...overrides }), ASSETS))
      .querySelectorAll(`g[stroke='${MAP_CONFIG.hexagon.color}'] polygon`);

    expect(outlines({})).toHaveLength(1);
    expect(outlines({})[0].getAttribute("points").split(" ")).toHaveLength(3);
    expect(outlines({ filters: { ...ALL_VISIBLE, hexagon: false } })).toHaveLength(0);
    expect(outlines({ hexagons: [] })).toHaveLength(0);
  });

  it("leaves out holes far outside the view", () => {
    const panned = { scale: 1, translateX: 5000, translateY: 0 };

    expect(markerCount(parse(buildMapSvg(snapshot({ view: panned }), ASSETS)))).toBe(0);
  });

  it("includes an active measurement with its distance label", () => {
    const measurement = [{ x: 418000, y: 4894000 }, { x: 418300, y: 4894400 }];
    const doc = parse(buildMapSvg(snapshot({ measurement, filters: setAllFilters(false) }), ASSETS));

    expect(doc.querySelector("line[stroke-dasharray]")).toBeTruthy();
    expect(doc.querySelectorAll(`g[stroke='${MAP_CONFIG.measurement.color}'] path`)).toHaveLength(2);
    expect([...doc.querySelectorAll("text")].map((node) => node.textContent)).toContain("500 m");
  });

  it("escapes the title", () => {
    const svg = buildMapSvg(snapshot({ title: "A & <B>" }), ASSETS);

    expect(parse(svg).querySelector("parsererror")).toBeNull();
    expect(svg).not.toContain("<B>");
  });
});

describe("exportMap", () => {
  // First: assets are cached once loaded, and a failed load is not cached.
  it("fails rather than exporting without the base map", async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 404 }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await expect(exportMap("svg", snapshot())).rejects.toThrow();
    expect(click).not.toHaveBeenCalled();
  });

  it("downloads an SVG named after the current time", async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(["<svg/>"])) }));
    const created = [];
    URL.createObjectURL = vi.fn((blob) => {
      created.push(blob);

      return "blob:export";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function record() {
      click.downloaded = this.download;
    });

    await exportMap("svg", snapshot());

    expect(click).toHaveBeenCalledTimes(1);
    expect(click.downloaded).toMatch(/^TechnoMap_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.svg$/);
    expect(created[0].type).toBe("image/svg+xml");
  });

});
