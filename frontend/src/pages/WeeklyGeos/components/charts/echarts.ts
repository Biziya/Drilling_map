// ECharts, registered once with only what the dashboard charts use, and the
// page-wide tooltip tracking every chart shares.

import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import {
  GridComponent, LegendComponent, MarkLineComponent, TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

// Only what the four charts actually use. The full `echarts` barrel adds
// roughly 400 kB gzipped for features this dashboard never touches.
echarts.use([
  BarChart, LineChart, PieChart,
  GridComponent, LegendComponent, MarkLineComponent, TooltipComponent,
  SVGRenderer,
]);

export { echarts };

/**
 * Every live chart on the page, with the element it occupies.
 *
 * Tooltips stick because each chart only knows about its own pointer
 * events, and those are not reliable between charts that sit side by
 * side — the cursor can cross from one to its neighbour without the
 * first ever registering an exit. Vertical neighbours happen to work;
 * horizontal ones do not.
 *
 * So the pointer position is tracked once, at the document, and whatever
 * chart it is actually over wins. Nothing depends on enter or leave
 * firing in the right order, which is what kept failing.
 *
 * The document listeners exist only while a chart is on screen: they are
 * attached with the first chart and removed with the last, so the map
 * pages never pay for them on every pointer move.
 */
const liveCharts = new Map<echarts.ECharts, HTMLElement>();

/** Dismisses the tooltip AND the enlarged point, which hideTip leaves. */
export function dismiss(instance: echarts.ECharts | undefined) {
  if (!instance) return;
  instance.dispatchAction({ type: 'hideTip' });
  instance.dispatchAction({ type: 'downplay' });
}

function dismissAllExcept(keep?: echarts.ECharts) {
  for (const instance of liveCharts.keys()) {
    if (instance !== keep) dismiss(instance);
  }
}

// The chart the pointer was last over, so the common case — moving
// within one chart — costs a single rect check rather than one per
// chart on the page.
let over: echarts.ECharts | undefined;
let frame = 0;

const contains = (node: HTMLElement, x: number, y: number) => {
  const r = node.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

function onPointerMove(e: PointerEvent) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const previous = over ? liveCharts.get(over) : undefined;
    if (previous && contains(previous, e.clientX, e.clientY)) return;

    over = undefined;
    for (const [instance, node] of liveCharts) {
      if (contains(node, e.clientX, e.clientY)) { over = instance; break; }
    }
    dismissAllExcept(over);
  });
}

// Leaving the document entirely fires no chart event at all.
function clear() {
  over = undefined;
  dismissAllExcept();
}

/** Tracks a chart for the single-tooltip rule; the first one starts the document listeners. */
export function registerChart(instance: echarts.ECharts, node: HTMLElement) {
  if (liveCharts.size === 0) {
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', clear);
    window.addEventListener('blur', clear);
  }
  liveCharts.set(instance, node);
}

/** Stops tracking a chart; the last one removes the document listeners. */
export function unregisterChart(instance: echarts.ECharts) {
  liveCharts.delete(instance);
  if (over === instance) over = undefined;
  if (liveCharts.size > 0) return;

  cancelAnimationFrame(frame);
  document.removeEventListener('pointermove', onPointerMove);
  document.removeEventListener('pointerleave', clear);
  window.removeEventListener('blur', clear);
}
