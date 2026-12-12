import type { EChartsOption } from 'echarts/types/dist/shared';
import { Chart } from './Chart';
import { plottedRate, rateScale, scaleRate } from './aggregate';
import type { RateField } from './aggregate';
import { DASH, isNumber } from './format';
import { selectionArea, tooltip, weekAxes, yAxis } from './options';
import { baseText, css } from './theme';
import type { WeeklyPoint } from '../../types/drilling';

/**
 * Rate chart: the weekly value plus a flat campaign reference line. Used
 * three times: % cored, average deviation, average recovery.
 */
function RateChart({
  points, field, reference, unit, decimals = 1, colour = '--blue-600',
  selectedWeeks = [], height = 'var(--h-chart-md)',
}: {
  points: WeeklyPoint[];
  field: RateField;
  reference: number | null;
  unit: '%' ;
  decimals?: number;
  colour?: string;
  selectedWeeks?: number[];
  height?: string;
}) {
  const inCampaign = points.filter((p) => p.inCampaign);
  const band = selectionArea(inCampaign, selectedWeeks);

  // The reference line is computed over whatever is selected, so calling
  // it "Campaign" once a selection exists would be a lie.
  const referenceName = selectedWeeks.length > 0 ? 'Selection' : 'Campaign';
  const scale = rateScale(field);
  const fmt = (v: unknown) =>
    isNumber(v) ? `${v.toFixed(decimals)}${unit}` : DASH;

  const option: EChartsOption = {
    grid: { top: 16, right: 12, bottom: 44, left: 48 },
    tooltip: { ...tooltip(), valueFormatter: (v) => fmt(v) },
    xAxis: weekAxes(inCampaign),
    yAxis: {
      ...yAxis(),
      axisLabel: {
        ...baseText(),
        formatter: (v: unknown) => (isNumber(v) ? `${v}${unit}` : ''),
      },
      scale: true,
    },
    series: [{
      name: 'Weekly',
      type: 'line',
      symbol: 'circle',
      symbolSize: 4,
      lineStyle: { width: 2, color: css(colour) },
      itemStyle: { color: css(colour) },
      connectNulls: false,
      data: inCampaign.map((p) => plottedRate(p[field], field, decimals)),
      markArea: band,
      markLine: reference === null ? undefined : {
        silent: true,
        symbol: 'none',
        lineStyle: { color: css('--sand-500'), type: 'dashed', width: 1.5 },
        label: {
          formatter: `${referenceName} ${fmt(reference === null ? null : reference * scale)}`,
          position: 'insideEndTop',
          ...baseText(),
          fontSize: 10,
          color: css('--sand-600'),
        },
        data: [{ yAxis: scaleRate(reference, field, decimals) }],
      },
    }],
  };

  return (
    <Chart option={option} deps={[points, reference, field, selectedWeeks, height]}
           height={height} />
  );
}

export default RateChart;
