// The dashboard figures computed in the browser, from the API's weekly
// series. Pure functions, pinned by tests/pages/WeeklyGeos/aggregate.test.js:
// the totals the backend sends are only regrouped and scaled here, never
// re-derived, so the bars add up to the same metres as the weekly series.

import type { WeeklyByRig, WeeklyPoint } from '../../types/drilling';

/** One bar of the drilled-metres chart: a month or a week. */
export interface MetreBucket {
  /** Month number (1-12) or week number. */
  key: number;
  label: string;
  total: number;
}

/**
 * Collapses the weekly series into months. Months are kept in calendar
 * order and only those touched by the campaign appear, so a 32-week
 * campaign yields eight bars rather than thirty-two.
 */
export function byMonth<T extends { monthNum: number; monthName: string }>(
  rows: T[],
  value: (row: T) => number,
): MetreBucket[] {
  const buckets = new Map<number, { name: string; total: number }>();

  for (const row of rows) {
    const bucket = buckets.get(row.monthNum)
      ?? { name: row.monthName, total: 0 };
    bucket.total += value(row);
    buckets.set(row.monthNum, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([monthNum, b]) => ({
      key: monthNum,
      // Three letters keeps eight labels legible without rotation.
      label: b.name.slice(0, 3),
      total: b.total,
    }));
}

/**
 * The drilled-metres bars for the campaign weeks, by month or by week, and
 * which weeks sit behind each bar (one for a week bar, several for a month)
 * so a click can report them to the page.
 */
export function metreBuckets(inCampaign: WeeklyPoint[], monthly: boolean) {
  const buckets: MetreBucket[] = monthly
    ? byMonth(inCampaign, (p) => p.realizedM)
    : inCampaign.map((p) => ({ key: p.weekNum, label: p.weekLabel, total: p.realizedM }));

  const weeksPerBucket = buckets.map((b) =>
    monthly
      ? inCampaign.filter((p) => p.monthNum === b.key).map((p) => p.weekNum)
      : [b.key]);

  return { buckets, weeksPerBucket };
}

/**
 * One stacked series per rig (rigs in sorted order), its metres in each bar.
 * A bar the rig did not drill in reads 0.
 */
export function rigSeries(byRig: WeeklyByRig[], buckets: MetreBucket[], monthly: boolean) {
  const rigs = [...new Set(byRig.map((r) => r.rig))].sort();

  return rigs.map((rig) => {
    const rows = byRig.filter((r) => r.rig === rig);
    const data = monthly
      ? (() => {
          const m = byMonth(rows, (r) => r.realizedM);
          return buckets.map((b) => m.find((x) => x.key === b.key)?.total ?? 0);
        })()
      : buckets.map((b) => rows.find((r) => r.weekNum === b.key)?.realizedM ?? 0);

    return { rig, data };
  });
}

export type RateField = 'pctCored' | 'avgDeviationPct' | 'avgRecoveryPct';

/** pctCored arrives as a 0-1 ratio; the other two are already percentages. */
export const rateScale = (field: RateField) => (field === 'pctCored' ? 100 : 1);

/**
 * A rate as plotted: scaled to a percentage and rounded two places past the
 * displayed decimals, so the line, its reference line and the tooltip agree.
 */
export function scaleRate(value: number, field: RateField, decimals: number): number {
  return Number((value * rateScale(field)).toFixed(decimals + 2));
}

/** A weekly rate as plotted; null stays null (a week with nothing to average is a gap, not zero). */
export function plottedRate(value: number | null, field: RateField, decimals: number): number | null {
  return value === null ? null : scaleRate(value, field, decimals);
}
