import { describe, expect, it } from "vitest";
import { MAP_CONFIG, MAP_UTM_BOUNDS } from "../../../src/pages/TechnoMap/config/technoMapConfig.js";
import { convertUtmToMapPosition } from "../../../src/shared/map/projection.js";
import { mapRatioToViewport } from "../../../src/shared/map/geometry.js";
import { ALL_VISIBLE, selectShownFeatures, setAllFilters } from "../../../src/pages/TechnoMap/utils/mapFilters.js";
import {
  createHitIndex as createLayerHitIndex,
  createSpriteSet as createLayerSpriteSet,
  drawMarkerLayer,
  findMarkerAt,
  findMarkersInRect,
  screenTransform,
} from "../../../src/shared/map/markerLayer.js";
import { buildMarkerFeatures, markerHalfSize, TECHNO_MARKER_STYLE } from "../../../src/pages/TechnoMap/utils/markerLayer.js";

const createHitIndex = (features) => createLayerHitIndex(features, TECHNO_MARKER_STYLE);
const createSpriteSet = (pixelRatio, rigIcon) => createLayerSpriteSet(pixelRatio, rigIcon, TECHNO_MARKER_STYLE);
import { asBackendRecord } from "./backendRecord.js";
import { buildPerfDataset } from "./perfDataset.js";

const project = (records) => records.map((record) => convertUtmToMapPosition(asBackendRecord(record), MAP_UTM_BOUNDS));
const FIT = { x: 0, y: 0, width: 1000, height: 700 };
const screenOf = ({ x, y }, t = FIT) => ({ x: t.x + x * t.width, y: t.y + y * t.height });
// Metres per pixel across FIT. Spacing is set in pixels through this, so the
// tests hold whatever UTM extent the default base map has.
const METRES_PER_PX = (MAP_UTM_BOUNDS.maxX - MAP_UTM_BOUNDS.minX) / FIT.width;

describe("buildMarkerFeatures", () => {
  it("works out type, kind and position once, and leaves out holes with no category", () => {
    const features = buildMarkerFeatures(project([
      { holeId: "P", x: 418000, y: 4894000, holePurpose: "PRODUCT" },
      { holeId: "R", x: 418100, y: 4894000, holePurpose: "INJECT", holeStatus: "INPROGRESS" },
      { holeId: "U", x: 418200, y: 4894000, holePurpose: "SER" },
    ]), MAP_UTM_BOUNDS);

    expect(features.map(({ type, kind, isInProgress }) => [type, kind, isInProgress])).toEqual([
      ["producer", "producer", false],
      ["injector", "rig", true],
    ]);
    expect(features[0].x).toBeCloseTo(features[0].drillhole.xPercent / 100);
  });

  it("keeps the exaggerated deviation endpoint as a map ratio", () => {
    const [feature] = buildMarkerFeatures(project([{ holeId: "D", x: 418000, y: 4894000, holePurpose: "PRODUCT", azimuth: 90, finalDeviation: 10 }]), MAP_UTM_BOUNDS);
    const end = convertUtmToMapPosition({ x: 418000 + 10 * MAP_CONFIG.deviationExaggeration, y: 4894000 }, MAP_UTM_BOUNDS);

    expect(feature.end.x).toBeCloseTo(end.xPercent / 100);
    expect(feature.end.y).toBeCloseTo(end.yPercent / 100);
  });
});

describe("screenTransform", () => {
  it("places a point exactly where mapRatioToViewport does", () => {
    const view = { scale: 7.3, translateX: -1234.5, translateY: 456.25 };
    const origin = { x: 12, y: 0 };
    const mapSize = { width: 990, height: 700 };
    const t = screenTransform(view, origin, mapSize);

    for (const ratio of [{ x: 0, y: 0 }, { x: 0.37, y: 0.81 }, { x: 1, y: 1 }]) {
      const expected = mapRatioToViewport(ratio, view, origin, mapSize);
      expect(screenOf(ratio, t).x).toBeCloseTo(expected.x, 9);
      expect(screenOf(ratio, t).y).toBeCloseTo(expected.y, 9);
    }
  });
});

describe("findMarkerAt", () => {
  const features = buildMarkerFeatures(project([
    { holeId: "A", x: 418000, y: 4894000, holePurpose: "PRODUCT" },
    // 14 px to the right: the hit areas overlap, but each centre is nearer its own marker.
    { holeId: "B", x: 418000 + 14 * METRES_PER_PX, y: 4894000, holePurpose: "INJECT" },
  ]), MAP_UTM_BOUNDS);
  const index = createHitIndex(features);
  const [a, b] = features.map((feature) => screenOf(feature));

  it("finds the marker under the pointer", () => {
    expect(findMarkerAt(index, a, FIT)?.drillhole.holeId).toBe("A");
    expect(findMarkerAt(index, { x: a.x + markerHalfSize("producer"), y: a.y }, FIT)?.drillhole.holeId).toBe("A");
  });

  it("picks the nearer of two overlapping markers", () => {
    expect(findMarkerAt(index, { x: b.x - 1, y: b.y }, FIT)?.drillhole.holeId).toBe("B");
  });

  it("finds nothing beside a marker", () => {
    expect(findMarkerAt(index, { x: a.x, y: a.y + 30 }, FIT)).toBeNull();
    expect(findMarkerAt(index, { x: -500, y: -500 }, FIT)).toBeNull();
  });

  it("prefers a rig drawn on top of a marker at the same spot", () => {
    const stacked = buildMarkerFeatures(project([
      { holeId: "M", x: 418000, y: 4894000, holePurpose: "PRODUCT" },
      { holeId: "R", x: 418000, y: 4894000, holePurpose: "INJECT", holeStatus: "INPROGRESS" },
    ]), MAP_UTM_BOUNDS);

    expect(findMarkerAt(createHitIndex(stacked), screenOf(stacked[0]), FIT)?.drillhole.holeId).toBe("R");
  });

  it("reaches the whole of a rig's larger icon", () => {
    const [rig] = buildMarkerFeatures(project([{ holeId: "R", x: 418000, y: 4894000, holePurpose: "INJECT", holeStatus: "INPROGRESS" }]), MAP_UTM_BOUNDS);
    const at = screenOf(rig);

    expect(findMarkerAt(createHitIndex([rig]), { x: at.x + 15, y: at.y - 15 }, FIT)).toBe(rig);
  });

  it("only finds what the index holds, i.e. what the filters show", () => {
    expect(findMarkerAt(createHitIndex(selectShownFeatures(features, setAllFilters(false))), a, FIT)).toBeNull();
  });

  it("follows the view: the same marker under the pointer after zooming", () => {
    const zoomed = { x: -9000, y: -6000, width: 20000, height: 14000 };

    expect(findMarkerAt(index, screenOf(features[0], zoomed), zoomed)?.drillhole.holeId).toBe("A");
  });
});

describe("findMarkersInRect", () => {
  const features = buildMarkerFeatures(project([
    { holeId: "A", x: 418000, y: 4894000, holePurpose: "PRODUCT" },
    { holeId: "B", x: 418150, y: 4894000, holePurpose: "INJECT" },
    { holeId: "C", x: 419500, y: 4895500, holePurpose: "PRODUCT" },
  ]), MAP_UTM_BOUNDS);
  const [a, b, c] = features.map((feature) => screenOf(feature));
  const box = (p, q) => ({ x: Math.min(p.x, q.x) - 1, y: Math.min(p.y, q.y) - 1, width: Math.abs(q.x - p.x) + 2, height: Math.abs(q.y - p.y) + 2 });

  it("returns every collar inside the rectangle, in feature order", () => {
    expect(findMarkersInRect(features, box(a, b), FIT).map((f) => f.drillhole.holeId)).toEqual(["A", "B"]);
    expect(findMarkersInRect(features, box(c, c), FIT).map((f) => f.drillhole.holeId)).toEqual(["C"]);
  });

  it("finds nothing in an empty area or before the map is measured", () => {
    expect(findMarkersInRect(features, { x: -50, y: -50, width: 10, height: 10 }, FIT)).toEqual([]);
    expect(findMarkersInRect(features, box(a, c), { ...FIT, width: 0 })).toEqual([]);
  });
});

// Regression guard for the 5,000-hole target, on the stub context: generous
// limits, far above what a desktop takes, that only a return to per-frame or
// per-pointer O(n^2) work would break.
describe("5,000 drillholes", () => {
  const records = buildPerfDataset(5000).map((record) => convertUtmToMapPosition(record, MAP_UTM_BOUNDS));
  const time = (work) => {
    const start = performance.now();
    const result = work();

    return { result, ms: performance.now() - start };
  };

  it("prepares, filters and indexes the dataset quickly", () => {
    const { result: features, ms: build } = time(() => buildMarkerFeatures(records, MAP_UTM_BOUNDS));
    const { result: shown, ms: filter } = time(() => selectShownFeatures(features, { ...ALL_VISIBLE, producer: false }));
    const { ms: index } = time(() => createHitIndex(shown));

    expect(features.length).toBeGreaterThan(4800);
    expect(shown.length).toBeLessThan(features.length);
    expect(build).toBeLessThan(500);
    expect(filter + index).toBeLessThan(100);
  });

  it("draws a frame and answers a thousand pointer moves quickly", () => {
    const features = buildMarkerFeatures(records, MAP_UTM_BOUNDS);
    const canvas = document.createElement("canvas");
    const sprites = createSpriteSet(1, canvas);
    const index = createHitIndex(features);
    const { result: drawn, ms: draw } = time(() => drawMarkerLayer(canvas.getContext("2d"), {
      features, transform: FIT, viewport: { width: 1000, height: 700 }, deviationVisible: true, sprites,
    }));
    const { ms: hover } = time(() => {
      for (let i = 0; i < 1000; i += 1) findMarkerAt(index, { x: (i * 37) % 1000, y: (i * 53) % 700 }, FIT);
    });

    expect(drawn.markers).toBe(features.length);
    expect(drawn.lines).toBeGreaterThan(1000);
    expect(draw).toBeLessThan(150);
    expect(hover).toBeLessThan(150);
  });
});

describe("selection rings", () => {
  const records = buildPerfDataset(5000).map((record) => convertUtmToMapPosition(record, MAP_UTM_BOUNDS));
  const features = buildMarkerFeatures(records, MAP_UTM_BOUNDS);
  const viewport = { width: 1000, height: 700 };
  const ringsDrawn = (canvas) => canvas.__calls
    .filter(([name, image]) => name === "drawImage" && image.dataset.sprite.startsWith("ring:"));

  it("rings every selected, shown marker under the markers, and nothing else", () => {
    const canvas = document.createElement("canvas");
    const selected = new Set([features[0].key, features[1].key, "id:not-shown"]);
    const drawn = drawMarkerLayer(canvas.getContext("2d"), {
      features, transform: FIT, viewport, deviationVisible: false, sprites: createSpriteSet(1, canvas), selected,
    });

    expect(drawn.rings).toBe(2);
    expect(ringsDrawn(canvas)).toHaveLength(2);
    // Rings come before the first marker, so markers sit on top of them.
    const firstMarker = canvas.__calls.findIndex(([name, image]) => name === "drawImage" && !image.dataset.sprite.startsWith("ring:"));
    const lastRing = canvas.__calls.findLastIndex(([name, image]) => name === "drawImage" && image.dataset.sprite.startsWith("ring:"));
    expect(lastRing).toBeLessThan(firstMarker);
  });

  it("skips rings off screen, like markers", () => {
    const canvas = document.createElement("canvas");
    const zoomed = { x: -40000, y: -40000, width: 100000, height: 70000 };
    const drawn = drawMarkerLayer(canvas.getContext("2d"), {
      features, transform: zoomed, viewport, deviationVisible: false, sprites: createSpriteSet(1, canvas),
      selected: new Set(features.map((feature) => feature.key)),
    });

    expect(drawn.rings).toBe(drawn.markers);
    expect(drawn.rings).toBeLessThan(features.length);
  });

  it("draws a frame with all 5,000 selected quickly", () => {
    const canvas = document.createElement("canvas");
    const selected = new Set(features.map((feature) => feature.key));
    const start = performance.now();
    const drawn = drawMarkerLayer(canvas.getContext("2d"), {
      features, transform: FIT, viewport, deviationVisible: true, sprites: createSpriteSet(1, canvas), selected,
    });

    expect(drawn.rings).toBe(features.length);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
