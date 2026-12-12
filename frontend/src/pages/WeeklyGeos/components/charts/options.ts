import type { EChartsOption } from 'echarts/types/dist/shared';
import { FAINT, GRID, baseText, css } from './theme';

export const tooltip = (): NonNullable<EChartsOption["tooltip"]> => ({
  trigger: 'axis',
  // Keeps the popup inside the chart rather than overflowing the panel,
  // where it can be clipped and left behind on a scroll.
  confine: true,
  transitionDuration: 0,
  // Not enterable: the popup must never take the pointer, or the chart
  // sees an exit and the tooltip it just handed the cursor to persists.
  enterable: false,
  hideDelay: 0,
  backgroundColor: '#ffffff',
  borderColor: GRID(),
  borderWidth: 1,
  padding: [8, 10],
  textStyle: { ...baseText(), fontSize: 12, color: css('--ink') || '#152433' },
  axisPointer: { type: 'line', lineStyle: { color: GRID() } },
});

export const yAxis = (name?: string): Record<string, unknown> => ({
  type: 'value',
  name,
  nameTextStyle: { ...baseText(), fontSize: 10, color: FAINT(), padding: [0, 0, 0, -28] },
  nameGap: 12,
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: baseText(),
  splitLine: { lineStyle: { color: GRID(), type: 'dashed' } },
});

/**
 * Week labels ("S14" = semaine 14, the French week numbering the original
 * report used) along the bottom, month bands beneath them — the two-level
 * axis the original column chart used (Month Name drilling down to
 * Week Number). A month label is drawn once, at the middle of its run.
 */
export function weekAxes(points: { weekLabel: string; monthName: string }[]) {
  const months = points.map((p) => p.monthName);
  const mid = new Set<number>();
  let runStart = 0;
  for (let i = 1; i <= months.length; i++) {
    if (i === months.length || months[i] !== months[runStart]) {
      mid.add(Math.floor((runStart + i - 1) / 2));
      runStart = i;
    }
  }
  const boundary = (i: number) => i === 0 || months[i] !== months[i - 1];

  return [
    {
      type: 'category' as const,
      data: points.map((p) => p.weekLabel),
      axisLine: { lineStyle: { color: GRID() } },
      axisTick: { show: false },
      axisLabel: { ...baseText(), fontSize: 10, interval: 0, hideOverlap: true },
    },
    {
      type: 'category' as const,
      position: 'bottom' as const,
      offset: 20,
      data: months,
      axisLine: { show: false },
      axisTick: {
        show: true,
        length: 16,
        inside: false,
        alignWithLabel: false,
        interval: (i: number) => boundary(i),
        lineStyle: { color: GRID() },
      },
      axisLabel: {
        ...baseText(),
        fontSize: 10,
        color: FAINT(),
        interval: 0,
        // A month covering only two or three weeks has no room for its
        // full name next to its neighbour, which ran them together as
        // "MarchApril". Drop a label rather than overlap it; the tick
        // marks still show where each month begins.
        hideOverlap: true,
        formatter: (v: string, i: number) => (mid.has(i) ? v : ''),
      },
      splitLine: { show: false },
    },
  ];
}

/**
 * Shades the weeks picked on the bar chart.
 *
 * The line charts are highlighted rather than filtered: narrowing them to
 * a single selected week would leave one point and destroy the trend the
 * chart exists to show. The reference lines DO recompute for the
 * selection, so the dashed line moves and its label says so.
 */
export function selectionArea(
  weeksOnAxis: { weekNum: number; weekLabel: string }[],
  selected: number[],
) {
  if (selected.length === 0) return undefined;

  const picked = weeksOnAxis.filter((p) => selected.includes(p.weekNum));
  const first = picked.at(0);
  const last = picked.at(-1);
  if (!first || !last) return undefined;

  // ECharts types a mark area as a PAIR of bounds, so this has to be a
  // fixed-length tuple rather than an array literal.
  const span: [{ xAxis: string }, { xAxis: string }] = [
    { xAxis: first.weekLabel },
    { xAxis: last.weekLabel },
  ];

  return {
    silent: true,
    itemStyle: { color: css('--blue-50') },
    label: { show: false },
    data: [span],
  };
}
