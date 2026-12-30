# World Sim — Alpha 0.4.391 — The Workplace Inspector

[The Age of Commerce: markets, trade and industry](docs/commerce.md) · [A Working Economy: adaptive provisioning and trade](docs/working-economy.md) · [Production orders and household demand](docs/industry.md)

[First-year playtest](docs/first-year-playtest.md) · [Four-year population benchmark](docs/population-growth-benchmark.md)

World Sim is a local-first ancient civilization strategy game built on the WorldBuilder globe. In **Dawn of Civilization** you survey an Azgaar world, pick a site and found a nation. You can inspect your territory, establish settlements, plan buildings and designate operating regions for worksites. The calendar, settlement labour pools, and physical inventories are available in every founded campaign.

**[Play World Sim in your browser](https://mrektidd.github.io/world-sim/)**

## The Workplace Inspector

Select an existing workplace on the map to inspect production, check its inputs and output, or edit its name and operating settings. Contextual advice draws on the same underlying production and supply reports. See [workplace inspector design and validation](docs/workplace-inspector.md).

## From Harvest to Hearth

At a Communal Hearth, prepare the available staple grains and potatoes using local fuel and workers. Grain Processing unlocks the Grain Kitchen for more efficient bulk grain preparation. Item tooltips and the World Catalogue explain preparation requirements and link recipes to their actual facilities.

## The First Generation

Choose **Quick Start · The Amber Sound** for a fresh paused campaign, or **Customize sample** for full setup. This original 530-cell island map ships with the offline files. You can also import Azgaar Full JSON or a saved .world archive.

In Nation setup, **Find a suitable starting cell** compares up to four sites. Select one to focus it, or choose your own land on the globe. Patch quantities describe sampled natural stock. They do not predict what will reach the pantry.

In **Capital outlook**, pause and **Survey nearby grounds**. Review a location, confirm placement, then assign workers from your capital. Compare first delivery with pantry days. Long-run estimates assume a single crew, natural recovery and space to deliver. Recheck after new crews begin sharing reserves. Hide or reopen the First Settlement guide independently of your saved progress.

[First generation validation and limits](docs/first-generation.md)

## Safe Release Updates

When a newer offline shell is downloaded, use **Update ready** in the campaign launcher or beside the in-game version. The game pauses and saves before restarting. Close any other World Sim tabs first; a failed save leaves the current campaign open.

## The Art of Governing

Review a civilization's earned milestones, unlocks, institutions, programs and settlement roles from focused Government pages. See actual program outcomes, retain explicit policy drafts across live days, and customize the Government gamebar. The optional **Atlas → Governance** layer shows your real chartered settlements, civic institutions, regional seats and authorized supply links. [Player guide and validation](docs/art-of-governing.md)

## Regional Powers

A Commonwealth can commission up to three regional seats through **Government → Settlements**. Each qualifying seat adds four districts to the existing administration limit. Review your existing claims, available capacity and any suspended seats in **Territory → Frontier**. [Requirements and validation](docs/regional-powers.md)

## The Connected Commonwealth

Open **Government → Programs** to review Food Security, Industrial Development and Public Works. Choose the settlements, facilities or corridors to include, inspect the current costs and bottlenecks, and authorize a proposal. Food Security coordinates domestic shipments. Industrial Development makes goods for local reserves and approved export buffers. Public Works funds placed construction, housing and road upgrades using ordinary builders and materials. [Program rules and campaign results](docs/connected-commonwealth.md)

## National Direction

Open **Government → Policies** to preview six optional strategies and enact their available law changes. Include a particular settlement or all owned settlements to assign a local focus. Record Keeping opens a research-oriented focus with real production tradeoffs. [Gameplay rules and validation](docs/national-direction.md).

## A World Illustrated

Every inventory good now has distinct pixel art, with intentional source/commodity aliases for natural resource entries and complete place artwork. [Artwork and extension guide](docs/item-artwork.md).

## Leaner Simulation

The calendar clock processes bounded daily steps and offers an adjustable base day length. Recent economic activity remains exact while older history uses compact summaries. [Performance scope and validation](docs/leaner-simulation.md).

## Economic Foundations

New campaigns use shared geographic reserves for wild gathering, hunting, fishing, timber, and surface stone. The worksite inspector shows which harvests draw on shared reserves. Overlapping crews draw from the same stock, including crews from different nations. Existing campaigns retain their original reserve boundaries. [Architecture, save compatibility, and performance](docs/economic-foundations.md)

## The Age of Nations

Raise formations, dispatch garrisons, contest vacant enemy districts, raid neighbouring settlements and conclude peace. Optional international migration shares the existing admission quota. [Player guide and rules](docs/age-of-nations.md)

## A Neighbour Worth Knowing

A known rival can ask for food it genuinely needs and offer local surplus in return. Compare the offer with what your towns need before sending a caravan. [Trade, saves, and benchmark notes](docs/neighbor-exchange.md)

## The Age of Exchange

Negotiate settlement-to-settlement trade, improve supply corridors, plan seasonal harvests and delegate local management. [Gameplay and validation notes](docs/age-of-exchange.md)

## The Connected Nation

Open **Government → Institutions** to see your national stage, earned development paths and the physical cost of civic buildings. Use **Government → Settlements** to preview charters. A staffed Records Office supports charter decisions, and a staffed Public Works Office can delegate shelter construction. Commonwealth governments can authorize several local housing targets in one proposal. [Development, charters and playthrough results](docs/rise-of-civilization.md)

Open **Economy → National economy** to compare settlement roles, workers, activity for individual goods, and the food each town can reach. Give a settlement a role and reserve targets, then use **Find supply options** to review loads, carriers, travel time, and stock targets before approving a route. A loaded or blocked delivery stays outside local stock until the carriers unload.

Research **Field Systems** to work larger plots, **Granaries** for dedicated storage, and **Grain Processing** or **Food Preservation** to turn harvests into food you can distribute. Keep an established food source while your first fields mature. [Player guide, simulation rules and validation](docs/connected-nation.md)

## The Birth of Civilization

Set a rival count or density per land area at founding, up to 200 civilizations. The default is three. A larger field costs more simulation time. Keep a few workers free for a survey and start local food production before the founding provisions run out.

Open **Government → Council** for settlement needs, optional milestones and policies. Use **Territory → Frontier** to locate a neighbouring district, compare supply costs and dispatch a survey. Contact opens **Diplomacy** and **Trade**. In **Military**, recruits leave the civilian labour pool until you stand them down. [Campaign guide and simulation rules](docs/birth-of-civilization.md)

## Make room to grow

Open a settlement’s **Housing** tab to compare residents with completed shelter and queue room for more. The project uses local timber and the town’s builders. Queued places count only when complete, and timber on the road counts only after unloading. The **Growth & Headroom** readout shows room left, population and labour separately, and the limits of the local food estimate. The founding form shows who moves, what remains at the origin, and who fits in the destination’s camp shelter. [Housing and settlement growth](docs/housing.md)

## Equip a wood gathering crew

Research **Splitting wedges**, then **Hafted Axes**, or discover the latter through productive wood gathering. Build a **Toolmaker’s Workshop** near your settlement, queue construction and assign two workers. Choose a recipe matching your local stone and press **Set recipe**. Any species of split billets works for axe handles. The workshop repeats the batch while staffed and supplied.

Open a wood gathering area with at least three workers. Choose **Equip** once per axe or turn on **Keep this crew equipped** and set the desired tool count. The site can only take unreserved tools from local storage. Axes wear only during cutting. Green fill shows remaining condition; hover or focus the strip for exact percentages. Compare next shift’s expected harvest with the unequipped estimate. A small productive patch is a good place to see the difference. On a busy site, hauling or storage may already limit production. [Equipment rules and example](docs/equipment.md)

## Develop knowledge

Open **Research** after founding. Choose a settlement, select a study such as Pathfinding, Fishing Methods or Cultivation, and review the estimated completion date for your chosen crew. More researchers advance the project faster but leave fewer workers for other jobs. Claim the starter barley after Cultivation and place a farm through Build. Productive fieldwork can uncover Field notes and raise future research output by 10%.

Explore the full graph or choose a category. Select a node to inspect prerequisites, follow links, or compare deliberate research with practical discovery. [Research rules and extension guide](docs/research.md)

## Manage workers

Select a settlement and open **Workforce**. Expand a job category, enter the total crew size and choose **Assign**. Lower the number to release part of a crew, or use **Release all**. To move two gatherers to a queued shelter, choose **Move workers here** on the shelter, select the gathering ground, enter 2 and choose **Reassign**. Workers keep any hours already spent today.

The distribution counts each crew once. Gathering crews handle their own hauling. Supply crews belong to their origin and remain committed through unloading and the return journey. A local shortfall can persist until they come home. National Workforce lists each settlement’s free workers and shortfall separately. Select a settlement to manage it.

**Retention** controls which jobs lose workers first during a shortage. Within each food protection group, low goes first and high goes last. Normal is the default. Retention never recruits workers or sets shipment order. A completed building keeps its crew up to operating capacity and releases the rest.

[Workforce accounting and research integration](docs/workforce.md)

## Run and play

Serve this directory with `python3 -m http.server 8080` and visit http://localhost:8080 in a modern WebGL 2 browser. No build step, account or API key is required. See [The First Harvest](docs/first-harvest.md) for cultivation, crop definitions, and seed management. For static hosting such as GitHub Pages, serve the repository root over HTTPS.

1. Select **New campaign from Azgaar** and choose a Full JSON export. Optional Rivers, Routes, Markers and Zones GeoJSON files can accompany it. Dawn masks imported nations, provinces, settlements, population and routes.
2. In world creation, name your campaign, choose whether to retain culture and religion layers, and configure planetary radius using the live land-coverage preview or **Fit landmass to planet**. Configure geological resources, then ecosystems. Review the species preview, then configure the tribe’s population, age distribution, shelter, and supplies in **Starting Civilization**.
3. Enter a nation name, color and capital in **Nation**. Click land to inspect a cell and preview the claim. On mobile, tap the globe and return to Nation. Confirm with **Found nation**.
4. Select the capital in the overview to inspect it. Use its Population, Workforce, Inventory & storage, Buildings, and Worksites tabs. Assign workers from the supporting settlement. Population and Economy report national totals. Chronicle records founding and geographic events, and the calendar runs at 1×, 2×, 5× or 10×.
5. Open **Construction & Development → Catalogue** to search buildings and worksites. Stockpile, Workforce and Holdings offer related placement actions. Right-click the globe to start a plan or designate a worksite at that location. The right inspector shows validation and confirms placement.
6. Use a circle or draw a polygon for a worksite. Complete the outline to confirm it, or drag vertices, remove them and undo edits. Use **Edit operating region** to change a saved worksite. Use **Correct position** on a settlement or building, and **Reassign** on a facility. **Layers** controls settlement, building and worksite visibility.
7. Campaigns autosave in this browser's IndexedDB. Use **Save** or Ctrl/Cmd+S to flush pending changes. **Export .world** makes a portable backup. **Campaigns → Open** continues a local save. Importing an archive creates a separate copy. Back up before clearing site data.

Full JSON needs valid polygons, land classification and cell neighbors. Cells GeoJSON works only when it supplies the necessary data. Raster-only worlds cannot start Dawn. A compatible WorldBuilder archive supplies geography and resource settings for a new campaign. Authoring history and imported populations do not become game history or inhabitants.

The service worker installs the application shell on localhost or HTTPS. Reopen a previously loaded campaign offline in the same browser. Optional textures and backgrounds depend on prior asset caching. Source files stay local. Limits are 384 MiB per file, 576 MiB of combined sources and 640 MiB per expanded archive. Memory and browser storage limits also apply.

## Extraction and the World Catalogue

Use **Build → Worksites** to designate an early worksite. Draw an operating region with suitable terrain, choose its resource targets and assign workers from the supporting settlement. Resume the campaign to begin harvesting. The worksite inspector shows staffing, local abundance, daily output, field storage and delivery status. Crews automatically carry available field goods to the supporting settlement. Land worksite trips use cached trails, so steep terrain or stream crossings slow delivery and wide rivers can block it. Fisheries retain an abstract shoreline transfer. The placement panel previews delivery time and asks you to confirm if the site cannot deliver. For a stranded site with goods, **Abandon worksite** releases the crew and records the unrecoverable field stock as a loss. It never sends goods to town. Research **Cultivation** to staff farms. Quarries are still planning-only. **Deliver field goods** uses any hauling hours still available that day.

Open **World Catalogue** from the bottom of the sidebar, beside Search and Settings to browse goods, species, geology, infrastructure, worksites, knowledge, recipes and scenarios. Entries show current generation eligibility, implemented functions and technology requirements. [Geographic markers](assets/icons/map-nodes/CREDITS.md) and [sidebar icons](assets/icons/sidebar/CREDITS.md) use attributed SVGs from Game-icons.net.

## The first supply line

Place a second settlement through Construction & Development, then open its **Supply routes** tab. Send a founding party from an inhabited settlement with up to seven days of food drawn from stock. The party is transferred when you confirm; normal shipments take travel time. Their crew comes from the origin's existing workforce.

At a populated origin, open **Supply routes**, choose a destination, item, load and crew, and preview the land trail. A waypoint can suggest a different corridor. Steep ground and narrow stream crossings add travel time. Trails still cannot cross open water or wide rivers. Use the destination's food runway and next arrival to see whether it will run short. Optional rules let a route wait for a minimum load or stop when the destination has enough of that item, counting unreserved stock and goods already on the way. Local jobs use supplies before routes dispatch. Queued construction keeps the materials it has while it waits for the rest. If a receiver is full, keep the carriers waiting or **Recall cargo** to send it home and pause the route. If the origin is also full, leave room there to recover the goods. Pause alone prevents new trips but lets carriers finish the current one. Assigned carriers stay with their route until they are home; you can still adjust load rules while they travel.

**Logistics → Supply routes** lists national routes, active cargo, ETA, and recent deliveries. Filter by status or search by settlement or item, then show its trail or jump to the origin inspector. National **Stockpile** keeps stored, reserved and available goods separate from cargo. Set an optional **Origin reserve** to keep surplus at home: the highest unpaused reserve for each origin and good applies to all its shipments. Higher priority routes ship first; routes with the same priority share available stock.

## Production and construction

Place a **Woodworking Shelter** and a **Communal Hearth** within 1 km of a settlement. In each building inspector, select **Queue construction**, then open the supporting settlement’s workforce to assign builders. Both buildings can be funded with starter logs and stone. Wood gathering supplies whole logs of the targeted species. Primitive buildings accept any mix of logs, and gathered raw stone can substitute for starting blocks.

- At an operational **Woodworking Shelter**, select the recipe for a locally delivered log species and assign workers. Saw a log into six boards and sawdust, or split it into small timber billets for Hearth fuel and axe handles. Queue a **Plank Storehouse** nearby and assign a building crew. It uses six boards of any species plus stone and adds 35 tonnes and 100 m³ of local capacity.
- At an operational **Communal Hearth**, select a recipe for a locally delivered fish or game species and assign a worker. Each batch uses 1 kg of split billets, and the Hearth accepts a mix of species. As usual, raw fish and game also feed residents directly. The hearth uses the surplus after meals and gives two extra rations per batch.

The inspector shows missing stock, crew, progress and available recipes. After local extraction and hauling, arriving shipments unload and residents eat. Queued construction gets first claim on its materials, even if another requirement is missing. Workshops can use surplus; active batches have already paid their costs. Local construction and workshops work before outbound shipments leave, and those shipments protect one day of local food. Three consecutive short meals slow non-food workshop work by up to 35% and can add a day to a two-day sawing batch. A full meal removes the penalty. Finished goods appear in local storage immediately and are available to the next day’s meals, recipes, and construction.

## Development

Use Node 22 or newer. Run `npm test` for the Node suite, `npm run playtest:civilization` for the ten-year campaigns, `npm run benchmark:rivals` for AI scaling and `npm run benchmark:world` for a 300,000-cell synthetic benchmark with 2,001 entities. Pass `npm run benchmark:world -- --100k` for the 100,000-cell scenario. These fixtures also measure 1,000 and 250 active extraction crews respectively. Run `npm run benchmark:logistics` for a separate synthetic daily simulation with processing, construction and physical shipments at three scales (up to 250 settlements and 1,000 routes). For browser checks, start the server above, install Playwright with `npm install --no-save --package-lock=false playwright@1.56.1`, and run `npm run test:browser`. The driver uses Chrome by default. Set `WORLDBUILDER_CHROMIUM` to a Chromium executable or `WORLDBUILDER_TEST_URL` to another local server. The suite retains a standalone renderer regression fixture and exercises the current campaign UI. Older Studio smoke scripts are historical fixtures.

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

## Alpha 0.3.02 — Resource polish and gameplay preparation

Geology and ecosystems each have their own defaults, overrides, abundance and distribution seeds. Randomize the current stage, or use Advanced resource controls to randomize a category. Individual resource rerolls keep the rest of the world intact.

Freshwater fish can support future fishing in rivers and lakes. Ecosystem previews include generated lakes and narrow waterways. Settlement catchments show estimated accessible resources within 50 km by default. National reports list accessible waters near the capital separately from territorial resources.

The campaign format now supports mutable inventories, populations and sparse stock adjustments. See [resource architecture](docs/resources.md) for quantity assumptions, the query API, persistence and limitations.


## Alpha 0.3.1 — Geographic Entities, Buildings & Worksites

- Dawn settlements use the geographic entity format while retaining their campaign IDs, population and capital inventory. Settlement, building and worksite positions use longitude and latitude. Multiple entities can share a cell. Founding checks raster terrain, coastlines, river geometry and generated lakes, and searches for a nearby dry point if needed.
- The catalogue includes five basic gathering worksites, a farm, a quarry and four building plans. Worksite regions can extend across cells within their area and distance limits. Facilities associate with a nearby settlement or a manually selected one. Unclaimed locations and the unclaimed parts of operating regions are extraterritorial and unprotected. Placement leaves territorial borders as they are.
- Worksite estimates use physical intersections with source cells. The shared stock API uses sparse physical subdivisions, with a default resolution of roughly 100 m, and accounts for overlap within each subdivision. Coarse source terrain and geology limit the precision of suitability and quantity estimates. Circular boundaries and water coverage are numerical approximations.
- The nearest globe view uses a 118 m camera altitude across planet sizes. Its ruler spans roughly 26 m under equivalent viewport conditions. Building and worksite overlays use physical visibility thresholds and viewport queries.
- Campaign format v3 saves position corrections, lifecycle state, operating geometry, ownership, associations, establishment dates and chronicle events. Version 1 and 2 saves migrate on open. An invalid legacy capital is moved to a valid site in its cell when one can be found, with a chronicle event. If the search fails, its inspector shows a placement warning.

Building plans support future construction and technology requirements. Workforce assignments, production, depletion, regeneration and territorial changes remain outside this release.


## Alpha 0.3.11 — Geographic Foundation Polish

- New campaigns open in Satellite view. Campaign saves and portable backups remember the map mode, layer toggles, and map overlay opacity. Cell boundaries appear during founding and return to their saved preference when founding finishes. Toggling boundaries during founding saves that choice.
- Inspectors and the globe menu can cancel building plans, remove worksites, and cancel empty non-capital settlements. The chronicle keeps the original events. Affected facilities use a valid remaining association, and the command rejects removals that would strand a worksite.
- Worksite definitions use eligible resource groups from the existing registry. Open **Resource targets and availability** to see sampled quantities and units, select several targets, or show an individual resource layer. Estimates use the campaign’s existing geology, ecosystems, and stocks.
- Resource queries, stock changes, map overlays, and worksite accounting share one physical grid per campaign. The default tile is roughly 100 m across. Overlapping regions share the same tile stock, with allocation policy reserved for future workforce and production systems.
- The polygon editor previews the pending vertex. For excessive area, a local west-to-east cut shows the permitted and excess portions using physical area. Separate validation messages distinguish range, borders, and terrain.
- Productive-area and resource estimates depend on the source terrain and sampling resolution. Building plans, selected resource targets, and stock accounting support future construction and extraction systems.


## Alpha 0.3.2 — Settlement & Economic Foundations

- Campaign setup adds an early tribal scenario. By default, 120 people establish a permanent settlement with 30 days of food, shelter for the starting population, raw supplies, and inherited knowledge. Scenario settings are saved before founding. Founding creates the people and supplies once.
- Age cohorts store yearly population counts. Eligibility follows the campaign’s age policy, and each workplace draws from its supporting settlement’s labour pool. Assign or reassign workers in the settlement inspector. The Population department reports national demographics and staffing.
- Physical inventories track sparse quantities, reservations, mass, volume, and compatible resource tags. Basic stockpiles and primitive food storage are available immediately. Nearby compatible storage participates in a settlement network, and the Economy department aggregates inventories by owner.
- Settlement inspectors identify overcrowding. Inventory views identify overcapacity and keep existing goods when capacity falls. The simulation saves a bounded inventory transaction history alongside the cohorts and assignments.


## Alpha 0.3.21 — Economic Foundation Refinements

- Storage calculations use per-resource measurements where available, including bulk estimates for ores, metals, wood, food, and livestock.
- Reservations identify their requester and purpose. Each hold can be consumed or released partially, or cancelled independently.
- The economy retains detailed recent transactions and rolls older activity into monthly and annual reports. Production, consumption, initialization, losses, and distribution are tracked separately.
- Automatic and manual deliveries spend crew hours to move available worksite goods into compatible settlement storage. Larger loads can require several days. Stocked holders must clear their inventory before relocation or reassignment.
- Starting age groups support adjustable age bias and exact-year charts. The workforce inspector supports searching, filtering, paging, and one reassignment form for the selected workplace.


## Alpha 0.3.45 — Catalogue references

- Dotted names preview the entry on hover or keyboard focus. Click, tap, or press Enter to open it in the World Catalogue. Resource names use their map colours where applicable.
- References work in map filters, surveys, stockpiles, worksite details, and inside the Catalogue. Resource checkboxes still control map layers.

## Alpha 0.3.44 — Native charts and player highlights

- Starting Civilization, national Demographics, and settlement Population share the same chart. Explore individual ages by hovering, tapping, or using the arrow keys; expand the exact counts for a table.
- The Catalogue and local resource survey use the highlight chosen in Appearance. Resource names retain their map colours.

## Alpha 0.3.43 — Cell resource survey

The cell inspector has collapsible geography and resource categories. Resource rows show a point estimate and expand for details. Use **Show on resource map** to isolate a resource; you can then add other map layers as usual.

## Alpha 0.3.42 — Atlas and inventory polish

The inspector has a wider mouse resize grip, including in compact desktop windows. Inventory rows use a smaller category label and a shared inset at both table edges.

## Alpha 0.3.41 — World Catalogue

Browse collapsible categories and alphabetical subgroups, or search across the Catalogue. Item pages show food value and link to related resources and recipes.

## Alpha 0.3.4 — Feeding the First Settlement

Settlements eat from their own available storage each day after hauling. Fresh campaigns start with dried apples, and existing provisions still feed residents. The settlement storage tab shows days of food at current demand, the most recent deliveries and meals, and consecutive days of shortages. Food retains its individual item name in storage and in the economic history. See [the food rules and balance values](docs/simulation.md#settlement-food).

## Alpha 0.3.35 — Extraction and Economic Refinements

- Point inspections, surveys, and worksites use the same reserve rules. Surface extraction stops when the accessible layer is exhausted, even when geological reserves remain underground.
- Hauling and extraction share crew hours. Worksites move available field goods, estimate the delivery cost of new production, and use remaining hours for work they can complete. Heavy logs and distant loads can carry trip progress across days.
- Fruit, berries, honey, and wax draw from renewable yields. Logging and hunting reduce natural stocks. Recovery and production calculations are available in the simulation.
- Existing campaigns retain their inventories, reservations, population, natural stocks, production progress, and economic history. See [the changelog](CHANGELOG.md) and [the simulation reference](docs/simulation.md).

## Alpha 0.3.3 — Resource Extraction & World Catalogue

Food gathering, hunting, fishing, wood gathering and surface stone gathering now run on simulation days. Crews divide their available work among selected targets. Generated abundance, operating area, distance, staffing and storage constrain production. Overlapping sites harvest shared physical tiles. Plants, forests, wildlife and fish recover at different rates, and geological deposits stay depleted. Field inventories hold harvests until delivery and economic history separates production from distribution.

Inventory lists use item art and meters for mass and volume. The globe uses illustrated geographic markers, including a separate capital marker. The World Catalogue reads the game’s content registries and links to and from resource and entity panels. Existing campaigns retain their settlement, population, inventory, reservation and economic records.
