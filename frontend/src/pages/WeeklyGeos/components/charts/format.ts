/**
 * Every formatter below is handed values by ECharts, and ECharts passes
 * `undefined` for a gap in a series — which these charts have whenever a
 * week recorded no cored holes.
 *
 * Note that `Number.isNaN(undefined)` is FALSE, so a `null`/NaN guard
 * lets undefined straight through to `.toFixed()`. That threw inside the
 * tooltip render, which aborted the show and left the popup stranded with
 * the chart's internal state broken — the "stuck tooltip" that only ever
 * appeared on the two charts with gaps in their data.
 */
export const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

export const DASH = '–';

/**
 * The three fields the pie callbacks read. ECharts types its callback
 * parameter as a broad union that varies by series type, and reading it as
 * `any` disabled every check inside these formatters — including on
 * `percent`, which is genuinely absent on some callbacks.
 */
export interface SliceParams {
  name?: unknown;
  value?: unknown;
  percent?: unknown;
}

export const m0 = (v: unknown) =>
  isNumber(v)
    ? `${v.toLocaleString(undefined, { maximumFractionDigits: 0 })} m`
    : DASH;

/** Thousands-separated metres, for axis and bar labels. */
export const metres = (v: unknown) =>
  isNumber(v) ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : DASH;

/**
 * Metres in the compact form the original report used: 2475 -> "2.48K",
 * 99 -> "0.1K". Trailing zeros are trimmed, so 2000 reads "2K".
 */
export function compactMetres(v: unknown) {
  if (!isNumber(v)) return DASH;
  const k = (v / 1000).toFixed(2).replace(/\.?0+$/, '');
  return `${k}K`;
}
