import type { BarSeriesOption, EChartsOption, SeriesOption } from 'echarts/types/dist/shared';
import { Chart } from './Chart';
import { metreBuckets, rigSeries } from './aggregate';
import { isNumber, m0, metres } from './format';
import { tooltip, weekAxes, yAxis } from './options';
import { GRID, RIG_COLOURS, baseText, css } from './theme';
import type { WeeklyByRig, WeeklyPoint } from '../../types/drilling';

/** Drilled metres, as columns by month or by week; stacked by rig on the rig page. */
export type Grouping = 'month' | 'week';

function WeeklyMetresChart({
  points, byRig, grouping = 'month', selectedWeeks = [], onSelectWeeks,
  height = 'var(--h-chart-lg)',
}: {
  points: WeeklyPoint[];
  byRig?: WeeklyByRig[];
  grouping?: Grouping;
  /** Weeks currently selected; anything else is dimmed. */
  selectedWeeks?: number[];
  /** Weeks behind the clicked bar, or [] when the click was off-bar. */
  onSelectWeeks?: (weeks: number[]) => void;
  /** Overridden when the chart is enlarged in a dialog. */
  height?: string;
}) {
  const inCampaign = points.filter((p) => p.inCampaign);
  const monthly = grouping === 'month';

  const { buckets, weeksPerBucket } = metreBuckets(inCampaign, monthly);

  const hasSelection = selectedWeeks.length > 0;
  const isSelected = (i: number) =>
    (weeksPerBucket[i] ?? []).some((w) => selectedWeeks.includes(w));

  // Dim what is not selected rather than hiding it, so the clicked bar
  // keeps its context.
  const opacityFor = (i: number) =>
    !hasSelection || isSelected(i) ? 1 : 0.28;

  // Bar labels only fit when the bars are wide enough. Eight months
  // always fit; thirty-two weeks never do.
  const showLabels = buckets.length <= 16;

  // ECharts types the formatter's value as a broad union, so narrow it
  // here rather than lying about the callback signature.
  const asNumber = (value: unknown) => (isNumber(value) ? value : 0);

  const barLabel = (threshold = 0): BarSeriesOption['label'] => ({
    show: showLabels,
    position: 'top',
    formatter: (p) =>
      asNumber(p.value) > threshold ? metres(asNumber(p.value)) : '',
    ...baseText(),
    fontSize: 10,
    color: css('--ink-muted'),
  });

  let series: SeriesOption[];
  let legend: NonNullable<EChartsOption['legend']> | undefined;

  if (byRig?.length) {
    series = rigSeries(byRig, buckets, monthly).map(({ rig, data }, i) => {
      return {
        name: rig,
        type: 'bar',
        stack: 'metres',
        barMaxWidth: monthly ? 56 : 22,
        itemStyle: {
          color: css(RIG_COLOURS[i % RIG_COLOURS.length] ?? '--rig-1'),
          opacity: 1,
        },
        // Inside each segment, and only where the segment is tall enough
        // to hold a number without colliding with its neighbours.
        label: {
          ...barLabel(0),
          show: showLabels,
          position: 'inside',
          color: '#fff',
          formatter: (p) =>
            asNumber(p.value) >= 250 ? metres(asNumber(p.value)) : '',
        },
        data: data.map((value, idx) => ({
          value,
          itemStyle: { opacity: opacityFor(idx) },
        })),
      } satisfies SeriesOption;
    });

    legend = {
      bottom: 0, itemWidth: 9, itemHeight: 9, icon: 'roundRect',
      textStyle: baseText(),
    };
  } else {
    series = [{
      name: 'Drilled',
      type: 'bar',
      barMaxWidth: monthly ? 56 : 22,
      itemStyle: { color: css('--blue-600'), borderRadius: [2, 2, 0, 0] },
      label: barLabel(),
      data: buckets.map((b, i) => ({
        value: b.total,
        itemStyle: { opacity: opacityFor(i) },
      })),
    }];
  }

  const option: EChartsOption = {
    // Extra headroom so the topmost bar label is not clipped.
    grid: { top: showLabels ? 28 : 16, right: 12,
            bottom: legend ? 54 : 32, left: 56 },
    tooltip: { ...tooltip(), valueFormatter: (v) => m0(v) },
    legend,
    xAxis: monthly
      ? {
          type: 'category',
          data: buckets.map((b) => b.label),
          axisLine: { lineStyle: { color: GRID() } },
          axisTick: { show: false },
          axisLabel: { ...baseText(), interval: 0 },
        }
      : weekAxes(inCampaign),
    yAxis: { ...yAxis('metres'),
             axisLabel: { ...baseText(), formatter: (v: unknown) => metres(v) } },
    series,
  };

  return (
    <Chart
      option={option}
      deps={[points, byRig, grouping, selectedWeeks, height]}
      height={height}
      onSelect={onSelectWeeks
        ? (i) => onSelectWeeks(i < 0 ? [] : weeksPerBucket[i] ?? [])
        : undefined}
    />
  );
}

export default WeeklyMetresChart;
