// The dashboard figures computed in the browser (components/charts/aggregate.ts
// and format.ts), pinned on a hand-checked weekly series. A change here moves a
// number on the dashboard: compare against the Power BI report before updating.
import { describe, expect, it } from "vitest";
import {
  byMonth,
  metreBuckets,
  plottedRate,
  rateScale,
  rigSeries,
  scaleRate,
} from "../../../src/pages/WeeklyGeos/components/charts/aggregate.js";
import { compactMetres, m0, metres } from "../../../src/pages/WeeklyGeos/components/charts/format.js";

const week = (weekNum, monthNum, monthName, realizedM, extra = {}) => ({
  weekNum, weekLabel: `S${String(weekNum).padStart(2, "0")}`, monthNum, monthName, realizedM, inCampaign: true, ...extra,
});

// Weeks 14-19 of 2026: 14 and 15 in March/April by their Monday, 18 in May.
const POINTS = [
  week(14, 3, "March", 560),
  week(15, 4, "April", 650),
  week(16, 4, "April", 0),
  week(17, 4, "April", 1200.5),
  week(18, 5, "May", 150),
  week(19, 5, "May", 300),
];

const BY_RIG = [
  { weekNum: 14, monthNum: 3, monthName: "March", rig: "R2", realizedM: 150 },
  { weekNum: 14, monthNum: 3, monthName: "March", rig: "R1", realizedM: 410 },
  { weekNum: 15, monthNum: 4, monthName: "April", rig: "R1", realizedM: 200 },
  { weekNum: 17, monthNum: 4, monthName: "April", rig: "R3", realizedM: 1200.5 },
  { weekNum: 18, monthNum: 5, monthName: "May", rig: "R2", realizedM: 150 },
];

describe("byMonth", () => {
  it("sums each month, in calendar order, with a three-letter label", () => {
    const shuffled = [POINTS[4], POINTS[0], POINTS[2], POINTS[5], POINTS[1], POINTS[3]];

    expect(byMonth(shuffled, (p) => p.realizedM)).toEqual([
      { key: 3, label: "Mar", total: 560 },
      { key: 4, label: "Apr", total: 1850.5 },
      { key: 5, label: "May", total: 450 },
    ]);
  });

  it("returns no bars for no weeks", () => {
    expect(byMonth([], (p) => p.realizedM)).toEqual([]);
  });
});

describe("metreBuckets", () => {
  it("gives one bar per month, and the weeks behind each", () => {
    const { buckets, weeksPerBucket } = metreBuckets(POINTS, true);

    expect(buckets.map(({ label, total }) => [label, total])).toEqual([["Mar", 560], ["Apr", 1850.5], ["May", 450]]);
    expect(weeksPerBucket).toEqual([[14], [15, 16, 17], [18, 19]]);
  });

  it("gives one bar per week, labelled S14..., by week", () => {
    const { buckets, weeksPerBucket } = metreBuckets(POINTS, false);

    expect(buckets.map(({ label, total }) => [label, total])).toEqual([
      ["S14", 560], ["S15", 650], ["S16", 0], ["S17", 1200.5], ["S18", 150], ["S19", 300],
    ]);
    expect(weeksPerBucket).toEqual([[14], [15], [16], [17], [18], [19]]);
  });

  it("keeps the bars adding up to the weekly series", () => {
    const total = POINTS.reduce((sum, p) => sum + p.realizedM, 0);

    for (const monthly of [true, false]) {
      expect(metreBuckets(POINTS, monthly).buckets.reduce((sum, b) => sum + b.total, 0)).toBe(total);
    }
  });
});

describe("rigSeries", () => {
  it("stacks rigs in sorted order, per month, with 0 where a rig did not drill", () => {
    const { buckets } = metreBuckets(POINTS, true);

    expect(rigSeries(BY_RIG, buckets, true)).toEqual([
      { rig: "R1", data: [410, 200, 0] },
      { rig: "R2", data: [150, 0, 150] },
      { rig: "R3", data: [0, 1200.5, 0] },
    ]);
  });

  it("stacks rigs per week", () => {
    const { buckets } = metreBuckets(POINTS, false);

    expect(rigSeries(BY_RIG, buckets, false)).toEqual([
      { rig: "R1", data: [410, 200, 0, 0, 0, 0] },
      { rig: "R2", data: [150, 0, 0, 0, 150, 0] },
      { rig: "R3", data: [0, 0, 0, 1200.5, 0, 0] },
    ]);
  });
});

describe("rates", () => {
  it("shows % cored (a 0-1 ratio) as a percentage, and the averages as they come", () => {
    expect(rateScale("pctCored")).toBe(100);
    expect(rateScale("avgDeviationPct")).toBe(1);
    expect(rateScale("avgRecoveryPct")).toBe(1);
  });

  it("rounds two places past the displayed decimals", () => {
    expect(scaleRate(50 / 560, "pctCored", 1)).toBe(8.929);
    expect(scaleRate(1.23456, "avgDeviationPct", 2)).toBe(1.2346);
    expect(scaleRate(85, "avgRecoveryPct", 1)).toBe(85);
  });

  it("keeps a week with nothing to average as a gap, not zero", () => {
    expect(plottedRate(null, "pctCored", 1)).toBeNull();
    expect(plottedRate(0, "pctCored", 1)).toBe(0);
  });
});

describe("formats", () => {
  it("writes donut labels in thousands, trimming zeros", () => {
    expect(compactMetres(2475)).toBe("2.48K");
    expect(compactMetres(99)).toBe("0.1K");
    expect(compactMetres(2000)).toBe("2K");
    expect(compactMetres(0)).toBe("0K");
    expect(compactMetres(undefined)).toBe("–");
  });

  it("writes metres as whole numbers, and a gap as a dash", () => {
    expect(m0(1200.5).replace(/\D/g, "")).toBe("1201");
    expect(m0(1200.5).endsWith(" m")).toBe(true);
    expect(metres(450)).toBe("450");
    expect(m0(undefined)).toBe("–");
    expect(metres(Number.NaN)).toBe("–");
  });
});
