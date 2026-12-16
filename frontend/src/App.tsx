import { Suspense, lazy, useEffect, useState } from "react";
import Sidebar from "./components/Sidebar/Sidebar";
import { AccountContext, useAccount } from "./components/UserAccount/account";
import ToastContainer from "./components/Toast/ToastContainer";
import NewYearGreeting from "./components/NewYearGreeting/NewYearGreeting";
import {
  markGreetingSeen,
  shouldShowGreeting,
} from "./components/NewYearGreeting/greeting";
import DrillMap from "./pages/DrillMap/DrillMap";
import TechnoMap from "./pages/TechnoMap/TechnoMap";
import AccessDenied from "./pages/AccessDenied/AccessDenied";
import { useAccessCheck } from "./hooks/useAccessCheck";
import { APP_CONFIG } from "./config/app";
import type { AppPageId } from "./config/app";

/**
 * Loaded on demand. The dashboard brings ECharts and a query client with
 * it — about 200 kB gzipped, more than double the rest of the application
 * — and someone who only ever opens a map should not pay for that. The two
 * map pages are eager, as they were: they are the landing page.
 */
const WeeklyGeos = lazy(() => import("./pages/WeeklyGeos/WeeklyGeos"));

// Only members of an allowed AD group see the app (services/websiteAccess.ts).
function App() {
  const { access, retry } = useAccessCheck();
  const account = useAccount();
  const [activePage, setActivePage] = useState<AppPageId>("drill-map");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  // The Data Team's New Year greeting: once per browser, Nov 12 – Dec 31.
  const [isGreetingOpen, setIsGreetingOpen] = useState(() =>
    shouldShowGreeting(),
  );

  const closeGreeting = () => {
    markGreetingSeen();
    setIsGreetingOpen(false);
  };

  // Keeps the browser tab title correct even if index.html still ships the
  // old placeholder title.
  useEffect(() => {
    document.title = APP_CONFIG.title;
  }, []);

  if (access?.status !== "allowed") {
    return <AccessDenied access={access} onRetry={retry} />;
  }

  // The sidebar is always narrow below the `sidebar` breakpoint.
  return (
    <div
      className={`grid h-dvh w-full grid-cols-[64px_minmax(0,1fr)] overflow-hidden transition-[grid-template-columns] duration-160 ease-in-out${
        isSidebarCollapsed ? "" : " sidebar:grid-cols-[220px_minmax(0,1fr)]"
      }`}
    >
      <Sidebar
        activePage={activePage}
        isCollapsed={isSidebarCollapsed}
        onNavigate={setActivePage}
        onToggle={() => setIsSidebarCollapsed((current) => !current)}
      />

      <AccountContext value={account}>
        <main className="min-h-0 min-w-0 overflow-hidden">
          {activePage === "drill-map" && <DrillMap />}
          {activePage === "techno-map" && <TechnoMap />}
          {(activePage === "drilling-details" ||
            activePage === "drilling-by-rigs") && (
            <Suspense
              fallback={<p className="p-6 text-muted">Loading dashboard…</p>}
            >
              <WeeklyGeos
                dimension={activePage === "drilling-by-rigs" ? "rig" : "category"}
              />
            </Suspense>
          )}
        </main>
      </AccountContext>

      <ToastContainer />
      <NewYearGreeting open={isGreetingOpen} onClose={closeGreeting} />
    </div>
  );
}

export default App;
