import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// The site-feature icons (public/site_features) are covered in tests/services/siteFeatures.test.js; none here.
vi.mock("../../src/services/siteFeatures/siteFeatures.js", async (importOriginal) => ({ ...(await importOriginal()), loadSiteFeatures: () => Promise.resolve([]) }));
// The access gate has its own tests (accessCheck.test.jsx); here the user is allowed.
vi.mock("../../src/hooks/useAccessCheck.js", () => ({
  useAccessCheck: () => ({ access: { status: "allowed", userName: "BDOM\\jsmith", source: "backend" }, retry: () => {} }),
}));
import "fake-indexeddb/auto";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../../src/App.jsx";
import { asBackendRecord } from "./TechnoMap/backendRecord.js";
import { EXPLORATION_PAGE, drawnKinds, drawnMarkerCount, hoverAt, loadMapImages, mockViewportBox } from "./TechnoMap/canvasMap.js";
import DrillMap from "../../src/pages/DrillMap/DrillMap.jsx";
import TechnoMap from "../../src/pages/TechnoMap/TechnoMap.jsx";
import { clearAllMapViews, readMapView, writeMapView } from "../../src/state/mapViewStore.js";
import { MAP_DATA_MESSAGES, clearMapData } from "../../src/state/mapDataStore.js";
import { clearToasts } from "../../src/components/Toast/toastStore.js";
import ToastContainer from "../../src/components/Toast/ToastContainer.jsx";
import {
  DATASET_IDS,
  clearCachedDataset,
  readCachedDataset,
  writeCachedDataset,
} from "../../src/services/cache/drillholeCache.js";

// One payload for both endpoints. The Exploration Map reads holePurpose and
// azimuth/finalDeviation; the Techno Map reads the category and deviation
// endpoint its API adds (asBackendRecord mirrors the backend).
const RECORDS = [
  // PRODUCT -> triangle
  { holeId: "P-1", x: 418000, y: 4894000, holePurpose: "PRODUCT", holeStatus: "VALIDATED", gt: 0.18 },
  // INJECT -> square
  { holeId: "I-1", x: 418500, y: 4894500, holePurpose: "INJECT", holeStatus: "VALIDATED", gt: 0.08 },
  // INPROGRESS outranks HolePurpose -> drill rig, not a triangle
  { holeId: "R-1", x: 419000, y: 4895000, HolePurpose: "PRODUCT", HoleStatus: "INPROGRESS" },
  // Deviation inputs in the PascalCase the API also sends
  { holeId: "D-1", x: 419500, y: 4895500, Azimuth: 45, FinalDeviation: 25, gt: 0.3, category: "exploration" },
  // The Exploration Map's dataset is gated to these purposes; on the Techno
  // Map the Sediment_Sampling flag files it under Sediment-sampling.
  { holeId: "S-1", x: 420000, y: 4896000, holePurpose: "SEDIMENT", sedimentSampling: true, holeStatus: "VALIDATED", gt: 0.2 },
].map(asBackendRecord);

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(async () => {
  clearAllMapViews();
  clearMapData();
  clearToasts();
  await clearCachedDataset(DATASET_IDS.explorationMap);
  await clearCachedDataset(DATASET_IDS.technoMap);
  globalThis.ResizeObserver = ResizeObserverStub;
  globalThis.fetch = vi.fn(() => Promise.resolve({
    ok: true,
    text: () => Promise.resolve(JSON.stringify(RECORDS)),
  }));
});

afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

async function renderPage(Page) {
  const result = render(<Page />);
  await act(async () => {});

  return result;
}

describe.each([{ Page: DrillMap }, { Page: TechnoMap }])("$Page.name cursor transitions", ({ Page }) => {
  it("grips on press and releases on pointer up, cancel or capture loss", async () => {
    const { container } = await renderPage(Page);
    const map = container.querySelector(".map-viewport");
    expect(map.dataset.cursor).toBe("grab");
    for (const finish of [fireEvent.pointerUp, fireEvent.pointerCancel, fireEvent.lostPointerCapture]) {
      fireEvent.pointerDown(map, { pointerId: 1, button: 0, clientX: 10, clientY: 20 });
      expect(map.dataset.cursor).toBe("grabbing");
      fireEvent.pointerMove(map, { pointerId: 1, buttons: 1, clientX: 80, clientY: 70 });
      expect(map.dataset.cursor).toBe("grabbing");
      finish(map, { pointerId: 1 });
      expect(map.dataset.cursor).toBe("grab");
    }
  });

  it("switches precision tools and exits with Escape without a pointer move", async () => {
    const { container } = await renderPage(Page);
    const map = container.querySelector(".map-viewport");
    for (const name of ["Measure distance", "Select drillholes by area", "Screenshot map"]) {
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      expect(map.dataset.cursor).toBe("crosshair");
      fireEvent.keyDown(window, { key: "Escape" });
      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(map.dataset.cursor).toBe("grab");
    }
  });
});

// The Techno Map draws markers on a canvas, which needs a laid-out viewport
// and a loaded base map; a hole is inspected by hovering it (canvasMap.js).
async function renderTechnoMap(Page = TechnoMap) {
  mockViewportBox();
  const result = await renderPage(Page);
  await loadMapImages(result.container);

  return result;
}

/** Hovers a hole by id (from RECORDS, or the given list) and returns its tooltip. */
const technoTooltipFor = (container, holeId, records = RECORDS) => {
  const record = records.find((entry) => entry.holeId === holeId);

  return hoverAt(container, { x: record.x, y: record.y });
};

/** The same on the Exploration Map. */
const explorationTooltipFor = (container, holeId) => {
  const record = RECORDS.find((entry) => entry.holeId === holeId);

  return hoverAt(container, { x: record.x, y: record.y }, EXPLORATION_PAGE);
};

describe("map pages", () => {
  describe("titles", () => {
    it("titles the browser tab and the sidebar brand Drilling Map", async () => {
      await renderPage(App);

      expect(document.title).toBe("Drilling Map");
      expect(screen.getByLabelText("Drilling Map")).toBeTruthy();
    });

    it("keeps the two page headings", async () => {
      await renderPage(DrillMap);
      expect(screen.getByRole("heading", { name: "Exploration Map" })).toBeTruthy();
      cleanup();

      await renderPage(TechnoMap);
      expect(screen.getByRole("heading", { name: "Techno Map" })).toBeTruthy();
    });
  });

  describe("Exploration Map legend", () => {
    it("names the rig icon Drill Rig", async () => {
      const { container } = await renderPage(DrillMap);

      const legend = container.querySelector(".map-legend");
      expect(within(legend).getByText("Drill Rig")).toBeTruthy();
      expect(legend.querySelector(".legend-rig-icon").getAttribute("src")).toBe("/rig.svg");
    });
  });

  describe("Techno Map markers", () => {
    it("applies the documented priority", async () => {
      const { container } = await renderTechnoMap();

      expect(technoTooltipFor(container, "P-1").className).toContain("drillhole-marker--producer");
      expect(technoTooltipFor(container, "I-1").className).toContain("drillhole-marker--injector");
      expect(technoTooltipFor(container, "R-1").className).toContain("drillhole-marker--rig");
    });

    it("draws every hole once, the rig icon last", async () => {
      const { container } = await renderTechnoMap();

      expect(drawnKinds(container)).toEqual(["producer", "injector", "exploration", "sediment-sampling", "rig"]);
      expect(container.querySelector(".rig-sprite-source").getAttribute("src")).toBe("/rig.svg");
    });
  });

  describe("Techno Map legend", () => {
    it("explains the square, the downward triangle and the rig", async () => {
      const { container } = await renderPage(TechnoMap);
      const legend = container.querySelector(".map-legend");

      expect(legend.textContent).toContain("Injector");
      expect(legend.textContent).toContain("Producer");
      expect(legend.textContent).toContain("Drilling in progress");
      expect(legend.querySelector(".marker-symbol--square")).toBeTruthy();
      expect(legend.querySelector(".marker-symbol--triangle-down")).toBeTruthy();
      expect(legend.querySelector(".legend-rig-icon")).toBeTruthy();
    });
  });

  describe("Exploration Map markers", () => {
    it("applies the documented priority", async () => {
      const { container } = await renderTechnoMap(DrillMap);

      expect(explorationTooltipFor(container, "P-1").className).toContain("drillhole-marker--producer");
      expect(explorationTooltipFor(container, "I-1").className).toContain("drillhole-marker--injector");
      expect(explorationTooltipFor(container, "R-1").className).toContain("drillhole-marker--rig");
      expect(explorationTooltipFor(container, "S-1").className).toContain("drillhole-marker--drillhole");
    });

    // Shape by purpose, colour by GT band; the rig icon last, on top.
    it("draws triangles and squares in their GT colours, and the rig icon", async () => {
      const { container } = await renderTechnoMap(DrillMap);

      expect(drawnKinds(container)).toEqual(["triangle:#22c55e", "square:#38bdf8", "square:#facc15", "square:#22c55e", "rig"]);
      expect(container.querySelector(".rig-sprite-source").getAttribute("src")).toBe("/rig.svg");
    });

    it("shows HoleStatus in the tooltip", async () => {
      const { container } = await renderTechnoMap(DrillMap);

      expect(explorationTooltipFor(container, "I-1").querySelector(".drillhole-tooltip").textContent)
        .toContain("Hole StatusVALIDATED");
    });
  });

  describe("Techno Map tooltip", () => {
    it("shows HoleStatus", async () => {
      const { container } = await renderTechnoMap();

      expect(technoTooltipFor(container, "I-1").querySelector(".drillhole-tooltip").textContent)
        .toContain("StatusVALIDATED");
    });
  });

  describe("duplicate records", () => {
    // Two rows for one hole used to render twice, and if the copies disagreed
    // on HoleStatus the result was a rig with a square underneath it.
    const withDuplicate = [
      ...RECORDS,
      { holeId: "P-1", x: 418000, y: 4894000, holePurpose: "PRODUCT", holeStatus: "INPROGRESS", category: "producer" },
    ];

    it("draws one marker per hole on the Techno Map", async () => {
      globalThis.fetch = vi.fn(() => Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(withDuplicate)),
      }));

      const { container } = await renderTechnoMap();

      // Five holes, P-1 among them once, and drawn as a rig.
      expect(drawnMarkerCount(container)).toBe(RECORDS.length);
      expect(technoTooltipFor(container, "P-1").className).toContain("drillhole-marker--rig");
      expect(drawnKinds(container).filter((kind) => kind === "producer")).toHaveLength(0);
    });

    it("draws one marker per hole on the Exploration Map", async () => {
      globalThis.fetch = vi.fn(() => Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(withDuplicate)),
      }));

      const { container } = await renderTechnoMap(DrillMap);

      // Five holes, P-1 among them once, and drawn as a rig with no triangle beneath it.
      expect(drawnMarkerCount(container)).toBe(RECORDS.length);
      expect(explorationTooltipFor(container, "P-1").className).toContain("drillhole-marker--rig");
      expect(drawnKinds(container).filter((kind) => kind.startsWith("triangle"))).toHaveLength(0);
    });
  });

  describe("view persistence", () => {
    it("stores each map's view under its own key", async () => {
      const exploration = await renderPage(DrillMap);
      exploration.unmount();

      expect(readMapView("exploration-map", null)).toBeTruthy();
      expect(readMapView("techno-map", null)).toBeNull();

      const techno = await renderPage(TechnoMap);
      techno.unmount();

      expect(readMapView("techno-map", null)).toBeTruthy();
    });
  });

  describe("IndexedDB caching", () => {
    it("caches the full API response for each map separately", async () => {
      await renderPage(DrillMap);

      await waitFor(async () => {
        const cached = await readCachedDataset(DATASET_IDS.explorationMap);
        expect(cached.records).toEqual(RECORDS);
      });

      expect(await readCachedDataset(DATASET_IDS.technoMap)).toBeNull();
    });

    // The reason for the whole cache: drillholes visible without waiting on a
    // 5-15 second request.
    it("draws cached drillholes while the API is still pending", async () => {
      await writeCachedDataset(DATASET_IDS.technoMap, RECORDS);
      globalThis.fetch = vi.fn(() => new Promise(() => {}));

      const { container } = await renderTechnoMap();

      await waitFor(() => expect(drawnMarkerCount(container)).toBe(RECORDS.length));

      // Still waiting on the network, and saying so on the refresh button.
      expect(screen.getByRole("button", { name: "Refresh map data" }).getAttribute("aria-busy"))
        .toBe("true");
    });

    it("still renders when IndexedDB is unavailable", async () => {
      const saved = globalThis.indexedDB;
      delete globalThis.indexedDB;

      try {
        const { container } = await renderTechnoMap();

        await waitFor(() => expect(drawnMarkerCount(container)).toBe(RECORDS.length));
      } finally {
        globalThis.indexedDB = saved;
      }
    });
  });

  describe("automatic loading and toasts", () => {
    const failingFetch = () => vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));

    it("keeps cached drillholes and warns when the backend is down", async () => {
      await writeCachedDataset(DATASET_IDS.technoMap, RECORDS);
      globalThis.fetch = failingFetch();

      mockViewportBox();
      const { container } = render(<App />);
      fireEvent.click(screen.getByRole("button", { name: "Techno Map" }));
      await loadMapImages(container);

      await screen.findByText(MAP_DATA_MESSAGES.showingCached({ kind: "network" }));
      expect(drawnMarkerCount(container)).toBe(RECORDS.length);
      // No large inline banner or retry button any more.
      expect(screen.queryByText(/Showing cached drillholes/)).toBeNull();
      expect(screen.queryByRole("button", { name: /retry|try again/i })).toBeNull();
    });

    it("shows a small empty state, an error toast and a usable refresh button with no data at all", async () => {
      globalThis.fetch = failingFetch();
      const { container } = render(<App />);

      expect((await screen.findByRole("alert")).textContent).toContain(MAP_DATA_MESSAGES.failed);
      expect(container.querySelector(".map-state--unavailable")).toBeTruthy();
      expect(drawnMarkerCount(container)).toBe(0);
      expect(screen.getByRole("button", { name: "Refresh map data" }).disabled).toBe(false);
    });

    it("renders toasts in the application's notification region", async () => {
      globalThis.fetch = failingFetch();
      render(<App />);

      const region = screen.getByRole("region", { name: "Notifications" });
      await waitFor(() => expect(within(region).getByRole("alert")).toBeTruthy());
    });

    it("does not refetch when switching back to a loaded page", async () => {
      render(<App />);
      await waitFor(() => expect(screen.getByText(`${RECORDS.length} drillholes`)).toBeTruthy());
      const mapRequests = () => fetch.mock.calls.filter(([url]) => String(url).includes("/api/exploration-map"));
      expect(mapRequests()).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: "Techno Map" }));
      fireEvent.click(screen.getByRole("button", { name: "Exploration Map" }));
      await act(async () => {});

      expect(mapRequests()).toHaveLength(1);
      expect(screen.getByText(`${RECORDS.length} drillholes`)).toBeTruthy();
    });
  });

  describe("manual refresh", () => {
      it("keeps the signed-in account across map switches and refreshes", async () => {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = vi.fn((url, options) => String(url).endsWith("/api/me")
          ? Promise.resolve(Response.json({ username: "jsmith", account: "jsmith" }))
          : originalFetch(url, options));
        render(<App />);
        for (const name of ["Exploration Map", "Techno Map"]) {
          fireEvent.click(screen.getByRole("button", { name }));
          await waitFor(() => expect(refreshButton().disabled).toBe(false));
          fireEvent.click(refreshButton());
          await waitFor(() => expect(refreshButton().disabled).toBe(false));
          expect(screen.getByRole("button", { name: "User account" }).textContent).toBe("JS");
        }
        expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/api/me"))).toHaveLength(1);
      });

    const refreshButton = () => screen.getByRole("button", { name: "Refresh map data" });
    const technoRequests = () => fetch.mock.calls.filter(([url]) => String(url).includes("/api/techno-map"));

    // The page plus the toast region App normally provides.
    async function renderLoadedTechnoMap() {
      const result = await renderTechnoMap(() => <><TechnoMap /><ToastContainer /></>);
      await waitFor(() => expect(refreshButton().disabled).toBe(false));

      return result;
    }

    it.each([["Exploration Map", DrillMap], ["Techno Map", TechnoMap]])(
      "sits in the %s header, followed by the base map switcher and the drillhole count",
      async (_title, Page) => {
        const { container } = await renderPage(Page);
        const count = container.querySelector(".map-header strong");
        const switcher = refreshButton().nextElementSibling;

        expect(switcher.contains(screen.getByRole("button", { name: "Base map" }))).toBe(true);
        expect(switcher.nextElementSibling).toBe(count);
        expect(count.textContent).toMatch(/^\d+ drillholes$/);
        expect(container.querySelector(".map-header").contains(refreshButton())).toBe(true);
        expect(container.querySelector(".map-viewport").contains(refreshButton())).toBe(false);
        expect(screen.getAllByRole("button", { name: "Refresh map data" })).toHaveLength(1);
      },
    );

    it("uses the circular two-arrow icon", async () => {
      await renderPage(TechnoMap);
      const icon = refreshButton().querySelector('svg[data-icon="refresh"]');

      // Two arcs and two arrow heads.
      expect(icon.querySelectorAll("path")).toHaveLength(4);
      expect(refreshButton().querySelector("img")).toBeNull();
    });

    it("spins only the icon while the request runs, then stops", async () => {
      await renderLoadedTechnoMap();
      let respond;
      globalThis.fetch = vi.fn(() => new Promise((resolve) => { respond = resolve; }));
      const iconClass = () => refreshButton().querySelector("svg").getAttribute("class");

      fireEvent.click(refreshButton());

      expect(iconClass()).toContain("motion-safe:animate-spin");
      expect(refreshButton().className).not.toContain("animate-spin");

      await act(async () => respond({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(RECORDS)) }));
      await screen.findByText(MAP_DATA_MESSAGES.refreshed);

      expect(iconClass()).not.toContain("animate-spin");
      expect(refreshButton().disabled).toBe(false);
    });

    it("says the backend errored, not that it is unavailable, on HTTP 500", async () => {
      await renderLoadedTechnoMap();
      globalThis.fetch = vi.fn(() => Promise.resolve({
        ok: false,
        status: 500,
        text: () => Promise.resolve("Microsoft.Data.SqlClient.SqlException: A network-related error..."),
      }));

      fireEvent.click(refreshButton());

      await screen.findByText("Backend error (HTTP 500). Showing cached data.");
      expect(screen.queryByText(/Backend unavailable/)).toBeNull();
      expect(screen.queryByText(/SqlException/)).toBeNull();
    });

    it("asks the backend, updates the map and IndexedDB, and confirms", async () => {
      const { container } = await renderLoadedTechnoMap();
      const fresh = [{ holeId: "NEW-1", x: 418200, y: 4894200, holePurpose: "PRODUCT", category: "producer" }];
      globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify(fresh)) }));

      fireEvent.click(refreshButton());

      await screen.findByText(MAP_DATA_MESSAGES.refreshed);
      expect(technoRequests()).toHaveLength(1);
      expect(technoTooltipFor(container, "NEW-1", fresh)?.dataset.hole).toBe("NEW-1");
      expect(drawnMarkerCount(container)).toBe(1);
      await waitFor(async () => {
        expect((await readCachedDataset(DATASET_IDS.technoMap)).records).toEqual(fresh);
      });
    });

    it("keeps the drillholes visible while refreshing and ignores repeat clicks", async () => {
      const { container } = await renderLoadedTechnoMap();
      globalThis.fetch = vi.fn(() => new Promise(() => {}));

      fireEvent.click(refreshButton());
      fireEvent.click(refreshButton());
      fireEvent.click(refreshButton());

      expect(technoRequests()).toHaveLength(1);
      expect(refreshButton().disabled).toBe(true);
      expect(drawnMarkerCount(container)).toBe(RECORDS.length);
    });

    it("keeps the data and stays usable after a failed refresh", async () => {
      const { container } = await renderLoadedTechnoMap();
      globalThis.fetch = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));

      fireEvent.click(refreshButton());

      await screen.findByText(MAP_DATA_MESSAGES.showingCached({ kind: "network" }));
      expect(drawnMarkerCount(container)).toBe(RECORDS.length);
      expect(refreshButton().disabled).toBe(false);
      expect((await readCachedDataset(DATASET_IDS.technoMap)).records).toEqual(RECORDS);
    });

    it("preserves the current pan and zoom", async () => {
      const zoomed = { scale: 12, translateX: -340, translateY: 125 };
      writeMapView("techno-map", zoomed);
      const { container } = await renderLoadedTechnoMap();

      fireEvent.click(refreshButton());
      await screen.findByText(MAP_DATA_MESSAGES.refreshed);

      expect(container.querySelector(".map-canvas").style.transform)
        .toBe("translate(-340px, 125px) scale(12)");
    });
  });
});
