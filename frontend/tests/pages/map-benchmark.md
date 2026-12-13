# Map interaction benchmark

## Proposed map review checklist

- [ ] Run the manual checks in [HANDOFF.md](../../../HANDOFF.md#how-to-runtest). Verify `goldenProjection.test.js` passes without updating its snapshots.
- [ ] Check three known collars and deviation endpoints on each supported base map. Compare tooltip and exported positions after zoom and pan.
- [ ] On both pages, exercise hover, pin, Ctrl+click, box selection, measurement, Hide/Show All and PNG/SVG export. Check Techno hexagon upload and Excel/CSV selection export.
- [ ] Repeat the benchmark below after rendering changes. Investigate interactions at or above 50 ms and regressions against the same device and browser.
- [ ] With network access, check cold load, cached navigation and manual refresh on both maps. Verify fresh data replaces cached rows and record usability time and API timings.

## Production results

On 2026-12-13, a local production build of 1.1.7.1 ran in isolated headless Chromium at 1280 × 720. Both map requests returned the same 5,000 rows from `TechnoMap/perfDataset.js` via a temporary loopback server. Exploration showed 5,000 holes. Techno showed 4,851 after its category rules. This fixture exercises density and omits GT readings.

| Median time in ms | Exploration | Techno |
| --- | ---: | ---: |
| Producer off | 33 | 33.5 |
| Producer on | 33 | 34 |
| Hide All | 33.5 | 33.5 |
| Show All | 33 | 33 |
| Open tooltip | 33.5 | 33 |
| Pan frame | 17 | 17 |

## Repeat locally

1. Build with `npm run build` from `frontend/` using a loopback API origin. Serve the build and mock both map endpoints with `buildPerfDataset(5000)`. Use a fresh browser profile so synthetic data stays out of normal IndexedDB caches.
2. Open each page at its default base and zoom. Wait for the count and markers. Run six cycles of Producer off/on and Hide All/Show All, starting each action on an animation frame. Measure from dispatch through the second animation frame. Repeat six times for hover, moving away between samples and checking the tooltip shows a fixture ID (here `PERF-04414`).
3. Zoom in once, drag 80 px horizontally over 40 frames and verify the map transform changed. Record the median interval between frames.

All sampled actions took 35 ms or less on this run. The two-frame method includes display scheduling and has a floor near 33 ms at 60 Hz. These are synthetic event timings. They cannot establish physical input latency, real API performance or cold page load times.

## Techno loading experiment

Keep the eager import in `src/App.tsx`. On 2026-12-13 an in-memory Vite build tried `React.lazy` with a Suspense boundary around Techno only. Initial JS plus CSS shrank by 10,382 gzip bytes. Exploration startup was effectively unchanged and the first Techno switch slowed down.

| Median over 12 runs per build | Current | Lazy |
| --- | ---: | ---: |
| Exploration navigation to two frames after first marker draw | 110.5 ms | 110 ms |
| Techno click to populated count and sized canvas plus one frame | 93 ms | 364 ms |

The two 1.1.7.2 builds alternated in fresh 1280 × 720 frames in the same Chromium session. Both used the same loopback fixture with HTTP caching disabled and warm IndexedDB. Network transfer was local and uncompressed. Revisit if real first-visit timings show a bottleneck.
