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
import { APP_CONFIG } from "./config/app";
import type { AppPageId } from "./config/app";

/**
 * Loaded on demand. The dashboard brings ECharts and a query client with
 * it — about 200 kB gzipped, more than double the rest of the application
 * — and someone who only ever opens a map should not pay for that. The two
 * map pages are eager, as they were: they are the landing page.
 */
const WeeklyGeos = lazy(() => import("./pages/WeeklyGeos/WeeklyGeos"));

function App() {
  const account = useAccount();
  const { status, user, retry } = account;
  if (!user && status !== 'open') {
    const loading = status === 'initializing' || status === 'authenticating';
    const message = loading ? 'Verifying your Windows account...'
      : status === 'accessDenied' ? 'Access denied. Your Windows account does not have permission to use this application. Please contact your administrator.'
      : status === 'expired' ? 'Your offline access has expired. Connect to the company network to verify your Windows account.'
      : status === 'unauthenticated' ? 'Windows sign-in required. Verify your Windows account and try again.'
      : 'Unable to verify your Windows account. Check your network connection or contact your administrator.';
    return <main className="grid min-h-dvh place-items-center p-6">
      <section className="max-w-md rounded-xl bg-white p-6 shadow-sm">
        <h1 className="mb-3 text-xl font-bold">{APP_CONFIG.title}</h1>
        <p role={loading ? 'status' : 'alert'}>{message}</p>
        {!loading && <button type="button" className="mt-4 rounded-lg bg-emerald-900 px-4 py-2 text-white" onClick={retry}>Retry</button>}
      </section>
    </main>;
  }
  const offline = status === 'offline';
  return <AccountContext value={account}>
    <Shell key={user ? JSON.stringify([user.id, offline, user.permissions]) : 'open'} offline={offline} />
  </AccountContext>;
}

function Shell({ offline }: { offline: boolean }) {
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

      <div className="flex min-h-0 min-w-0 flex-col">
        {offline && <p role="status" className="bg-amber-100 px-4 py-2 text-sm text-amber-950">You are working offline. Only previously saved maps are available. Read-only access.</p>}
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
          {activePage === "drill-map" && <DrillMap />}
          {activePage === "techno-map" && <TechnoMap />}
          {!offline && (activePage === "drilling-details" ||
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
      </div>

      <ToastContainer />
      <NewYearGreeting open={isGreetingOpen} onClose={closeGreeting} />
    </div>
  );
}

export default App;
