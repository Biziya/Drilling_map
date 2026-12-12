import { useEffect, useRef } from 'react';
import type { EChartsOption } from 'echarts/types/dist/shared';
import { dismiss, echarts, registerChart, unregisterChart } from './echarts';

function useChart(
  option: EChartsOption,
  deps: unknown[],
  onSelect?: (dataIndex: number) => void,
) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | undefined>(undefined);

  // Held in a ref so the listener is attached exactly once and never
  // needs re-registering on render.
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!host.current) return;
    chart.current = echarts.init(host.current, undefined, { renderer: 'svg' });

    // Collapsing the sidebar resizes every chart at once, and the grid
    // transition fires the observer on each frame. Coalesce to one
    // resize per frame so a dozen instances do not thrash.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // A tooltip positioned against the old geometry is stranded by a
        // resize — collapsing the sidebar, or opening the dialog, which
        // locks body scrolling and shifts the layout.
        dismiss(chart.current);
        chart.current?.resize();
      });
    });
    ro.observe(host.current);

    registerChart(chart.current, host.current);

    // Kept as a cheap fast path; the document-level tracker above is
    // what actually guarantees a single tooltip.
    chart.current.on('globalout', () => dismiss(chart.current));

    chart.current.on('click', (params: { dataIndex?: number }) => {
      if (params.dataIndex !== undefined) select.current?.(params.dataIndex);
    });

    // Clicking the empty area clears the selection, which is how people
    // expect to undo a click without hunting for a button.
    chart.current.getZr().on('click', (event: { target?: unknown }) => {
      if (!event.target) select.current?.(-1);
    });

    const instance = chart.current;
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      unregisterChart(instance);
      instance.dispose();
    };
  }, []);

  useEffect(() => {
    const instance = chart.current;
    if (!instance) return;

    // Dismiss before touching the option: rebuilding while a tooltip is
    // on screen orphans the popup in the DOM and leaves the chart
    // believing it is still showing.
    dismiss(instance);

    // replaceMerge rather than notMerge: it swaps the parts that change
    // and leaves the tooltip plumbing alone. legend is listed because
    // some options omit it, and a plain merge would strand a stale one.
    instance.setOption(option, {
      replaceMerge: ['series', 'xAxis', 'yAxis', 'legend'],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return host;
}

/**
 * Height is set on this element directly rather than inherited from the
 * panel. Relying on `height: 100%` through a flex ancestor collapsed the
 * chart whenever that ancestor had no resolved height of its own, and
 * made the size depend on stylesheet order. Tune the --h-chart-* tokens.
 */
export function Chart({
  option, deps, height = 'var(--h-chart-md)', onSelect,
}: {
  option: EChartsOption;
  deps: unknown[];
  height?: string | number;
  /** Called with the category index of a clicked bar, if provided. */
  onSelect?: (dataIndex: number) => void;
}) {
  const host = useChart(option, deps, onSelect);
  return (
    <div ref={host}
         style={{ width: '100%', height, cursor: onSelect ? 'pointer' : 'default' }} />
  );
}
