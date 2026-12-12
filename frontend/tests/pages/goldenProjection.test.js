// Golden positions: where known UTM points land on every base map of both
// maps, as map ratios and as viewport pixels. The expected values were
// recorded from the code as it was before the DrillMap/TechnoMap merge, and
// must never change. If one moves, a hole has moved on screen: fix the code,
// do not update the snapshot.
//
// Pixels are rounded to 1e-6 px, far below anything a screen can show, so
// only floating-point noise is ignored.
import { describe, expect, it } from "vitest";
import * as drillConfig from "../../src/pages/DrillMap/config/drillMapConfig.js";
import * as technoConfig from "../../src/pages/TechnoMap/config/technoMapConfig.js";
import * as drillCoordinates from "../../src/pages/DrillMap/utils/coordinates.js";
import * as technoCoordinates from "../../src/pages/TechnoMap/utils/coordinates.js";
import * as drillGeometry from "../../src/pages/DrillMap/utils/geometry.js";
import * as technoGeometry from "../../src/pages/TechnoMap/utils/geometry.js";
import { screenTransform } from "../../src/pages/TechnoMap/utils/markerLayer.js";
import { asBackendRecord } from "./TechnoMap/backendRecord.js";

// Natural sizes of the images in frontend/public (their SVG viewBox).
const IMAGE_SIZE = {
  "/base-map.svg": { width: 842, height: 595 },
  "/base-map3.svg": { width: 1191, height: 842 },
};
const VIEWPORT = { width: 1600, height: 1000 };
const VIEWS = {
  fitted: { scale: 1, translateX: 0, translateY: 0 },
  zoomed: { scale: 6, translateX: -4200, translateY: -2600 },
};

// Inside the wellfield, its north-east, and a deviated hole (azimuth 45°,
// 12 m final deviation) whose exaggerated line end is checked too.
const POINTS = {
  wellfield: { x: 418000, y: 4894000 },
  northEast: { x: 422350.5, y: 4897420.25 },
};
const DEVIATED = { holeId: "DEV-1", x: 417250, y: 4893100, azimuth: 45, finalDeviation: 12, holePurpose: "PRODUCT" };

const round = (value) => Math.round(value * 1e6) / 1e6;
const roundPoint = ({ x, y }) => ({ x: round(x), y: round(y) });

const MAPS = [
  ["Exploration Map", drillConfig, drillCoordinates, drillGeometry, (hole) => hole],
  ["Techno Map", technoConfig, technoCoordinates, technoGeometry, asBackendRecord],
];

/** Every number that decides where a hole is drawn, for one base map. */
function placements(config, coordinates, geometry, toApi, baseMapId) {
  const { bounds, imageSrc } = config.baseMapLayout(baseMapId);
  const rendered = geometry.computeRenderedMapSize(IMAGE_SIZE[imageSrc], VIEWPORT);
  const mapSize = geometry.measuredMapSize(rendered);
  const origin = geometry.computeMapOrigin(VIEWPORT, rendered);
  const endpoint = coordinates.calculateDeviationEndpoint(toApi(DEVIATED));

  const pixels = Object.fromEntries(Object.entries(VIEWS).map(([name, view]) => [
    name,
    Object.fromEntries(Object.entries({ ...POINTS, deviationEnd: endpoint }).map(([label, utm]) => [
      label,
      roundPoint(geometry.mapRatioToViewport(coordinates.utmToMapRatio(utm, bounds), view, origin, mapSize)),
    ])),
  ]));

  return {
    imageSrc,
    bounds,
    mapSize,
    origin: roundPoint(origin),
    ratios: Object.fromEntries(Object.entries(POINTS).map(([label, utm]) => [label, roundPoint(coordinates.utmToMapRatio(utm, bounds))])),
    deviationEnd: roundPoint(endpoint),
    pixels,
  };
}

describe.each(MAPS)("%s golden positions", (_name, config, coordinates, geometry, toApi) => {
  const ids = config.MAP_CONFIG.baseMap.options.map(({ id }) => id);

  it("offers the expected base maps, with the expected default", () => {
    expect({ ids, default: config.MAP_CONFIG.baseMap.default }).toMatchSnapshot();
  });

  it.each(ids)("places holes on the %s base map exactly as before", (id) => {
    expect(placements(config, coordinates, geometry, toApi, id)).toMatchSnapshot();
  });

  it("projects a record to the same ratio as utmToMapRatio, on the default base map", () => {
    const record = coordinates.convertUtmToMapPosition(POINTS.wellfield);
    const ratio = coordinates.utmToMapRatio(POINTS.wellfield, config.MAP_UTM_BOUNDS);

    expect(record.xPercent / 100).toBeCloseTo(ratio.x, 12);
    expect(record.yPercent / 100).toBeCloseTo(ratio.y, 12);
  });
});

describe("both maps", () => {
  it("place the same hole on the same pixel of the geological and white grid maps", () => {
    for (const id of ["geological", "white-grid"]) {
      const drill = placements(drillConfig, drillCoordinates, drillGeometry, (hole) => hole, id);
      const techno = placements(technoConfig, technoCoordinates, technoGeometry, asBackendRecord, id);

      expect(techno.bounds).toEqual(drill.bounds);
      expect(techno.ratios).toEqual(drill.ratios);
      expect(techno.pixels.fitted.wellfield).toEqual(drill.pixels.fitted.wellfield);
      expect(techno.pixels.zoomed.northEast).toEqual(drill.pixels.zoomed.northEast);
    }
  });

  it("draw the deviation line to the same end, whether computed here or by the backend", () => {
    const drill = drillCoordinates.calculateDeviationEndpoint(DEVIATED);
    const techno = technoCoordinates.calculateDeviationEndpoint(asBackendRecord(DEVIATED));

    expect(techno.x).toBeCloseTo(drill.x, 9);
    expect(techno.y).toBeCloseTo(drill.y, 9);
  });

  it("put a Techno Map canvas marker exactly where the DOM placement would", () => {
    const { imageSrc, bounds } = technoConfig.baseMapLayout("geological");
    const rendered = technoGeometry.computeRenderedMapSize(IMAGE_SIZE[imageSrc], VIEWPORT);
    const mapSize = technoGeometry.measuredMapSize(rendered);
    const origin = technoGeometry.computeMapOrigin(VIEWPORT, rendered);
    const ratio = technoCoordinates.utmToMapRatio(POINTS.wellfield, bounds);

    for (const view of Object.values(VIEWS)) {
      const t = screenTransform(view, origin, mapSize);
      const dom = drillGeometry.mapRatioToViewport(ratio, view, origin, mapSize);

      expect(t.x + ratio.x * t.width).toBeCloseTo(dom.x, 6);
      expect(t.y + ratio.y * t.height).toBeCloseTo(dom.y, 6);
    }
  });
});
