# Map cursor audit

Baseline `ad96c0d`, paths relative to `frontend/src`. Both maps use React,
CSS transforms and a custom canvas layer. The canvas supplies marker hits.
It does not paint the cursor. There is no third-party map library.

The browser reported `crosshair` over the ruler surface and `pointer` over
site buttons during the same measurement. Both box overlays requested their own
native crosshair. A Windows system cursor sample showed a nearly white cross on
white. No SVG cursor, basemap-dependent color, imperative cursor assignment or
stale reset was found. Native appearance varies by system. The white column
includes white-filled hands and arrows with visible borders.

| Tool / state | Baseline file and line | Mechanism and old appearance | White? | New cursor |
|---|---|---|---|---|
| Idle, reset, initial zoom | shared/map/map.css:80–89 | Inherited auto, usually arrow | Sometimes | Open hand |
| Zoomed, wheel or button zoom | shared/map/map.css:89 | Zoom class, native open hand | Sometimes | Grab |
| Pan drag, including ruler pan | shared/map/map.css:90,229 | Drag class, closed hand | Sometimes | Grabbing |
| Drillhole hover, identify, Ctrl+click | pages/DrillMap/DrillMap.tsx:147–148,187–197 and pages/TechnoMap/TechnoMap.tsx:186–187,221–232 | Hit test sets class for shared/map/map.css:141, native pointer | Sometimes | White arrow |
| Pinned info after leaving marker | shared/map/map.css:141 | Hover class clears, viewport cursor | Sometimes | Current tool |
| Site button | components/SiteFeatureOverlay/SiteFeatureOverlay.css:39 | Local pointer overrides inherited tool | Sometimes | White arrow or active precision/drag cursor |
| Area selection idle and drag | components/BoxSelect/BoxSelect.css:9 | Overlay, native crosshair | Sometimes | Black crosshair |
| Measurement and snapping | shared/map/map.css:228 | Viewport class, native crosshair | Sometimes | Black crosshair |
| Screenshot idle and crop drag | components/MapScreenshot/MapScreenshot.css:6 | Overlay, native crosshair | Sometimes | Black crosshair |
| Crop finished, export choices | components/MapScreenshot/MapScreenshot.css:29,65,82 | CSS arrow and pointer | Sometimes | White arrow |
| Zoom, reset, tools, layers | shared/map/map.css:208,397,452,463,487 | CSS pointer | Sometimes | White arrow |
| Legend, layers background, upload panel | components/MapLegend/mapLegend.css:24, pages/DrillMap/DrillMap.css:57, pages/TechnoMap/TechnoMap.css:101,192 | CSS auto | Sometimes | Arrow |
| Header controls | shared/map/components/BaseMapSwitcher.tsx:38,60 and RefreshButton.tsx:17, components/HelpDialog/HelpDialog.tsx:125, components/UserAccount/UserAccount.css:13 | Utility or button pointer | Sometimes | White arrow |
| Table rows, menus, disabled actions | components/SelectionTable/SelectionTable.css:65–286 | CSS pointer, default or prohibited | Sometimes | White arrow |
| Disabled zoom or tool | shared/map/map.css:213 | CSS not-allowed | Sometimes | White arrow |
| Initial data loading | shared/map/components/MapStatus.tsx:39 | Spinner, inherited cursor | Sometimes | Open hand |
| Refresh, export, upload busy | shared/map/components/RefreshButton.tsx:17, shared/map/map.css:225, pages/TechnoMap/TechnoMap.css:149,167 | Disabled/busy button, native wait | Sometimes | White arrow |
| Draw/edit, move, zoom box, resize handles, center overlay | Neither map implements these | None | No | No cursor state |

## Regression checks

Only four cursors are active on map pages. The white arrow also covers shared navigation and portalled controls.

The initial fix left the pointer on the active toolbar button and showed the
open hand only after zooming. Both pages now display the crosshair on the
active tool button as well as its drawing surface. A green dashed rectangle
with 12% fill marks the selected area. Escape exits all three precision tools.

- Switch the ruler, box and crop on and off on each map. Check site icons,
  disabled controls, zoom, reset, drag and Escape. Check the finalized crop dialog.
- Run the two page suites. Exploration selects P-1 and S-1 with the rig hidden.
  Techno adds the second fixture hole without moving the viewport.
- The open and closed hands use a 1 px black outline. The SVG viewBox stays 24 square. The 48-pixel image is used at 2× density.
  Keep both paths identical. Check the crosshair at (12,12) and verify that the
  stroke covers exactly the middle two rows and columns at 1×.
- Browser screenshots omit the operating system pointer. Verify the live hotspot
  and fallback on Windows at 100% and 200%. Vite embeds the artwork in CSS.
  To check native fallback, replace the cursor URLs with invalid images in
  developer tools. Native fallback appearance depends on the OS.
