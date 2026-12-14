import { onSessionReset } from '../../auth/session';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DrillingDashboard from './DrillingDashboard';
import { WEEKLY_GEOS_CONFIG } from './config/weeklyGeosConfig';
import type { Dimension } from './types/drilling';
import './WeeklyGeos.css';

// Keep dashboard queries across navigation only within one authorized session.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false, // weekly data; refocusing proves nothing
      retry: 1,
      staleTime: WEEKLY_GEOS_CONFIG.staleTimeMs,
    },
  },
});
onSessionReset(() => queryClient.clear());

export interface WeeklyGeosProps {
  /** Which slicer the metres chart is split by. */
  dimension: Dimension;
}

/**
 * Weekly Geos: the drilling dashboard from the weekly geology report.
 *
 * Both sidebar entries land here, and `dimension` is the only difference
 * between them — the same difference the two pages had in the original
 * report, so there is no second copy of the charts to keep in step.
 */
function WeeklyGeos({ dimension }: WeeklyGeosProps) {
  return (
    <div className="weekly-geos-page">
      <QueryClientProvider client={queryClient}>
        {/* Keyed by dimension. Both sidebar entries render this component
            type in the same tree position, so without a differing key React
            reconciles rather than remounts and the filter state survives
            navigation — the second page stayed filtered by a hole purpose
            chosen on the first, with its own slicer showing nothing
            selected. */}
        <DrillingDashboard key={dimension} dimension={dimension} />
      </QueryClientProvider>
    </div>
  );
}

export default WeeklyGeos;
