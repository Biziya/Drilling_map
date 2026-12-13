# Handoff

Last updated: 2026-12-13, version 1.1.7.1, `main` at `8a5ae66` (PR #22 merged).

## Goal

**Drilling Programme Maps & Dashboards:** an internal site with four pages:
- **Exploration Map** (`frontend/src/pages/DrillMap`)
- **Techno Map** (`frontend/src/pages/TechnoMap`)
- **Drilling Details** and **Drilling by Rig**, two dashboards built from `frontend/src/pages/WeeklyGeos`

**Stack:**
- **Frontend:** React 19, TypeScript, Vite 7.
- **Backend:** ASP.NET Core (.NET 10) with Dapper, reading SQL Server and hosted on IIS.

The current work is a quality, simplification and performance review done in phases:
1. Analyse and report.
2. Small PRs, one kind of change each, with tests first, a version bump and a CHANGELOG entry.
3. Local guards only, with no CI/CD.

The full report and ranked plan live outside the repo, in the Claude Code plan file `pasted-content-id-7dd8-drilling-moonlit-popcorn.md`.

**Scope now:** only the two maps. The owner said not to touch the dashboards (Drilling Details, Drilling by Rig) any more.

## Done (all merged to `main`)

| PR | What |
|---|---|
| #4 | Fixed 6 failing Techno Map tests (their fixtures assumed ~11 km bounds) |
| #5 | Repo clean-up: stale `frontend/frontend/publish/` deleted, `frontend/publish/` untracked, backend launch config |
| #6 | Backend xUnit project `tests/backend.Tests` (characterization tests for campaign rules and DrillingService) |
| #7 | 5-minute map endpoint cache (`QueryCache`), `?refresh=true` for the manual refresh |
| #8 | Golden hole-position snapshot tests for every base map of both maps |
| #9–#15 | Duplicated map code merged into `frontend/src/shared/map/`: geometry, measurement, scale bar, components, hooks, projection, coordinate grid, toolbar, layer panel, export |
| #16 | Dashboard query cache shared per year; `Hole` immutable; misleading comments fixed |
| #17 | Map SQL moved to embedded `.sql` files (`backend/Repositories/*/*.sql`); one `SqlConnectionFactory` |
| #18, #19 | Dashboard charts split one file per chart; shared request plumbing; tooltip listeners removed when no chart exists |
| #20 | Techno Map canvas marker layer moved to `shared/map/markerLayer.ts` with an injected `MarkerStyle` |
| #21 | Exploration Map draws holes on the canvas. With 5,000 holes: 248 page elements (was 15,233); panning 18 ms per frame (was 272 ms); Show All 33 ms (was 656 ms) |
| #22 | One shared map stylesheet `shared/map/map.css` (scoped under `.map-page`); page CSS keeps only differences. Computed styles verified identical |

**Verification history**
- Claude reported 989 passing frontend tests and clean lint, typecheck and build checks. Backend tests were reported passing with four existing NU1902/NU1903 build warnings. No checks were rerun for this documentation-only handoff.
- PR #21 compared a production baseline with a development build. A single layer toggle still measured 50–100 ms on both development pages. The under-50 ms target needs a comparable production run.

## In progress

Claude stopped on `docs/handoff` after committing this document at `ab25bed`. The checkpoint found no pending edits. The canvas and CSS changes are already on main in `frontend/src/shared/map/markerLayer.ts`, `frontend/src/shared/map/components/DrillholeLayer.tsx` and `frontend/src/shared/map/map.css`.

One Phase 3 proposal remains pending approval. No implementation has started. Wait for the owner's **go** before editing code.

## Next steps

1. After approval, benchmark both maps offline with the same production build, browser, viewport and 5,000-hole fixture from `frontend/tests/pages/TechnoMap/perfDataset.js`. Record filter toggle, Hide/Show All, tooltip and pan timings. Use a separate browser profile.
2. Add Exploration coverage in `frontend/tests/pages/DrillMap/features.test.jsx` alongside the Techno checks in `frontend/tests/pages/TechnoMap/markerLayer.test.js` and `frontend/tests/pages/TechnoMap/selectionScale.test.jsx`. Keep browser timings separate from unit test timings. Verify `frontend/tests/pages/goldenProjection.test.js` without regenerating snapshots.
3. Propose a short map review checklist. Broader ideas remain outside the current map scope pending separate approval. These include a local `check.ps1`, a `frontend/package.json` check script, a credential guard and correcting the stale no-backend-tests claim in `README.md`.
4. **Optional, not started:**
   1. P3: response compression for the map API. First check whether IIS already compresses.
   2. P7: lazy-load the Techno Map page. Measure first.
5. **Owner decisions or manual work:**
   1. Rotate the database password. It is committed in `backend/appsettings.json` and in git history. Never print it.
   2. Check 3 known holes on each base map, on both maps.
   3. When VPN access returns, measure cold, cached and manual refresh requests for both maps. Check first usable render against 2 seconds and API responses against 500 ms.
   4. Leave the fixed 2026 in `backend/Repositories/ExplorationMap/ExplorationMap.sql` unless the owner approves a change.

## Decisions & gotchas

- **Do not change:**
  - The SQL schema, and `dbo.DRILLING_PROGRESS` (read-only, owned by others).
  - Campaign rules and targets in `backend/appsettings.json`. They mirror the Power BI DAX, and dashboard numbers must keep matching Power BI.
  - The API routes `/api/exploration-map`, `/api/techno-map`, `/api/Dashboard/*` and `/api/health`, and their response shapes.
  - Coordinate/UTM conversion and base-map bounds. Holes must not move by a pixel; the golden snapshot tests guard this.
  - `frontend/public/web.config` (IIS).
  - `backend/Sql/Reconcile.sql`.
- **No CI/CD.**
- **Dashboards are off limits** at the owner's request. Bugs B2–B6 from the report (selection shading, week range, KPI filter mix, modal focus, missing-year 500) were deliberately skipped.
- **Keep** the map export, the measurement tool, the hexagon upload and `NewYearGreeting`. The owner decided this.
- **Map bounds are always required** in `src/shared/map`. Never default them: the Exploration (redox) and Techno (geological) maps cover different rectangles.
- **No page imports another page.** Shared map code goes in `src/shared/map` and takes page values as arguments. `tests/pages/pageIndependence.test.js` enforces this, and also checks that `shared/map/map.css` stays under `.map-page`.
- **CSS order matters.** Each page imports `shared/map/map.css` before its own stylesheet. `.marker-symbol--small` stays in each page file on purpose: on the Techno Map it must come after the polygon rules.
- **Canvas markers:**
  - Each feature has a `sprite` key. On the Techno Map it is the marker kind. On the Exploration Map it is `shape:gtColour` (for example `triangle:#22c55e`) or `rig`.
  - The page tests read the canvas through `frontend/tests/pages/TechnoMap/canvasMap.js`, which serves both maps.
  - Holes can no longer be reached one by one with Tab, on either map.
- **The database needs the corporate VPN.** Without it every data endpoint returns 500, and `/api/health` works. The dev origin `localhost:5173` holds 5,000 fake perf holes in IndexedDB; the first successful API load replaces them.
- **Windows specifics:**
  - Many files are CRLF. Scripted edits must normalise line endings.
  - Python is not installed; use node for scripts.
- **Workflow** Update `HANDOFF.md` and commit each completed step with a clear message. Use one change per PR and let the owner merge. For website changes follow `VERSIONING.md`, run the appropriate version bump from `frontend/` and fill in the root `CHANGELOG.md` entry.

## How to run/test

Frontend, from `frontend/`:

```
npm install
npm run dev          # http://localhost:5173
npm run lint
npm run typecheck
npm test             # vitest, single run
npm run build
npm run preview      # serve the production build after npm run build
```

Backend, from `backend/`. It needs VPN for data.

```
dotnet restore
dotnet run --launch-profile http   # http://localhost:5236, Swagger at /swagger in Development
dotnet build
```

Backend tests, from the repo root:

```
dotnet test tests/backend.Tests
```
