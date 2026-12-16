# Drilling Map

An internal website for following the drilling programme. It has four pages:

- Exploration Map: one year's exploration drillholes (2026, set by `ExplorationMap:Year` in `backend/appsettings.json`) coloured by GT band, on the redox, geological or white grid base map.
- Techno Map: technological wells by type, with layer filters, a selection table and Excel/CSV export.
- Drilling Details and Drilling by Rig: weekly metres, targets, coring, deviation and recovery charts (the former Power BI report).

Both maps can measure distances and export a dragged area as PNG or SVG.

The repository has two parts:

- [`backend/`](backend/README.md): ASP.NET Core API (.NET 10, Dapper, SQL Server).
- [`frontend/`](frontend/README.md): React + TypeScript site built with Vite.

## Access

Only members of the Active Directory groups listed in `Auth:AllowedGroups` (backend settings) can use the site. Windows proves who you are; nobody types a password. Everyone else sees an Access denied page that names their account. The API enforces it, and the check is off when running locally. See [backend/Auth/README.md](backend/Auth/README.md).

## Running it locally

Start the API (listens on `http://localhost:5236`):

```bash
cd backend
dotnet run
```

Then the website, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

`frontend/.env` points the site at `http://localhost:5236`. The API needs network access to the SQL Server named in `backend/appsettings.json`; without it the pages load but show the backend as offline.

## Checks

Run every check before opening a PR, from the repo root:

```powershell
.\check.ps1
```

It runs `npm run check` in `frontend/` (lint, typecheck, tests, build), then `dotnet build` in `backend/` and `dotnet test tests/backend.Tests`, and stops at the first failure. Each step can also be run on its own.

To opt in to the local password check, run `git config core.hooksPath .githooks` once per clone. This replaces the active hooks directory for this clone. The hook checks added lines in `appsettings*.json` for common nonempty `Password` and `Pwd` values in SQL connection strings and JSON fields. It cannot detect every secret. Keep credentials outside Git.

Before a map change, read the [map review checklist](frontend/tests/pages/map-benchmark.md#proposed-map-review-checklist).

## Versioning

The website version is in [VERSION](VERSION) (`MAJOR.MINOR.PATCH.BUILD`, for example `1.1.1.1`) and is shown in the sidebar. Every merge to `main` that changes the website bumps it and adds an entry to [CHANGELOG.md](CHANGELOG.md). [VERSIONING.md](VERSIONING.md) explains which part to bump and how.

## Rules

**Do not change:**
- The SQL schema or `dbo.DRILLING_PROGRESS`. The table is read-only and owned by another team.
- The campaign rules and targets in `backend/appsettings.json`. They mirror the Power BI DAX, and the dashboard numbers must keep matching Power BI.
- The API routes `/api/exploration-map`, `/api/techno-map`, `/api/Dashboard/*`, `/api/health` and `/api/me`, or the shape of their responses. Adding a field is fine.
- The coordinate (UTM) conversion or the base-map bounds. Holes must not move by a single pixel; the golden projection tests guard this.
- `frontend/public/web.config` (IIS) and `backend/Sql/Reconcile.sql`.

**Keep:**
- Map export, the measurement tool, the hexagon upload and `NewYearGreeting`.
- The dashboards (Drilling Details, Drilling by Rig) as they are. Only change them when the owner asks.

**How the code fits together:**
- **Map bounds are always passed in.** Code in `src/shared/map` never gives them a default, because the Exploration Map (redox) and the Techno Map (geological) cover different areas.
- **No page imports another page.** Code both maps use goes in `src/shared/map` and takes page values as arguments. `tests/pages/pageIndependence.test.js` enforces this.
- **CSS order matters.** Each page imports `shared/map/map.css` before its own stylesheet.
- **Access is checked by the API**, by AD group (`Auth:AllowedGroups`). Every frontend request sends Windows credentials, so CORS must name the exact site origin (`AccountFrontendOrigin`); "any origin" cannot be used. See [backend/Auth/README.md](backend/Auth/README.md).
- **The database needs the company network or VPN.** Without it every data endpoint returns 500, while `/api/health` still works.

**Workflow:**
- One change per pull request, and the owner merges.
- Every website change bumps [VERSION](VERSION) and adds a [CHANGELOG.md](CHANGELOG.md) entry (see [Versioning](#versioning)).
- There is no CI/CD. Run the [checks](#checks) locally before opening a pull request.
- Never commit passwords or other secrets.
