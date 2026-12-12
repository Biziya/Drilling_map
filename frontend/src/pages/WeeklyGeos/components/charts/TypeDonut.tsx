import type { EChartsOption } from 'echarts/types/dist/shared';
import { Chart } from './Chart';
import { DASH, compactMetres, isNumber, m0 } from './format';
import type { SliceParams } from './format';
import { tooltip } from './options';
import { baseText, css } from './theme';

export interface DonutSlice {
  name: string;
  value: number;
  /** CSS custom property name, e.g. "--series-cored". */
  colour: string;
}

/**
 * Takes slices rather than a TypeSplit, because not every donut
 * necessarily compares the same pair of values.
 *
 * Labels sit outside on leader lines showing metres and share, matching
 * the report. The hole count goes in the hole of the donut, rendered by
 * the page rather than by ECharts so it can be styled as ordinary text.
 */
function TypeDonut({
  slices, height = 'var(--h-chart-sm)',
}: { slices: DonutSlice[]; height?: string }) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);

  const option: EChartsOption = {
    tooltip: {
      ...tooltip(),
      trigger: 'item',
      formatter: (params) => {
        const p = params as SliceParams;
        const percent = isNumber(p.percent) ? `${p.percent}%` : DASH;
        const name = typeof p.name === 'string' ? p.name : '';

        return `${name}<br/><b>${m0(p.value)}</b> (${percent})`;
      },
    },
    series: [{
      type: 'pie',
      // Leaves room for the outside labels and their leader lines; a
      // larger ring pushes them into the panel edge and ECharts clips
      // them rather than wrapping.
      radius: ['52%', '70%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      // A zero slice still needs its label — "0 (0%)" is information,
      // and Techno is 100% destructive by definition.
      minAngle: 0,
      label: {
        show: true,
        position: 'outside',
        ...baseText(),
        fontSize: 10,
        color: css('--ink-muted'),
        // Keeps a long label from running off the panel.
        overflow: 'none',
        formatter: (params) => {
          const p = params as SliceParams;
          const percent = isNumber(p.percent)
            ? `${p.percent.toFixed(2)}%` : DASH;

          return `${compactMetres(p.value)} (${percent})`;
        },
      },
      labelLine: {
        show: true,
        length: 6,
        length2: 8,
        lineStyle: { color: css('--border-strong') },
      },
      emphasis: { scale: true, scaleSize: 3 },
      data: total === 0 ? [] : slices.map((s) => ({
        name: s.name,
        value: s.value,
        itemStyle: { color: css(s.colour) },
      })),
    }],
  };

  return <Chart option={option} deps={[slices, height]} height={height} />;
}

export default TypeDonut;
