# Handoff

Last updated 2026-12-16. Branch `access/windows-access` version 1.3.0.0: the access commits of `codex/windows-access` rebased onto `main` (cursors merged as #27), then fixed after review.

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

**Scope now:** The account feature covers all four headers. Other review work stays limited to the two maps.

## Done

### Open access with a Windows account card

Authentication.Mode in backend/appsettings.json is Open. No group configuration. The account card uses a separate GET /api/me challenge and retains the original display-only Developer label. No group restrictions, audit database, offline grants or sign-in are required. Earlier restricted-mode instructions below are historical until rollout. Restart the API after a mode change.

The full frontend check passed with 1,016 tests. Debug backend build and 93 tests passed. Both Chrome and Edge showed a populated Windows account card at localhost:5173 with the development API on port 5236. The drilling database host did not resolve on the current network and data requests returned 503.

### Automatic Windows access and offline map reading

Commits 4660f4b, a6cdc6f and ec94664 protect the API, replace the display-only role with SQL permissions and gate all four pages. See [Windows access](WINDOWS-ACCESS.md) for the flow, setup, file list and limitations. No migration was applied. The drilling database, dashboard maths and mapping coordinates are unchanged.

Frontend lint, typecheck, 1,015 tests and production build passed. Backend Release build and 92 tests passed. Chrome loaded synthetic map data offline after a full reload and locked the screen on 403. Local Kestrel challenged anonymous access and kept health available. NuGet reported existing Pkcs advisories and a failed vulnerability-feed refresh. The dashboard chunk warning remains.

Commit `27a00b1` supersedes the native arrow choice. Both maps use only the
white arrow, open hand, grip and black crosshair. Shared controls and portals
receive the arrow only while a map is open. Unused cursor files remain on disk.
Chrome and Edge checks found no visible index-finger cursor in the tested states.
Lint, typecheck, both builds and all 1,083 tests passed.

Commit `4fefe1c` uses the native arrow on drillholes and map controls. Open and
closed hands keep a 1 px black outline at both densities. The crosshair stays
2 px. The old arrow and pointing-hand SVGs remain unreferenced. Chrome and Edge
passed 72 switches. Both builds, lint, typecheck and all 1,083 tests passed.

Commit `ea431a3` rounds the open, gripping and pointing hands at both densities.
The 24 px size, hotspots and map behavior are unchanged. Chrome previewed all
three designs. Edge decoded all six assets with opaque pixels at the hotspots.
Both builds, lint, typecheck, 1,005 frontend tests and 78 backend tests passed.

Commits `e3f1613` and `7fe5830` centralize both maps' cursors in `frontend/src/shared/map/mapCursor.ts`
and `frontend/src/shared/map/cursors/`. Navigation shows an open hand at every zoom
and a closed hand during pan. Active precision buttons and their overlays show
the crosshair immediately. Escape exits the ruler too. The original green dashed
selection rectangle is restored. Selection, projection and hit tests are unchanged. See the
[cursor audit](frontend/tests/pages/map-cursors.md). The export tests now run
delayed URL cleanup before restoring mocks. Lint, typecheck, both builds,
1,005 frontend and 78 backend tests passed. Headless Windows Chrome and Edge
passed 72 tool cycles after the fix and rendered a 151 by 108 px green rectangle
on both maps. These checks cover computed cursor styles, not the OS pointer.

Commit `aa649a9` fixed local Windows sign-in. Kestrel returned 401 without a challenge
even while health returned 200. Windows Development now negotiates the caller's identity
for the account card. Restart after authentication configuration changes. Production
still defaults to host authentication. Chromium on localhost:5173 and .NET both verified
the actual Windows account. The card survived reload. The curl probe remained at 401.
Frontend checks passed with 994 tests. Release build and 78 backend tests passed.

Commit `27c8241` shows Developer in the shared account card for every signed-in user.
Version 1.3.0.0 supersedes this temporary label with server roles.
Lint, typecheck, frontend build and 994 tests passed. A running API locked the Debug executable,
so the backend build and 77 tests were verified in Release without stopping it.

Commit `cc62be5` added the shared avatar and keyboard-accessible account card in
`frontend/src/components/UserAccount/` and `GET /api/me` in
`backend/Controllers/AccountController.cs`. App state keeps the account across navigation
and refreshes. The full checks passed with 994 frontend and 77 backend tests and the
existing warnings. Local Kestrel returned 401 with no-store and limited credentialed
CORS to the configured origin. Browser checks used a synthetic identity for the
success path, including long values at 375px and navigation through all four pages.

PR #23 merged the Phase 3 map checks. See [the production benchmark](frontend/tests/pages/map-benchmark.md) for the 5,000-row run. Both maps stayed below 50 ms in sampled interactions. Existing Vite chunk size and NuGet advisory warnings remain.

The approved local tooling on `tooling/local-checks` includes the root PowerShell runner, frontend check command, README instructions and opt-in settings password check. The runner passed lint, typecheck, both builds, 991 frontend tests and 74 backend tests. A simulated frontend failure stopped the runner and restored the original directory. Six isolated Git hook cases passed. The hook is disabled by default and cannot remove existing credentials.

Exploration regression tests in `frontend/tests/pages/DrillMap/features.test.jsx` exercise filtering, 1,000 hit tests, 5,000 markers and deviation lines. All 991 frontend and 74 backend tests passed, including the unchanged golden projections. Lint, typecheck and both builds passed. The fixture has 149 rows without a Techno category, so 4,851 visible Techno holes is expected.

The [proposed map review checklist](frontend/tests/pages/map-benchmark.md#proposed-map-review-checklist) covers both maps and the manual checks still needed on real data.

Local branch review tightened the Exploration hover assertion. All 1,000 sampled marker centres must resolve to the expected feature keys after hiding producers. The full checks passed again, with existing warnings unchanged.

Previously merged work follows.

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

The [Techno loading experiment](frontend/tests/pages/map-benchmark.md#techno-loading-experiment) found no material startup gain. The first Techno switch slowed from 93 to 364 ms locally, so both maps remain eager.

## In progress

`access/windows-access` is open for review. It was fixed so that open mode, the default, changes nothing for users:
- Gating runs only in a `VITE_ACCESS_MODE=restricted` frontend build. An open build renders at once and keeps the shared saved copy.
- Data and health requests carry no credentials in open mode, and the API answers them with its old any-origin CORS policy.
- A restricted API refuses to start without `AccountFrontendOrigin`.
- The catch-all error middleware is gone, so controller errors are logged in full.
- `WeeklyGeos.tsx` is back to `main`. `DashboardController` keeps only the one-line permission marker, because the gate denies unmarked endpoints.

`codex/windows-access` is left unchanged as the original.

Access is open locally. Live data verification requires company DNS and SQL connectivity.

## Next steps

1. Verify live drilling data on the company network. For a future restricted rollout only, follow [Windows access setup](WINDOWS-ACCESS.md). Confirm enterprise permissions storage, provision a separate test access database, run the rollback audit check and assign a test SID. Verify IIS, AD, SQL and managed offline settings before rollout.
2. Have the database owner rotate the exposed credential.
3. With VPN and reference data, perform the map review checklist and collect the measurements below.
4. Decide whether production measurements warrant any further performance work.

## Blocked / questions

- No enterprise directory, IIS site or separate permissions database was available for live verification. Offline approval defaults off. There is no drilling write workflow to synchronize.

- Browser screenshots omit OS cursors. Check live hotspots and native fallback at 100% and 200% Windows scaling. Visual previews used synthetic terrain because the app has no satellite layer.

- The database owner must rotate the password tracked in `backend/appsettings.json` and Git history. Never print it. No credentials were changed.
- Three known collars per base map require trusted reference points and real data. Check Exploration on redox, geological and white grid, and Techno on geological and white grid. Golden projections passed offline.
- Without VPN, production cold, cached and manual refresh timings remain unknown. Check first usable render under 2 seconds and each map response under 500 ms. Use a fresh profile to avoid synthetic cached data.
- IIS compression is unverified. No local IIS server configuration was available. Inspect the deployed map responses for Content-Encoding and transfer size with compression accepted before considering a change. No IIS or API edits.
- Keep the fixed 2026 in `backend/Repositories/ExplorationMap/ExplorationMap.sql` unless the owner approves a change.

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

After installing dependencies, run `.\check.ps1` from the repository root for all checks or `npm run check` from `frontend/` for just the frontend. See the [README](README.md#checks) for optional hook setup.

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
