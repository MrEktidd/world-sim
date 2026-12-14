# World Sim — Alpha 0.3.0 — Natural resources and economic foundations

World Sim is a local-first ancient civilization strategy game built on the WorldBuilder globe. In **Dawn of Civilization** you survey an Azgaar world, pick a site and found a nation. You can inspect your territory, population, workforce and capital inventory, advance the calendar and continue a saved campaign. The economy and other nations are future work.

**[Play World Sim in your browser](https://mrektidd.github.io/world-sim/)**

## Run and play

Serve this directory with `python3 -m http.server 8080` and visit http://localhost:8080 in a modern WebGL 2 browser. No build step, account or API key is required. For static hosting such as GitHub Pages, serve the repository root over HTTPS.

1. Select **New campaign from Azgaar** and choose a Full JSON export. Optional Rivers, Routes, Markers and Zones GeoJSON files can accompany it. Dawn masks imported nations, provinces, settlements, population and routes.
2. In world creation, name your campaign, choose whether to retain culture and religion layers, and configure planetary radius using the live land-coverage preview or **Fit landmass to planet**. Configure geological resources, then ecosystems. Review the species preview before entering the globe.
3. Enter a nation name, color and capital in **Nation**. Click land to inspect a cell and preview the claim. On mobile, tap the globe and return to Nation. Confirm with **Found nation**.
4. Select the capital in the overview to inspect it. Click the nation link for geography, population and resources. Use **Chronicle** to read the founding event. Resume time at 1×, 2×, 5× or 10×. Population and goods remain fixed in this release.
5. Campaigns autosave in this browser's IndexedDB. Use **Save** or Ctrl/Cmd+S to flush pending changes. **Export .world** makes a portable backup. **Campaigns → Open** continues a local save. Importing an archive creates a separate copy. Back up before clearing site data.

Full JSON needs valid polygons, land classification and cell neighbors. Cells GeoJSON works only when it supplies the necessary data. Raster-only worlds cannot start Dawn. A compatible WorldBuilder archive supplies geography and resource settings for a new campaign. Authoring history and imported populations do not become game history or inhabitants.

The service worker installs the application shell on localhost or HTTPS. Reopen a previously loaded campaign offline in the same browser. Optional textures and backgrounds depend on prior asset caching. Source files stay local. Limits are 384 MiB per file, 576 MiB of combined sources and 640 MiB per expanded archive. Memory and browser storage limits also apply.

## Development

Use Node 22 or newer. Run `npm test` for the Node suite and `npm run benchmark:world` for a 300,000-cell synthetic import and simulation benchmark. For browser checks, start the server above, install Playwright with `npm install --no-save --package-lock=false playwright@1.56.1`, and run `npm run test:browser`. The driver uses Chrome by default. Set `WORLDBUILDER_CHROMIUM` to a Chromium executable or `WORLDBUILDER_TEST_URL` to another local server. The suite retains a standalone renderer regression fixture and exercises the current campaign UI. Older Studio smoke scripts are historical fixtures.

See [the simulation guide](docs/simulation.md), [legacy data notes](docs/world-data.md), [material credits](docs/materials.md), [Spectral license](assets/fonts/Spectral-OFL.txt) and [fflate license](src/vendor/fflate-LICENSE.txt).

## Alpha 0.2.1 — Campaign onboarding

New and unfounded campaigns configure planetary scale and natural resource generation before entering the globe. The preview uses imported geography and the gameplay resource generator. At this version, radius changed physical distances and area, not the imported coastline or land fraction; Alpha 0.2.3 adds fixed-land-scale placement. Frequency, size, richness, per-resource overrides and layout are retained. Canceling initial setup does not create a campaign. Founded campaigns skip setup. Select land or use the suggested site button in Nation, enter names and confirm founding. Reopen an unfounded campaign from the launcher to adjust settings.

## Alpha 0.2.3 — Planet fit

The default for new worlds preserves imported map scale approximately by rescaling longitude and latitude against the source radius. Larger planets show more surrounding ocean; land percentage uses spherical polygon area. Fit landmass finds the minimum radius that fits the mapped land and lakes without clipping; when needed, it compresses only the surrounding ocean-only margins and retains all source cells. Shared edges are subdivided where the piecewise projection bends them. This is an angular rescaling, not a distortion-free spherical projection. Disable fixed land scale to keep the old constant angular coverage behavior. Existing founded campaigns remain unchanged. Placement is saved in planet settings and applied to derived geography, never the source cache.

## Alpha 0.2.4 — Polar buffers

Fixed-land-scale world creation keeps land and lakes between 60° S and 60° N, and all imported ocean cells between 75° S and 75° N. Unmapped polar caps are ocean. Fit landmass accounts for these limits and can increase the minimum radius; only outer ocean margins may compress. Unfounded campaigns recalculate placement when reopened in setup; founded campaigns retain their saved coordinates. The legacy unchecked fixed-land-scale mode retains the original projection.

## Alpha 0.2.41 — Shared coastline and map overlays

Physical, Resources, and the thematic maps share the procedural coastline at every zoom level. Regional territory fills use the projected cell polygons, with the globe clipping coastal fills to land. The orbital view uses cached map textures. Political border lines separate land territories, while the shoreline defines their seaward edge.

## Alpha 0.2.42 — Smoother globe navigation

Auto reduces the globe and projected cell fill resolution together during camera movement and adjusts it using recent frame times. Auto and Performance trim fine terrain shading during motion. Coastline and cell geometry stay aligned, and the globe restores its stationary detail after the camera settles. High keeps full detail during motion.

## Alpha 0.2.5 — Geographical Detail & Hydrology

In world creation, **Generated lakes** lets you choose abundance, size distribution and a seed offset, or turn generation off. Generation uses the imported world seed, elevation and available precipitation. It favors low terrain and wetter regions, with the existing drainage solver contributing river spill basins. Imported waters are preserved.

Generated lakes are saved as geographic features with irregular shorelines. The globe fades them in based on projected size, so large lakes can appear from orbit and small ponds emerge as you get closer. In the inspector, hover or click a lake to identify the water beneath the pointer. Cells report land and water coverage. Territory area, founding eligibility and resource reports use that coverage and the lake footprint.

The save stores the lake catalog alongside the planet settings. Reloading rebuilds the lookup and area estimates from the saved shoreline parameters. Mixed-cell coverage is a numerical estimate on the sphere. Generated shorelines are static and represent basin shapes at map scale. The release does not simulate rainfall, erosion, changing water levels or new river networks.

## Alpha 0.2.51 — Random resource settings

During campaign setup, **Randomize resource settings** rolls Frequency, Size, and Richness for the profile shown in the sliders. It refreshes the preview, and you can still adjust the values before starting. Use **Reroll distribution** to change deposit locations while keeping the slider values.

## Alpha 0.2.52 — Terrain material recovery

The original photographic rock, cliff, snow, grass and canopy materials and signed elevation atlas are retained. Terrain materials begin loading when a campaign opens, retry failed layers without reloading successful ones, and show their loading status. Bundled terrain assets are cached when available for offline use. The elevation loader accepts both gzip and already-decoded responses. Browser regression coverage checks that elevation and photographic textures change actual globe pixels and recover from transient download failures.

## Alpha 0.2.53 — Interface and resource presets

During campaign setup, **Randomize all together** rolls one set of Frequency, Size, and Richness values for all resources and clears any overrides. **Randomize each resource** rolls a separate set for each resource. Both refresh the preview, and you can edit the results before starting. **Reroll distribution** changes deposit locations while keeping the slider values.

The charcoal UI has live **UI transparency**, **UI blur** and **Highlight color** controls under Settings → Appearance. Preferences stay in this browser across campaigns. The slider sets floating surfaces to 10–90% transparency. Perimeter bars use one tenth of that amount, and docked panels sit halfway between them. Set blur to 0 to disable backdrop filtering. Shared surface and interaction tokens live in `src/game-ui/identity.css`, with preference handling in `appearance.js`.

## Alpha 0.2.6 — Navigation and interaction

Choose a department in the rail. The dock opens with its categories and nested pages in a vertical column beside the selected page. Each page has a default width, and dragging the dock edge saves a width for that page. Nation, Territory and Chronicle are available throughout the campaign. Founding unlocks the workforce, stockpile and holdings pages. Panel widths, collapse preferences and each department's last page stay in this browser. They do not change campaign saves or portable archives.

Select a location or entity on the globe to use the right inspector while keeping the current management page. Pin the inspector to keep its selection during ordinary map clicks. Explicit actions such as search results and inspector links can still open a new selection. Right-click a spot on the globe to inspect it, measure from it or copy its coordinates. Use Search or Ctrl+K (Cmd+K on macOS) to find pages, settings, nations and settlements.

Page availability and navigation metadata live in `src/game-ui/departments.js`. Globe actions declare their availability in `src/game-ui/context-menu.js`. Search accepts result providers, and reusable controls use the existing theme tokens.

## Alpha 0.3.0 — Natural resources and economic foundations

Use **Global abundance** to scale every resource, even after randomizing them individually. The category slider follows the preview selection. Customize a species and set richness to zero to disable it. **Reroll selected** changes just that resource. World defaults, randomization, reset and world rerolls span both steps.

Diversity affects how many species can be native to the planet. Higher isolation makes their ranges more restricted. Guarantee mode allows a small population wherever habitat is suitable, while honoring zero abundance. It can override low diversity. Freshwater species occupy lakes and marine species occupy seas. Supplemental lakes appear after setup.

In **Resources**, search for a resource or a group. Expand a group to choose individual layers. A group checkbox toggles the whole category even when searching. Brighter colors indicate higher relative abundance or geological potential. Overlapping layers blend. Inspect a point to read current abundance / carrying capacity and suitability. Capitals show nearby peaks. Nation reports estimate the share of land with at least 10% of the reference abundance or reserve index.

See [resource architecture](docs/resources.md) for the catalogue, persistence contract, generation model and limitations.
