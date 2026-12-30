# Changelog

## 0.4.391 · The Workplace Inspector

- Manage owned buildings and worksites directly from their map inspector, with compact capability-based tabs and no redundant single-view tab.
- Read facility production as a visual recipe flow with item icons, input availability, batch progress and actionable operational advice.
- Rename existing nodes without moving or rebuilding them; edit extraction targets independently of geometry and retain the existing operating-region validation.

## 0.4.39 · From Harvest to Hearth

- Make staple crop preparation accessible at the Communal Hearth, preserving the Grain Kitchen as the larger-scale upgrade.
- Show recipe and facility relationships in the catalogue and item previews, with preparation and research requirements.
- Reuse item artwork as a subtle decorative tooltip watermark.

## 0.4.38 · The First Generation

- Start on The Amber Sound or bring your own world. Compare sampled founding sites and preview delivery trails before designating grounds.
- Capital outlook connects completed discoveries, delivered harvests and workshop production to optional development choices. No new save fields or automatic assignments.

## 0.4.37 · Economic Clarity

- Choose **Inspect supply** in a stockpile preview or click an owned goods marker on the Economic atlas. Compare local stores, reservations, workshop needs and deliveries before reviewing supply proposals.
- Find National economy and Production & Industry under Economy. Stockpile remains the default. Filter settlements by food outlook, material gaps, staffing, blocked deliveries or missing carriers. Actual food needs are distinct from modeled gaps.
- Stockpile rates cover up to seven completed days across owned inventories. The local breakdown uses up to 30 days of observations and shows recent daily activity on demand. Projections exclude future production. Focused proposals respect compatible construction materials and cannot be displaced by blocked cargo of unrelated goods; approvals still revalidate the current quote. Resource controls retain focus across live updates.

## 0.4.36 · The Living World

- Follow domestic crews between committed positions and see established tracks and graded roads between trips.
- Read settlement growth, charter colours, planted fields and construction stages at local zoom. [Map controls and validation](docs/logistics-journeys.md#the-living-world-0436)

## 0.4.35 · Campaign Loading

- Show the existing loading style from the moment a saved campaign is opened, including real geography, state-restoration and renderer stages. Keep it visible until the first globe frame is drawn, and return to the library on failure.
- Preserve the new-campaign setup and save format.

## 0.4.34 · Safe Release Updates

- Show when a newer offline release is downloading or ready, in the local campaign library and game footer.
- Pause and flush the active campaign before a user-requested restart; refuse if another World Sim tab is open or saving fails. Never force a live campaign to reload.
- Check for updates when returning online, focusing the app, or periodically while visible. Offline play and save format 27 remain unchanged.

## 0.4.33 · The Art of Governing

- Separate Government development stages, institutions, programs, settlement profiles and policies. Review earned milestones, unlocks, local charter effects and real regional-seat requirements without navigating long combined forms.
- Distinguish program authorization from actual covered targets, funded work, deliveries, blocked, paused or detached commitments. Preserve local delegation drafts and reject stale policy changes.
- Customize the Government gamebar's headline per project and nation; supporting detail links and nested catalogue previews remain interactive through live updates. Fit the available desktop gamebar tabs and make the narrow-screen controls scrollable.
- Add an opt-in Governance atlas over existing map styles: owned chartered settlements, real civic institutions, operational or suspended regional seats, eligible seat opportunities and actual authorized supply trails.
- Retain simulation save format 27. [Player guide and validation](docs/art-of-governing.md).

## 0.4.32 · Regional Powers

- Commission up to three developed, chartered settlements as regional seats. Each operational seat adds four districts to the existing administration limit.
- Use a local Council hall, staffed Records Office and proven capital supply route. Review requirements in Government and see available district capacity in Frontier.
- Keep existing claims when a seat stops operating or is revoked. Restore capacity before making another capacity-dependent claim.
- Add simulation save format 27. Format 26 archives load with their current claims and institutions.

## 0.4.31 · The Connected Commonwealth

- Authorize scoped Commonwealth Food Security, Industrial Development and Public Works with staffed civic offices, local workforce limits and physical supply, production and construction.
- Connect complementary chartered towns through export buffers and supply recommendations for approved plans. Review progress and bottlenecks in Government, National Economy, Logistics and the Government gamebar.
- Let provisioned rivals build civic offices with smaller crews and ordinary materials. Rival reviews remain staggered and preserve existing settlement food and employment constraints.
- Add simulation save format 26. Existing format 25 campaigns load with their current controls and balances.

## 0.4.3 · The Rise of Civilization

- Earn national recognition through delivered crops, working industry, a frontier settlement or a Marketplace with a completed foreign exchange. Preview requirements and civic building costs in Government.
- Charter agricultural, industrial, frontier, and learning settlements through a staffed Records Office. Compare local tradeoffs in Government and include eligible charters in a scoped National Direction.
- Build and staff Public Works to delegate shelter construction using physical timber, labour and a local housing target. A Commonwealth can authorize shared investment from one preview.

## 0.4.24 · National Direction

- Plan a strategy from six optional national directions, review precise laws and settlement priority changes, and apply available changes atomically without changing unrelated orders.
- Unlock Knowledge settlement focus through Record Keeping: +25% deliberate research, −10% wild-food output and −15% timber/stone productivity locally.
- Government policy drafts persist through live UI refreshes and expose locked or unavailable actions before applying. No additional daily simulation pass.

## 0.4.23 · A World Illustrated

- Give every player-facing inventory good a distinct pixel-art item image; introduce a shared artwork registry, precise natural-resource aliases and original living tree and wildlife icons.
- Complete the place catalogue and map marker imagery with original ivory SVGs, preserving existing credited assets and their visual direction.
- Keep artwork available offline; no simulation or save-format changes.

## 0.4.22 · Leaner Simulation

- Add adjustable base-day pacing and bound clock catch-up work so late callbacks cannot execute many simulated days in one synchronous burst.
- Keep exactly 30 rolling days of detailed economic history, with older player settlement and rival national summaries. Preserve real economic activity, planning and inventory behavior.
- Reuse unchanged field/depot capacity measurements and exact worksite delivery geometry; preserve all physical extraction, storage and delivery calculations.
- Preserve the separate experimental worker branch for future hardware testing; no background worker is introduced by this release. [Performance scope and validation](docs/leaner-simulation.md).

## 0.4.21 · Economic Balance & Performance

- Add a compact actionable Next decisions review within National Economy, with precise links to supply, blocked routes, workforce and unlocked production recipes.
- Release idle blocked managed workshop crews and choose genuinely fundable same-output alternatives; preserve manual work and funded batches.
- Repair invalid rival stockpile spacing and allow legal local storage expansion to resolve blocked recalled cargo.
- Reduce repeated capacity-only destination planning without changing physical deliveries; reuse inventory ledger rows and update changed quantities in place.
- Extend the existing commerce benchmark across three geographies, report food shortfalls and CPU timings; document measured improvements and remaining scale limits in [Economic Balance](docs/economic-balance.md).

## 0.4.2 · The Age of Commerce

- Settlement markets derive real supply, protected reserves, demand, local barter values and loadable surplus; complementary trade opportunities use real geography, demand and physical crew/cargo limits.
- Rival-to-rival recurring commerce uses the shared caravan ledger, actual provisions, atomic delivery and safe interruption/retry. Known partners offer the player real proposals; preferred contacts, per-good export restrictions and embargoes preserve player consent.
- Commercial production delegation follows foreign contracts, export stock goals and seasonal household demand, with optional idle-workshop labour management. Rival resource diversification and limited commercial investment follow local supply and known regional demand.
- Commerce sidebar with Markets, Opportunities, Barter, Contracts, Caravans, Dependencies and History; a first-contact gamebar unlock with a reusable customizable national trade readout; selectable independent Economic atlas overlay.
- City recognition requires sustained provisions, housing and working livelihoods. Fix existing AI equipment owner validation and allocation discovered in decade campaigns.
- Verify autonomous exchange, ten-year save compatibility, and larger-world stress; see [Commerce guide and measured limits](docs/commerce.md).

## 0.4.11 · A Working Economy

- Make workshop status and assigned idle crews explicit, display funded batches, next household replacement cohorts and stock set aside from household use.
- New delegated maintain orders follow their settlement stock targets and input floors until unlinked. Edits and cancellations preserve paid work. Older manual and snapshot orders are unchanged.
- Add actionable provisioning advice and use the existing monthly ration coverage for Town recognition; Village remains a scale distinction. Existing ranks are not revoked.
- Clarify producer availability in the Catalogue, first contact in Political view and shared resource reserves without revealing undiscovered neighbours.
- Verify adaptive provisioning and multi-settlement manufacturing with recurring international barter in controlled campaigns. [Details](docs/working-economy.md).

## 0.4.1 · The Age of Industry

- Manage workshop queues, input reserves, priorities and domestic coverage from Nation → Production & Industry. Inspect unassigned labour from the Workforce gamebar.
- Add sixteen recipes and nine goods across woodworking, tanning, weaving, preservation, charcoal and stoneworking. Households issue and replace durable goods monthly.
- Protect planned stocks from automatic disposal, add reserve-aware transfers and workshop delegation, and let rivals build local joinery chains.
- Order-aware forecasts and supply proposals respect completed, paused, surplus and funded work without treating past workshop consumption as recurring demand.
- See the [industry guide and campaign results](docs/industry.md).

## 0.4.08 · Shared animal hides

- Consolidate domestic and hunted cattle, sheep and goat hides into one commodity each; simplify other hide and feather names.
- Reuse one animal-product identity and save migration for meat and hides, preserving quantities and existing hunting dimensions.

## 0.4.07 · Readable stockpile labels

- Remove redundant crop/catch suffixes from stockpile display labels while preserving canonical item names and links.
- Give dense multi-column ledgers more name space and wrap long labels instead of truncating them.
- Use one meat commodity per species; cattle from wild or domestic sources share Beef, sheep share Mutton, and goats share Goat meat. Remove redundant wild labels from harvested foods while preserving living wildlife distinctions.

## 0.4.06 · Interactive tooltips

- Known items and research entries link directly to the World Catalogue from contextual tooltips. Stockpile references open a single on-demand secondary preview of their stockpile metrics and storage.
- Pointer and keyboard navigation keep the parent information surface usable while exploring a second layer.

## 0.4.05 · Compact national identity

- Stack the planet name above the larger nation name, tinted with the player's nation colour, freeing header space for future game statistics.

## 0.4.04 · Stockpile display presets

- Compact multi-column stockpile with configurable metrics, density, grouping and item decoration.
- Save and share custom local display presets between campaigns, including watched and favorite goods; favorite resources appear first.

## 0.4.03 · Research and Stockpile

- Extend the national gamebar with live research progress, staffing rate and estimated completion, plus a reusable animated progress indicator.
- Add Stockpile with a categorized, customizable watchlist and pinned inventory panel, real catalogue links and recent produced/consumed balances.

## 0.4.02 · Campaign gamebar

- Replace the branding header with the campaign identity, compact Population and Food statistics, and right-aligned time controls. Release version sits in the status bar.
- Hover or focus statistics for contextual data; activate to open the existing detailed national management pages. Campaign actions are available throughout Settings.

## 0.4.01 · Autosave polish

- Keep footer coordinates, scale and tool labels in stable columns as save status changes.
- Coalesce running simulation saves into 30-second intervals; player edits remain promptly saved, and pause, manual save, backgrounding and library return flush pending changes. No save-format change.

## 0.4.0 · Economic Foundations

- New campaigns pool natural reserves by resource and geographic area. Player and rival crews share depletion. Habitat and operating boundaries still determine access.
- Production quotes use aggregate recipe lots and account for labour, inputs and storage. Existing recipes keep their resource requirements and timing.
- Save format 22 records the campaign’s stock model. Older saves retain their original stock geometry and balances. [Architecture and validation](docs/economic-foundations.md)

## 0.3.9 · The Age of Nations

- Raise physically equipped Warbands and Spearmen from local military-age workers. Dispatch, garrison, contest vacant districts and raid adjacent settlements with verified land trails and prepaid field supplies.
- Announce bilateral wars and truces, defend with real formations, and let rival conflicts develop independently. Existing militia remains playable.
- Show formation positions, progress and costs in Military and on the globe. Known foreign conflicts are visible without discovering the whole planet.
- Add opt-in foreign cohort migration through the existing intake policy and quota.
- Save format 21 accepts format 20 and older supported campaigns. [Rules and implementation plan](docs/age-of-nations.md)

## 0.3.881 · A Neighbour Worth Knowing

- Known neighbours can request food when their reserves are projected to fall short and offer what they can spare. Review the towns, quantities and trip costs before committing a caravan; ignoring an invitation carries no standing penalty.
- Negotiated terms use a shared, two-town pricing rule so an immediate reversal at unchanged market conditions does not turn standing into free goods. Existing recurring exchanges keep their agreed quantities and explain why a departure is skipped.
- Rival benchmarks measure sustained campaign tick times and save growth, not just the first month. [Trade and benchmark notes](docs/neighbor-exchange.md)
- Save format 20 is unchanged. Campaigns last played before 0.3.88 now age eligible stockpiles when they resume. Large unpreserved stores can shrink sharply; check the pantry forecast and use compatible storage.

## 0.3.88 · The Age of Exchange

- Negotiate international barter between settlements and run recurring exchanges under trade pacts. Track deliveries, embargoes and territorial grievances.
- Develop trails and graded roads, fit pack frames, and view active transport corridors on the map.
- Store and deliver dated food lots, preserve harvests in specialized storage, and plan around local sowing and harvest windows. Food forecasts account for expiry and point to timely supply when confirmed cargo would arrive too late.
- Delegate selected settlement responsibilities under Town charters. New routes honor both towns’ carrier limits and the shipping town’s protected workforce. Existing equipment targets keep working without delegation. New rival ambitions and production chains use the shared economic ledger.
- Update the offline shell and move new saves to format 20. [Gameplay and validation notes](docs/age-of-exchange.md)

## 0.3.87 · The Connected Nation

- Nation → National economy compares settlements and the flow of individual goods. Set a designated role and stock objectives, inspect actual specializations, and approve supply recommendations with explicit crews and loads.
- Settlement assessments distinguish production and consumption history, local inventory, commitments, loaded deliveries, and stock projections. Domestic routes apply settlement reserves alongside existing seed, meal, construction, and route protections.
- Field Systems unlocks plots up to eight hectares. Granaries store seed, grain, and preserved food. Drying Sheds and Grain Kitchens add preservation and bulk cooking.
- Growth planning shows housing, food runway, and eligible workers separately from total population and prospective immigration. Rival civilizations can found secondary settlements in owned districts using existing settlers, provisions, trails, and construction rules.
- Save format 19, World Catalogue, research, and the offline shell include the new content. [Implementation, verification, and remaining limits](docs/connected-nation.md)

## 0.3.86 · A Town Worth Settling

- Keep useful local stocks of wild seeds and other incidental goods without letting surplus byproducts shut down food gathering.
- Earn Town rank through food, finished shelter and an established local economy, even without immigration.
- Research Welcoming Customs to admit whole households at a chosen settlement. Set an annual intake ceiling and optional lead-applicant age limits; local food and housing still determine who can settle.

## 0.3.855 · Food Sources

- Capital Outlook lists local wild-food grounds with crews, known sustained output, and the difference between confirmed cargo, delivery estimates and blockers.
- Open the exact worksite from a row. Show three sources at first and expand as needed without dropping focus on the daily refresh.
- Preserve the existing eight-ground forecast cap and all simulation, warning and save rules.
- Themes and simulation speed use game-owned button menus. Manage inherits the shared button hover, and form pickers remain native.

## 0.3.854 · Control Feedback

- Game menus settle in from their anchor. Native dropdowns retain the system picker and give one accent cue after a committed choice.
- Slider fill and value labels follow the actual input immediately. Shared switches glide into their checked state while keeping the native checkbox and keyboard focus.
- Respect reduced motion and avoid continuous effects, interaction delays, or changes to game rules and saves.

## 0.3.853 · Button Feedback

- Buttons across setup and gameplay use shared hover feedback: a player-highlight fill with a clear progress edge and one light sweep. Leaving resets the fill; clicks remain immediate.
- Keep keyboard focus, touch, disabled and high-contrast states intact. Respect reduced motion without changing the game or save data.

## 0.3.852 · Click to Consequence

- Confirm real caravan and scout dispatches with a receipt and direct tracking. Caravans distinguish a successful unload from held or recalled cargo.
- Glide the accent between Barter and Caravans without replaying the page reveal. Reduced motion keeps both feedback and navigation instant. No new simulation rules or save fields.

## 0.3.851 · Civic Workspace

- Organize civic work into dedicated policies, settlements, expeditions, treaties, and caravans pages. Carry the selected neighbor between diplomacy and barter.
- Show cargo with item icons, direction, expected arrival, and storage blockers. Add scan-friendly milestone, policy, frontier, and militia cards.
- Add shared motion for department and submenu changes, inspector tabs, Research modes, Catalogue category selection, and button feedback. It respects reduced motion and does not play on day ticks.
- Put the most urgent Outlook advisory first and link it to the relevant worksite or research. Logistics links directly to blocked storage and to foreign caravans; Workforce distinguishes domestic carriers from other commitments. No simulation or save-format changes.

## 0.3.85 · The Birth of Civilization

- Set a rival count when founding. Independent nations survey resources, hire crews, gather food, build shelters, pursue research and compete for land.
- Send scouts or larger expeditions. Claim connected land, provision an outpost, negotiate access or risk a border clash. Discovered nations appear on the map and in the chronicle.
- Use the Council to review needs, settlement ranks, objectives and six policies. Monthly migration transfers existing residents and their ages.
- Exchange physical goods by caravan, offer gifts and negotiate passage or non-aggression. Militia, survey parties and traders share civilian workforce limits. See caravan requirements before committing crews; edible cargo counts toward the Food Outlook, and a recalled crew holds its cargo until it can return both loads.
- Added 11 studies, bringing the playable tree to 28 including inherited knowledge. New public works include palisades, council halls and spear workshops. Spear kits use the existing construction, production and inventory systems.
- Added campaign, archive and rival benchmarks. See the [strategy guide](docs/birth-of-civilization.md).

## 0.3.842 · Along the Trail

- **Show trail** follows the active supply crew on the saved land trail, one marker per route. Crews return on the same trail; blocked cargo stays on the map at the storage site and is not counted as delivered.
- The optional **Active supply crews** map layer shows nearby journeys at close zoom, keeping the world view uncluttered. The Logistics report shows outbound progress, arrival or return estimates, and why cargo is waiting.
- This is a display-only pass. Position estimates use committed trip progress along the trail. Worksite delivery, founding, transport rates, and the simulation save format are unchanged.

## 0.3.841 · Growth & Headroom

- Settlement Outlook puts shelter headroom, food evidence and population change together without implying a hard growth ceiling.
- Founding-party previews use the real cohort split to show workers moving and room left in both towns.
- Compare sustained crowding and housing choices across matched scenarios. No added work penalties, deaths, shelter cost changes or starting shelter changes.

## 0.3.84 · The First Homes

- Build shelter through the settlement’s Housing panel with delivered local logs and real builder labour. Completed places, current residents and queued capacity are shown separately.
- Founding parties can exceed basic camp shelter; the founding form previews the difference. Sustained crowding can slow births, but never evicts or kills residents.
- At close zoom, completed shelter changes the settlement’s decorative roof cluster without adding selectable map nodes.

## 0.3.836 · The First Replacement

- The worksite inspector warns when local spares cannot cover the tools nearing breakage, including when some spares are available. Local, shared stock and inbound cargo are not interchangeable.
- Exercise the physical replacement loop across two settlements, including interrupted delivery and save/reload. No new tools, wear rules or automatic routes.

## 0.3.835 · Tools Wear Out

- Hafted axes start with 700 hours of productive cutting. Idle days and hauling do not cause wear. Broken tools leave physical stock at the end of the shift; ordinary gathering continues if no spare is available.
- Local replacement uses the existing opt-in equipment target. Condition is conserved through reserving, returning, local transfer, shipping, blocked unloading, recall, and save/reload. Existing campaign axes start healthy.
- Green fill on the axe icons drops in 10% steps. The tooltip shows remaining condition by tool group, and the worksite warns when worn tools have no local spares.
- No repair, extra tools, automated shipping, or change to the axe productivity bonus.

## 0.3.834 · Keep Crews Equipped

- A wood crew can opt into a local axe target. It fills from physically available unreserved tools after deliveries or manufacturing, up to its actual crew size. Shrinking or lowering the target releases excess, and turning it off keeps tools already assigned. A move to another settlement requires a new opt-in.
- Worksites show local spares, target status, and actual cutting hours. No orders, routes, workers or tool durability are created automatically.
- Rechecked axe payoff using actual delivered logs, equal assigned labour, and split-billet costs. The compact nearby site benefited; the long-haul site did better with direct labour.

## 0.3.833 · Local Timber

- Removed generic Wood. Forest crews now harvest only species-specific whole logs. Harvest lot sizes account for the mass formerly gathered as generic Wood, without doubling the number of logs in a load.
- Founding supplies let players choose a timber species and a log count, including a small bundle of matching billets for the first recipes.
- Primitive construction accepts any mix of logs. Woodworking can make matching planks or split logs into smaller billets; Hearth and Toolmaker recipes accept billets from any species.
- Catalogue links list compatible inputs and uses. Equipment previews compare actual whole logs. Old generic stock and in-flight cargo convert kilogram-for-kilogram to pine billets; unfinished construction reserves that used Wood are released and re-queued to use logs.

## 0.3.832 · What Slows the Crew

- Worksites show the last day goods actually reached their supporting settlement, separately from next-shift harvest estimates. Idle days no longer erase that delivery.
- Equipment readouts identify measured hauling and storage constraints or show progress toward an extra harvest lot. The crew does not get a larger bonus just because two whole-shift forecasts tie.
- No changes to gathering rates, tool costs, equipment allocation, or wear.

## 0.3.831 · Worksite Readouts

- Worksites show crew equipment as filled tool slots, with exact coverage and a side-by-side harvest estimate. Production status is grouped into compact metrics, with previous shifts one click away.
- Worksite placement shows the complete survey above radius controls. Build cards use compact help buttons.
- Nation Overview keeps capital food reserves at a glance; the complete Capital outlook has its own submenu.
- Research graphs pan from cards or empty space and zoom under the pointer without visible scrollbars, text selection, or a right-click menu. List and dossier scrolling are unchanged.

## 0.3.83 · The Age of Tools

- Hafted Axes unlocks the Toolmaker’s Workshop and crew equipment. This replaces the automatic wood gathering bonus, including in campaigns that already know the technology.
- Manufacture counted axes from local wood and stone. Equip or return them at a wood gathering area and compare the next shift’s expected harvest with baseline.
- Only equipped workers gain 18% gathering speed. The 20 starting primitive tool sets keep their own identity and inventory balance.

## 0.3.824 · Research Decisions

- Select a supporting settlement and 1–8 researchers before starting or switching. The plan shows the completion date and free workers that would remain, and links to Workforce when short. Staff are never taken from other jobs automatically.
- Cards show RP or XP costs and explain why a technology is locked. Current progress and the primary research action are easier to spot. Research pacing, rules, and saves are unchanged.

## 0.3.823 · Research Paths

- Larger technology cards preview the unlock, and the dossier shows real rewards and links to their Catalogue entries. Branch headings and submenu progress bars count playable technologies known.
- Use Path to see a selected technology’s prerequisites and direct successors across categories. Alternatives remain labeled. Locate returns to the selection, and filtering no longer rearranges the tree.
- Small branches frame themselves at a readable scale. Large branches keep their scrollable size but only draw nearby cards and connectors. Research rules and saves are unchanged.
- Every technology dossier has a distinct, credited reference photograph, bundled as a small offline WebP.

## 0.3.822 · Research Icons

- Every technology has a distinct, hand-drawn vector icon in the research tree, list and selected detail. The icons use the player’s highlight colour and are bundled for offline play.

## 0.3.821 · The Technology Atlas

- Research opens across the map workspace without changing your saved dock widths. Browse the tree or list beside a persistent technology dossier, with compact filters, zoom and fit controls.
- Follow highlighted dependencies, search by unlock, and keep the active project in view while browsing. Hover or focus a technology to see its rewards, requirements, research time and practical discovery sources.
- Research rules, unlock costs and saved progress are unchanged.

## 0.3.82 · The First Records

- Knowledge can unlock a national capability shared by management pages and search. Empty future departments stay off the rail; existing workforce, population, logistics and food tools remain available.
- Record Keeping unlocks Population → Settlement trends. Compare up to 12 months across the nation or a selected settlement, with residents, workforce, births, and causes of death drawn from existing records.
- Research and the Catalogue show what the technology unlocks. A discovery notification opens the new report directly. Existing saves keep their knowledge and history.

## 0.3.81 · The Pace of Discovery

- Early technologies take months of staffed work rather than days. Practical discoveries require sustained productive activity. Existing knowledge and progress are preserved.
- Compare research staffing and timing before committing. Pausing releases the crew, resuming fills what it can, and switching can carry the crew without losing research progress.
- Research gives the tree more space, explains what blocks practical progress and distinguishes planned technologies from reachable ones.
- Definitions reject unknown practical evidence sources and conflicting facility unlocks. Food benchmarks can fix the level of knowledge for reproducible comparisons.

## 0.3.8 · The Pursuit of Knowledge

- Explore nine categories in Research, follow prerequisites across the tree, or use search and list view. Six inherited skills, ten learnable technologies and four future plans share the World Catalogue.
- Assign settlement workers to a project, change retention, pause, switch or cancel while preserving effort. Idle researchers generate no points.
- Discover Field notes through farming. Seasonal rounds, Shoal tracking and Hafted axes can each be learned through work or deliberate research. Chronicle records each completion once.
- Existing campaigns retain knowledge, facilities and pending seed. Legacy timer days become eight RP each. Assign researchers to continue a migrated project.
- Food forecasts reflect newly learned productivity bonuses. Research controls keep keyboard focus while progress updates.

## 0.3.73 · The Working Civilization

- Settlement Workforce groups real jobs by function, shows free workers and committed carriers, and supports direct local transfers, including idle supply crews.
- National Workforce links to local staffing and reports shortages separately from free workers elsewhere.
- Optional low, normal and high retention guide cuts after transport and food safeguards. Existing saves default to normal. Shipment priority stays independent. Manual demographic edits use the same retention order as aging.
- Changing retention keeps the current workforce search and expanded groups. The national page retains the worker camp shortcut.

## 0.3.722 · First-Year Provisioning

- Settlement Outlook separates food in stores, known inbound loads, estimated arrival dates, and regrowth-adjusted worksite coverage.
- The First Settlement guide points to a useful next step without requiring a fixed number of grounds or changing food rates.
- New fishing grounds require Fishing Methods research. Hunting and gathering remain inherited, Cultivation remains a separate research path, and existing fishing grounds keep operating.

## 0.3.721 — Food Forecasts

- Separate current food output from long-run estimates that include regrowth, labour and hauling.
- Show time to the next harvest and delivery, with farm and worksite progress and a warning when local food may run out first.
- Extend the food labour benchmark to compare second-year deliveries and alternative staffing. No rates changed.

## 0.3.72 · Food Labour Balance

- Hunting catch rates and wildlife recovery scale with animal size. Big game stays useful, but no longer makes tiny crews disproportionately productive. Edible gathering targets are balanced by food value; fishing balances water coverage, crew time and freshwater recovery.
- Preview delivered rations per day versus settlement demand before placing or staffing a food worksite. Active worksites compare projected supply with recent deliveries, including days with no catch or delivery.
- Warn sooner when a food source's contribution falls and local reserves are being drawn down, without waiting for the site to be marked scarce.
- Older campaigns keep physical goods and the recovery already accrued under previous rates.
- Page and worker modules now use one stable address per file. Offline updates still use the release-specific application cache.

## 0.3.71 · First-Year Survival

- Auto-pause once per serious food crisis while there is still time to act. Open the affected settlement's food stores directly, or turn the pause off in Settings → Gameplay.
- Outlook and settlement food stores compare recent physical deliveries with meals and show the next food already on its way. Worksites distinguish dwindling reserves from harvest progress and slow deliveries.
- The warning does not change meals, harvests or population rules. Previous saves keep their pantry history and fill in delivery and meal totals as new days run.
- Keep the Build menu’s upcoming-options checkbox next to its label.

## 0.3.7 · The Living Settlement

- Track births, natural deaths, and birthdays in staggered age cohorts. Existing campaigns retain their exact residents and age counts; newly calculated history starts with the next monthly census.
- Sustained food shortfalls suppress fertility before severe, prolonged deprivation can increase mortality. Improving food supply reduces the accumulated pressure. Food variety, buildable housing, autonomous migration, and new research remain out of scope.
- Newly ineligible workers no longer occupy jobs they cannot staff. Release orders protect food work where possible and let surviving route crews physically return. Population and Outlook display actual changes and explain staffing cuts.

## 0.3.69 · The First Year

- Put worksite size and limits above the survey. Circles start at 1.5 km or the greatest legal radius if smaller; farms retain their own plot scale. An oversized circle shows a green inner area and red ring with a one-click fit to its limit.
- Expand primitive worksite reach. Hunting grounds can extend up to 100 km from support, and hunting expeditions use terrain-aware routes and existing multi-day hauling. Outside-border distance is shown separately; wide rivers still block land trails.
- Point the first settlement to its food, seed or crop next step. Show local seed beside Sow, whether a harvest needs processing, and each worksite’s harvest targets and delivery destination.

## 0.3.68 · Hover Survey

- Circle worksites preview resources after hovering over a spot for half a second. The outline follows the pointer without redrawing the globe; clicking still selects the spot and runs the full placement check.
- Highlight selected harvest targets in hover estimates, including when none is present. Completed polygon and farm previews are unchanged.

## 0.3.67 · Build & Survey

- Organize the Build department into searchable All options, Settlements & Camps, Storage, Workshops, Worksites, and Infrastructure. Cards distinguish available, research-locked, and planned options.
- Separate building site checks from worksite surveys. Completed operating areas show estimated resources and existing delivery warnings. Farms retain crop suitability and expected harvest.
- Keep confirmation visible while editing, with technical map details available on demand. No changes to placement rules or inventory.

## 0.3.66 · Sidebar Fit

- Widen the department rail so longer labels like Government fit without clipping. Use a slim, trackless scrollbar and keep wheel, touch, and keyboard scrolling available.

## 0.3.65 · Expanded Departments

- Add Research, Diplomacy, Military, Logistics, Government, and Trade to the sidebar with attributed Game-icons. Research and Logistics have their existing working panels; the other four departments show labeled previews only.
- Keep Catalogue, Search, and Settings reachable on short or narrow displays while the expanded department list scrolls separately.

## 0.3.64 · Sidebar Refresh

- Replace sidebar glyphs with a matched set of Game-icons silhouettes that use the player’s chosen highlight when active.
- Group the World Catalogue with Search and Settings at the bottom. Remove the dedicated Help button; contextual tooltips and the First Settlement guide remain. Keep utilities visible on narrow portrait screens while departments scroll independently.

## 0.3.63 · Seeds of the World

- Register all 15 existing plant crops with distinct growing periods, climate suitability, and input and yield values. Gather separate planting stock from wild plants and recover it when harvesting cultivated crops.
- Add a crop-colored Farm dropdown with compact national seed totals. Disable crops without unreserved seed, while keeping seed information available.
- Hover or focus for exact totals and up to eight nearest storage locations, with quantities, distances, and locally usable stock.

## 0.3.62 · Keeping Seed

- Farms use registered crop definitions for seed, harvest, plot suitability, labour, growth, and Catalogue links. Barley remains the only shipped crop.
- Every farm defaults to protecting seed for its next sowing. Cooking and trade use the surplus; release individual reserves in the Farm inspector.
- Opt in to repeat sowing. Staffed, connected fields wait for local seed, sow after a completed crop, and still use the existing crop, hauling and storage rules. Clearing a crop turns repeat off.
- Settlement Outlook warns earlier when recent food drawdown persists, and the First Settlement guide requires a real delivery.

## 0.3.61 · Settlement Outlook

- The capital Overview shows food on hand, daily demand, unassigned workers, and a bounded, observed stock trend. Standing crops, uncooked grain and incoming cargo do not count as food on hand.
- Show the highest-priority food and farming blockers with shortcuts to stock, workforce, worksites, construction or supply. The quiet list replaces itself when conditions change; it does not emit daily notices.
- Add an optional, dismissible First Settlement guide that checks actual campaign progress and links to the appropriate controls.

## 0.3.6 · The First Harvest

- Research Cultivation when you choose, claim starter barley once, and plant on suitable land. Workers plant and harvest; spring barley grows for 90 calendar days.
- Deliver real grain from field storage along existing trails, replant it, ship it, or cook it into porridge at the Communal Hearth.
- Show seed availability, land suitability, expected yield, progress, and blockers in the placement and Farm inspectors. Catalogue links distinguish wild harvest, cultivation and cooking.

## 0.3.54 · Worksite Recovery

- Split Catalogue item links into Made by, Used in recipes, and Used in construction, with planned recipes marked in place.
- Show the actual delivery route or a clear warning before placing, editing or reassigning a worksite. Confirm explicitly before keeping a site that cannot deliver.
- Abandon a stranded worksite after confirming the exact field stock that will be lost. It frees the crew, records the loss and never transfers goods to a settlement or overrides reservations.
- Label Farms and Quarries as planning-only. Existing crews can be released, but these sites cannot take new workers until their production systems are ready.

## 0.3.53 · Economic & Logistics Refinement

- Add Economy → Logistics for supply crews, cargo, arrival estimates, bottlenecks, food shortfalls and trail actions. National stockpile counts cargo in transit separately from stock on hand.
- Lock carrier assignments while away and show when the destination needs less than the minimum load. Set origin reserves and dispatch priorities; equal-priority routes still share scarce stock.
- Use cached terrain-aware trails for overland worksite hauling. Wide rivers remain barriers; fisheries retain their abstract shore transfer.
- Protect partially collected construction stock from new workshop batches as well as exports. Processing inspectors distinguish crew hours, batch duration and processing capacity.
- Benchmark a mixed economy with up to 250 settlements, 2,500 facilities and 1,000 repeat routes.

## 0.3.52 · Better Supply Lines

- Allow land routes to ford narrow streams when both banks are passable. Each crossing adds travel time; wide rivers, lakes and seas still block trails.
- Set a minimum load and an optional destination stock target per good. The target accounts for unreserved local stock plus cargo already committed to the destination. Warn when the assigned crew cannot carry the minimum load.
- Recall cargo from the trail or a full destination. Carriers return the cargo to the origin and the route stays paused. If the origin is full, the cargo stays with the carriers.
- Prioritize local jobs before dispatch. Queued construction protects the stock it has gathered even while another material is missing.
- After three consecutive short meals, non-food workshops lose up to 35% of effective working time, proportionate to the missing share of meals. Severe hunger can also extend the minimum batch time. A full meal removes the penalty; food production, local gathering, hauling and construction are unaffected.
- Small founding parties now get an eligible worker where possible without cutting an existing crew.

## 0.3.51 · The First Supply Line

- Populate new settlements with actual founding parties and locally supplied provisions.
- Plan repeat shipments along terrain-aware land trails and monitor the receiving settlement’s food and next delivery. Cargo and return trips survive reloads, and blocked unloading keeps its cargo.
- When simultaneous shipments need the same stock, split the available load and give indivisible leftovers to the route waiting longest. Flag loads that are too heavy for the assigned crew.
- Avoid rebuilding map geometry for ordinary facility job progress. Remove legacy editor files not used by the campaign; retain live geography and rendering fixtures.

## 0.3.5 · Production & Construction

- Build working Woodworking Shelters and Communal Hearths with local wood, stone, and settlement labour. Construction reserves stock, spends it when work starts, and saves in-progress jobs.
- Turn delivered logs into boards and sawdust. Spend boards on a Plank Storehouse that expands local storage.
- Cook surplus fish or game with wood after residents eat. Finished batches enter local storage and can feed residents or fund other jobs starting the next day.
- Show recipe, crew, costs, progress and limits in facility inspectors, with linked Catalogue entries for goods, recipes and buildings.

## 0.3.45 · Catalogue references

- Add reusable inline Catalogue references with concise previews and direct navigation. Keep the resource map colour on natural resources and their identifiable raw goods.
- Wire references into surveys, map filters, inventory, production, placement and related Catalogue entries without changing simulation or saves.

## 0.3.44 · Native charts and player highlights

- Introduce a reusable, theme-aware chart for distributions and trends. Use it for the age distribution in setup, national Demographics and settlement Population.
- Use the player’s chosen highlight for Catalogue headers, category accents and the local survey banner without changing resource colours.

## 0.3.43 · Cell resource survey

- Add collapsible geography and civilization facts, categorized resource rows, and clearly labeled point estimates. Keep imported map goods and painted marks separate from simulated reserves.
- Show on resource map clears the previous resource selection. Manual filter changes can still combine layers.

## 0.3.42 · Atlas and inventory polish

- Give the right inspector a wider resize target and preserve mouse dragging across the map. Keep side-by-side panels available in compact desktop windows.
- Use a shared edge gutter for stockpile tables and move smaller category labels to the upper-right of each item cell.

## 0.3.41 · World Catalogue

- Browse nested, collapsible categories and alphabetical subgroups with entry counts. Search or filter to jump straight to matching entries.
- Refresh item detail pages, preserve the browse position after following related entries, and show ration values and food groups.
- This is a UI update; the campaign simulation and save format are unchanged.

## 0.3.4 · Feeding the First Settlement

- Feed residents daily from unreserved edible stock in their settlement after deliveries. Track what they ate, reserve coverage, and consecutive shortages.
- Give new campaigns dried apples worth 30 days of food at the default starting population. Retain edible provisions from older saves.
- Preserve progress for a load waiting on destination storage. Show unstaffed worksites as idle and label the last work day separately.
- Save format 8 adds meal records, serving remainders, and the food deliveries awaiting the next meal.

## 0.3.35 · Extraction and Economic Refinements

- Use a shared accessibility rule for geological reserves, worksite withdrawals, surveys, and map data. Surface deposits become unharvestable when their surface layer is gone.
- Charge both worksite delivery commands and automatic hauling for validated loads and routes. Budget each workday dynamically and carry unfinished abstract trips across days.
- Separate renewable fruit, berry, and bee product yields from their underlying natural stocks. Keep destructive harvest and recovery parameters data-driven.
- Expose worksite production calculations for future interface use. Save format 7 preserves existing campaign records and adds yield, trip, and labour state.
- Extend the active-economy benchmark to mixed crews working overlapping procedural deposits and habitats over 180 days.
