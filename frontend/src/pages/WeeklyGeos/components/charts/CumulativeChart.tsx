import type { EChartsOption } from 'echarts/types/dist/shared';
import { Chart } from './Chart';
import { m0 } from './format';
import { selectionArea, tooltip, weekAxes, yAxis } from './options';
import { baseText, css } from './theme';
import type { WeeklyPoint } from '../../types/drilling';

/** Cumulative drilled metres against the cumulative target (Cumulative Drilling / Cumulative Target). */
function CumulativeChart({
  points, selectedWeeks = [], height = 'var(--h-chart-lg)',
}: { points: WeeklyPoint[]; selectedWeeks?: number[]; height?: string }) {
  const inCampaign = points.filter((p) => p.inCampaign);
  const band = selectionArea(inCampaign, selectedWeeks);

  const option: EChartsOption = {
    grid: { top: 16, right: 12, bottom: 60, left: 58 },
    tooltip: { ...tooltip(), valueFormatter: (v) => m0(v) },
    legend: {
      bottom: 0, itemWidth: 16, itemHeight: 2,
      textStyle: baseText(),
    },
    xAxis: weekAxes(inCampaign),
    yAxis: yAxis('metres'),
    series: [
      {
        name: 'Drilled',
        type: 'line',
        smooth: false,
        symbol: 'none',
        lineStyle: { width: 2.5, color: css('--blue-600') },
        areaStyle: { color: css('--blue-50'), opacity: 0.8 },
        data: inCampaign.map((p) => p.cumulativeM),
        markArea: band,
      },
      {
        name: 'Planned',
        type: 'line',
        symbol: 'none',
        lineStyle: { width: 2, type: 'dashed', color: css('--sand-500') },
        data: inCampaign.map((p) => p.cumulativeTargetM),
      },
    ],
  };

  return (
    <Chart option={option} deps={[points, selectedWeeks, height]}
           height={height} />
  );
}

export default CumulativeChart;
