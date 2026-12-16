# Changelog

Every version of the Drilling Map website, newest first. The version format
and when to bump each part are in [VERSIONING.md](VERSIONING.md). Write each
entry for the people using the site: what they can now do, or what got fixed.

## 1.4.0.0 - 2026-12-16

- The account card now always shows when your Windows sign-in was last verified: the time the server checked your account and group, not when you logged in to Windows. The server also reports that the sign-in was verified.

## 1.3.0.1 - 2026-12-16

- The Exploration Map's year (still 2026) is now a server setting, so a new drilling year needs no code change. The map shows the same holes as before.

## 1.3.0.0 - 2026-12-16

- Only members of the allowed Windows (Active Directory) groups can now use the site. You sign in automatically with your Windows account. If you are not in a group, an Access denied page shows your account; ask IT to add you, then sign out of Windows and back in.
- Once your access has been confirmed, the maps still open from their saved copy when the server cannot be reached.

## 1.2.3.0 - 2026-12-14

- Both maps show an open hand for navigation and a closed hand while dragging. Both hands have thin black outlines. Holes, menus and buttons use a white arrow. Measuring, selecting holes and cropping screenshots show a black crosshair immediately. Press Esc to leave a tool. Area selection keeps its green dashed rectangle.

## 1.2.2.0 - 2026-12-13

- The account card now signs you in with Windows when running the site locally on Windows.

## 1.2.1.0 - 2026-12-13

- The account card now shows “Developer” as a temporary access level for everyone signed in. Your permissions stay the same.

## 1.2.0.0 - 2026-12-13

- Open your initials in any page header to see your signed-in account, domain and last verification time when available.

## 1.1.7.3 - 2026-12-13

- Added a single command for local checks and an optional warning that
  blocks common database passwords from being committed. Map behavior is unchanged.

## 1.1.7.2 - 2026-12-13

- Added checks for filtering, tooltips and drawing 5,000 holes on the
  Exploration Map. Map controls and hole positions stay the same.

## 1.1.7.1 - 2026-12-13

- No visible change. The two maps now share one stylesheet for everything
  they style the same way, so a change to the header, toolbar, panels or scale
  bar is made once for both.

## 1.1.7.0 - 2026-12-13

- Exploration Map: panning, zooming and showing or hiding layers are now as
  smooth as on the Techno Map, even with thousands of holes. The holes are
  drawn the same way the Techno Map draws them, so they look, sit and colour
  the same as before.
- Exploration Map: hovering or clicking a hole works as on the Techno Map. The
  pointer turns into a hand over a hole, and the hovered or pinned hole gets a
  ring. Holes can no longer be reached one by one with the Tab key.

## 1.1.6.1 - 2026-12-13

- No visible change. The Techno Map's canvas marker layer is now shared map
  code, ready for the Exploration Map to draw its holes the same faster way.

## 1.1.6.0 - 2026-12-12

- Drilling Details and Drilling by Rig: when the server cannot be reached,
  the message now says "Unable to connect to the dashboard API." instead of
  "Failed to fetch", and a request that gets no answer stops after 60 seconds
  instead of loading forever.
- The maps no longer run the dashboard's tooltip tracking on every pointer
  move after a dashboard has been opened.

## 1.1.5.4 - 2026-12-12

- No visible change. The dashboard charts are now one file each, and the
  figures the dashboard works out itself (month totals, rig stacks, rate
  percentages, donut labels) are checked automatically.

## 1.1.5.3 - 2026-12-12

- No visible change. The Exploration Map and Techno Map database queries are
  now kept as .sql files, unchanged, so they can be opened and run in SSMS.

## 1.1.5.2 - 2026-12-12

- Drilling Details and Drilling by Rig: when a dashboard opens with nothing
  cached on the server, its charts now share one database query instead of
  each starting its own. The figures are unchanged.

## 1.1.5.1 - 2026-12-12

- No visible change. The PNG/SVG map export now shares one frame (base map,
  grid, measurement, title, scale bar) between both maps; exported files are
  byte-for-byte the same as before.

## 1.1.5.0 - 2026-12-12

- Exploration Map: the Screenshot button now shows the same rounded camera
  icon as the Techno Map. Both maps now share one toolbar.

## 1.1.4.6 - 2026-12-12

- No visible change. Placing drillholes on the base map is now one shared
  calculation for both maps, and always uses the selected base map's corners.

## 1.1.4.5 - 2026-12-12

- No visible change. The white coordinate grid, the Layers panel and the base
  map setup are now one shared copy for both maps; each map keeps its own
  grid labels (metres on the Exploration Map, kilometres on the Techno Map).

## 1.1.4.4 - 2026-12-12

- No visible change. Panning, zooming, clicking on the map, loading the
  drillholes and remembering the chosen base map and layers now use one shared
  copy for both maps. As before, the Techno Map keeps its zoom after a browser
  refresh and the Exploration Map starts from the full view.

## 1.1.4.3 - 2026-12-12

- No visible change. The Refresh and Base map buttons, the scale bar, the
  measuring line, the map loading notices and the map image itself are now
  one shared copy used by both maps.

## 1.1.4.2 - 2026-12-12

- No visible change. The Exploration Map and Techno Map now share one copy of
  their zoom, measuring and scale-bar code, so a fix to either applies to
  both maps.

## 1.1.4.1 - 2026-12-12

- No visible change. Where known holes land on every base map of both maps,
  down to a millionth of a pixel, is now recorded and checked automatically,
  so the upcoming map clean-up cannot move a hole.

## 1.1.4.0 - 2026-12-12

- Exploration Map and Techno Map load much faster after the first visit: the
  server keeps the drillholes for 5 minutes instead of querying the database
  every time. The Refresh button still fetches the latest data straight from
  the database.

## 1.1.3.2 - 2026-12-12

- No visible change. The Techno Map's automated checks for hovering,
  clicking and hiding markers were fixed to match the real base map size, so
  they protect the upcoming map clean-up.
- No visible change. The dashboard figures (weekly metres, cumulative against
  target, % cored, averages, donuts and holes drilled) are now checked
  automatically against a fixed sample. A later change cannot shift them
  without that check failing.

## 1.1.3.1 - 2026-12-09

- The sidebar has new icons for Exploration Map, Techno Map, Drilling Details
  and Drilling by Rig. With the sidebar collapsed, hovering an icon shows the
  page name.
- The measure tool on both maps snaps to the Pilot Factory, Mud Pit and
  marker points.
- New Pilot Factory and Mud Pit icons on both maps and in the Layers panel.

## 1.1.3.0 - 2026-11-16

- Exploration Map now matches the Techno Map: the toolbar sits bottom-right,
  and a Layers panel top-right hides producers, drillholes, drill rigs and
  deviation lines. The GT, Redox, Drillhole Types and Overlays legend sits
  top-left, one section per row. The compass is gone.
- Exploration Map area select: drag a box or Ctrl+click holes to list them in
  a table of the exploration fields, which filters, sorts, hides columns and
  exports to Excel or CSV.
- Exploration Map details now open in the same tooltip as the Techno Map: on
  hover, or pinned with a click.
- Techno Map: upload a wellfield Excel to draw production-cell hexagons. The
  Upload button opens a small window to choose, drop, replace or remove the
  file, and cell corners snap to the drilled wells. The Hexagons layer only
  appears in Layers and the legend once a file is uploaded.
- The "Legends" panel is now called "Layers" on both maps, with two groups:
  Drillhole Types and Overlays (deviation lines, drilling in progress,
  hexagons).
- Both maps zoom more smoothly with the wheel and stop at a 5 m scale bar.
- The sidebar header is one large button that collapses and expands it. The
  New Year greeting button is gone from the sidebar.

## 1.1.2.0 - 2026-11-12

- The Techno Map no longer offers a "Technological cells" layer. Only the old
  demo dataset had cell outlines, so the checkbox never showed anything on
  real data.
- The demo datasets for the Techno Map and the dashboards are gone. Both
  always read the backend.
- Code and documentation cleanup with no other visible change.

## 1.1.1.1 - 2026-11-12

First numbered version. What the website does today:

- Exploration Map: drillholes by GT band on the Redox, Geological or White
  Grid map, with measurement, map export (PNG/SVG) and a help dialog.
- Techno Map: drillholes by type on the Geological or White Grid map, layer
  filters, measurement, map export and a help dialog.
- Techno Map selection: Ctrl+click or the area tool selects holes. The
  selection table filters, sorts, hides columns and exports to Excel or CSV,
  and stays fast with 5,000 holes selected.
- Drilling Details and Drilling by Rig dashboards.
- The sidebar shows the backend status and this version number.
