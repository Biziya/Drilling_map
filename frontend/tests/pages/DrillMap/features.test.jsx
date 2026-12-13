// The Exploration Map's holes as canvas features (utils/features.ts): which
// sprite each hole is stamped with (shape by purpose, colour by GT band),
// where its collar and deviation line go, and the tooltip's fields. What the
// canvas draws per frame is in tests/shared/markerLayer.test.js and the page
// tests (mapPages, drillMapTools).
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MAP_CONFIG, MAP_UTM_BOUNDS, getGtRange } from "../../../src/pages/DrillMap/config/drillMapConfig.js";
import { EXPLORATION_MARKER_STYLE, buildFeatures, shownFeatures } from "../../../src/pages/DrillMap/utils/features.js";
import { setAllFilters } from "../../../src/pages/DrillMap/hooks/useMapFilters.js";
import { createHitIndex, createSpriteSet, drawMarkerLayer, findMarkerAt } from "../../../src/shared/map/markerLayer.js";
import { buildPerfDataset } from "../TechnoMap/perfDataset.js";
import { convertUtmToMapPosition } from "../../../src/shared/map/projection.js";
import { DrillholeFields } from "../../../src/components/MapTooltip/MapTooltip.jsx";
import { EXPLORATION_FIELDS } from "../../../src/pages/DrillMap/utils/explorationFields.js";

afterEach(cleanup);

const HOLE = {
  holeId: "IZO_456_062_47_B_",
  campaign: "ZOOVCH OVOO - 2026",
  holePurpose: "INJECT",
  holeStatus: "VALIDATED",
  gt: 0.3198,
  maxDepth: 160,
  azimuth: 307.67,
  finalDeviation: 1.33,
  x: 421099.5,
  y: 4893548,
  z: 709.74,
  year: 2026,
};

const featuresOf = (records) => buildFeatures(records.map((record) => convertUtmToMapPosition(record, MAP_UTM_BOUNDS)), MAP_UTM_BOUNDS);
const featureOf = (record) => featuresOf([record])[0];
const NO_GT = MAP_CONFIG.uniformMarkerColor;

describe("Exploration Map features", () => {
  describe("sprites", () => {
    it("stamps a producer as a triangle, any other purpose as a square, and an in-progress hole as the rig", () => {
      expect(featureOf({ ...HOLE, holePurpose: "PRODUCT" }).sprite).toBe(`triangle:${getGtRange(0.3198).color}`);
      expect(featureOf({ ...HOLE, holePurpose: "INJECT" }).sprite).toBe(`square:${getGtRange(0.3198).color}`);
      expect(featureOf({ ...HOLE, holePurpose: "SEDIMENT" })).toMatchObject({ kind: "drillhole", sprite: `square:${getGtRange(0.3198).color}` });
      expect(featureOf({ ...HOLE, holeStatus: "INPROGRESS" })).toMatchObject({ kind: "rig", sprite: "rig", isInProgress: true });
    });

    const bands = MAP_CONFIG.gtRanges.map((range) => [range.label, (range.min + range.max) / 2, range.color]);

    it.each(bands)("colours a hole from the %s band", (_label, gt, colour) => {
      expect(featureOf({ ...HOLE, gt }).sprite).toBe(`square:${colour}`);
      expect(featureOf({ ...HOLE, gt, holePurpose: "PRODUCT" }).sprite).toBe(`triangle:${colour}`);
    });

    it("reads a PascalCase GT the same way", () => {
      expect(featureOf({ ...HOLE, gt: undefined, GT: 0.3198 }).sprite).toBe(`square:${getGtRange(0.3198).color}`);
    });

    it("uses the page's no-GT colour when GT is missing or blank, not a low-grade band", () => {
      expect(featureOf({ ...HOLE, gt: null }).sprite).toBe(`square:${NO_GT}`);
      expect(featureOf({ ...HOLE, gt: "  " }).sprite).toBe(`square:${NO_GT}`);
    });

    // One hole can never show both a rig and a shape.
    it("collapses duplicate records into one feature, preferring the rig", () => {
      const features = featuresOf([
        { holeId: "A", x: 418000, y: 4894000, holePurpose: "PRODUCT" },
        { holeId: "A", x: 418000, y: 4894000, holePurpose: "PRODUCT", holeStatus: "INPROGRESS" },
      ]);

      expect(features.map(({ sprite }) => sprite)).toEqual(["rig"]);
    });
  });

  describe("sprite sizes", () => {
    // Shadow room: 3 px each side (shared/map/markerLayer.ts).
    const sizeOf = (sprite, rigIcon = null) => EXPLORATION_MARKER_STYLE.createSprite(sprite, 1, rigIcon)?.size;

    it("draws squares 13 px, triangles 15 px and the rig 32 px, as the DOM markers and the SVG export", () => {
      expect(sizeOf("square:#22c55e")).toBe(13 + 6);
      expect(sizeOf("triangle:#22c55e")).toBe(15 + 6);
      expect(sizeOf("rig", document.createElement("canvas"))).toBe(32 + 6);
    });

    it("waits for the rig icon before drawing the rig", () => {
      expect(sizeOf("rig")).toBeUndefined();
    });

    it("hit-tests a shape 8 px and the rig 16 px from its centre, plus the slop", () => {
      expect(EXPLORATION_MARKER_STYLE.halfSize("square:#22c55e")).toBe(8);
      expect(EXPLORATION_MARKER_STYLE.halfSize("triangle:#22c55e")).toBe(8);
      expect(EXPLORATION_MARKER_STYLE.halfSize("rig")).toBe(16);
      expect(EXPLORATION_MARKER_STYLE.maxHalfSize).toBe(16);
    });
  });

  describe("positions", () => {
    it("puts the collar at the hole's map ratio", () => {
      const projected = convertUtmToMapPosition(HOLE, MAP_UTM_BOUNDS);
      const feature = featureOf(HOLE);

      expect(feature.x).toBe(projected.xPercent / 100);
      expect(feature.y).toBe(projected.yPercent / 100);
    });

    // The API sends these fields PascalCase; an old reader only looked for
    // camelCase, so no line was ever drawn.
    it("gives PascalCase and camelCase deviation fields the same line", () => {
      const pascal = featureOf({ holeId: "A", x: 418000, y: 4894000, Azimuth: 45, FinalDeviation: 25 });
      const camel = featureOf({ holeId: "A", x: 418000, y: 4894000, azimuth: 45, finalDeviation: 25 });

      expect(pascal.end).not.toBeNull();
      expect(pascal.end).toEqual(camel.end);
    });

    it("has no line for a hole with no deviation", () => {
      expect(featureOf({ holeId: "A", x: 418000, y: 4894000 }).end).toBeNull();
      expect(featureOf({ holeId: "B", x: 418500, y: 4894500, Azimuth: 45, FinalDeviation: 0 }).end).toBeNull();
    });

    it("runs an azimuth-90 line due east", () => {
      const feature = featureOf({ holeId: "A", x: 418000, y: 4894000, Azimuth: 90, FinalDeviation: 40 });

      expect(feature.end.x - feature.x).toBeGreaterThan(0);
      expect(Math.abs(feature.end.y - feature.y)).toBeLessThan(1e-6);
    });
  });

  // The tooltip names the hole by its role (MapTooltip's label).
  it("labels each kind from this page's config", () => {
    expect(MAP_CONFIG.markerLabels).toEqual({
      rig: "Rig", producer: "Producer drillhole", injector: "Injector drillhole", drillhole: "Drillhole",
    });
  });
});

// Match Techno's generous CPU limits on the stub canvas. Browser timings
// include paint and frame scheduling and are measured separately.
describe("Exploration Map with 5,000 holes", () => {
  const records = buildPerfDataset().map((row) => convertUtmToMapPosition(row, MAP_UTM_BOUNDS));
  const transform = { x: 0, y: 0, width: 1000, height: 700 };

  it("builds the dataset once and excludes hidden producers from hover", () => {
    const start = performance.now();
    const features = buildFeatures(records, MAP_UTM_BOUNDS);
    const built = performance.now();
    const shown = shownFeatures(features, { ...setAllFilters(true), producer: false });
    const index = createHitIndex(shown, EXPLORATION_MARKER_STYLE);
    const indexed = performance.now();

    expect(features).toHaveLength(5000);
    expect(shown.length).toBeLessThan(features.length);
    expect(shown).toEqual(features.filter(({ kind }) => kind !== "producer"));
    expect(built - start).toBeLessThan(500);
    expect(indexed - built).toBeLessThan(100);

    const sample = shown.slice(0, 1000);
    expect(sample).toHaveLength(1000);
    const hover = performance.now();
    const hits = sample.map(({ x, y }) =>
      findMarkerAt(index, { x: x * transform.width, y: y * transform.height }, transform));
    expect(performance.now() - hover).toBeLessThan(150);
    expect(hits.map((hit) => hit?.key)).toEqual(sample.map(({ key }) => key));
  });

  it("draws every marker and deviation after Show All", () => {
    const features = shownFeatures(buildFeatures(records, MAP_UTM_BOUNDS), setAllFilters(true));
    const canvas = document.createElement("canvas");
    const sprites = createSpriteSet(1, document.createElement("canvas"), EXPLORATION_MARKER_STYLE);
    const context = canvas.getContext("2d");
    const start = performance.now();
    const drawn = drawMarkerLayer(context, { features, transform, viewport: transform, deviationVisible: true, sprites });

    expect(performance.now() - start).toBeLessThan(150);
    expect(drawn.markers).toBe(5000);
    expect(drawn.lines).toBeGreaterThan(1000);
    expect(drawn.lines).toBe(features.filter(({ end }) => end).length);
  });
});

describe("Exploration tooltip fields", () => {
  const rows = (overrides = {}) => {
    const { container } = render(<DrillholeFields title="T" fields={EXPLORATION_FIELDS} drillhole={{ ...HOLE, ...overrides }} />);
    const entries = [...container.querySelectorAll(".drillhole-tooltip__fields > div")]
      .map((row) => [row.querySelector("dt").textContent, row.querySelector("dd").textContent]);
    cleanup();

    return Object.fromEntries(entries);
  };

  it("lists only the exploration API fields, in order", () => {
    expect(EXPLORATION_FIELDS.map(({ label }) => label)).toEqual([
      "Hole ID", "Hole Purpose", "Hole Status", "X (m)", "Y (m)", "Z (m)", "Coordinate Type",
      "Year", "Campaign", "GT", "Max Depth (m)", "Azimuth", "Final Deviation (m)",
    ]);
  });

  it("shows every value, PascalCase or camelCase", () => {
    const shown = rows({ holeStatus: undefined, HoleStatus: "VALIDATED", CoordinateType: "Surveyed" });

    expect(shown["Hole ID"]).toBe("IZO_456_062_47_B_");
    expect(shown["Hole Purpose"]).toBe("INJECT");
    expect(shown["Hole Status"]).toBe("VALIDATED");
    expect(shown["X (m)"]).toBe("421,099.50");
    expect(shown["Y (m)"]).toBe("4,893,548.00");
    expect(shown["Z (m)"]).toBe("709.74");
    expect(shown["Coordinate Type"]).toBe("Surveyed");
    expect(shown.Year).toBe("2026");
    expect(shown.Campaign).toBe("ZOOVCH OVOO - 2026");
    expect(shown.GT).toBe("0.3198");
    expect(shown["Max Depth (m)"]).toBe("160.00");
    expect(shown.Azimuth).toBe("307.67");
    expect(shown["Final Deviation (m)"]).toBe("1.33");
  });

  it("shows a dash rather than a zero for a missing reading", () => {
    const shown = rows({ azimuth: null, finalDeviation: null, holeStatus: null });

    expect(shown.Azimuth).toBe("—");
    expect(shown["Final Deviation (m)"]).toBe("—");
    expect(shown["Hole Status"]).toBe("—");
  });
});
