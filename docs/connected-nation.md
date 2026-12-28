# Alpha 0.3.87 — The Connected Nation

## Build an economy across settlements

1. Open **Economy → National economy**. Compare each settlement’s eligible workforce, spare workers and food runway. Inspect one settlement to review its local goods, workforce gaps, housing and growth. Designate a role to keep track of your intent and open linked facilities and research from the role’s details.
2. Establish a farm town where crops fit the land. The first fields cover at most one hectare. Learn **Field Systems** for plots up to eight hectares. Larger fields need proportionally more seed and field labour. Keep the field near storage and space planting dates so every crew and trail does not face the same harvest peak.
3. Learn **Granaries** to build dedicated grain, seed and preserved food storage. Compatible deposits prefer a connected granary. Learn **Grain Processing** to turn barley, wheat, maize or rice into food in a Grain Kitchen. Each bulk batch uses grain and timber billets. Learn **Food Preservation** to dry apples or smoke fish in a Drying Shed. Preserved batches carry fewer kilograms for the same or nearly the same food value as their ingredients. Keep gathering, hunting or fishing while new food sources mature.
4. Give a manufacturing town a food reserve and an input target. Use **Find supply options** when a target or local requirement is short. Review the origin’s available surplus, carrier count, load, one-way travel time and destination stock cap. Approve the route from the panel or adjust an existing one through Logistics. Inspect blocked cargo and free compatible storage before expecting it to feed the town.
5. Compare completed shelter, daily meal demand and eligible workers before expanding. At the immigration destination the panel shows people eligible to arrive under current conditions and how many of them would enter the workforce. Continue to configure annual quotas, lead applicant ages and the receiving settlement in Government. Existing regional access, household and pantry requirements govern admission.

## How the estimates work

| Readout | Meaning |
| --- | --- |
| Designated and actual role | The designated role is a reversible planning choice. The actual role weighs assigned workforce, established facilities and recent operating evidence. A new inhabited outpost can show Frontier development before an industry takes hold. Mixed activity can show Generalist. |
| Produced, used, imported and exported | Daily averages over the current settlement’s last 30 available campaign days. Production includes quantities created at the associated worksite. Imports and exports count completed cross-settlement transfers and exclude internal moves within one settlement. Historical rates include one-off activity such as construction. |
| Local shelf | Stored, reserved and unreserved goods in the town’s connected storage network. Field goods, recalled cargo and cargo waiting to unload are shown separately. |
| Commitments | Inventory holds, partial stock allocated to queued construction, fixed ingredients already spent on active batches, and physical cargo each have separate balances. Standing seed and export floors apply when choosing new withdrawals. |
| Food forecast | Full daily rations against the local pantry and committed arrivals with delivery dates, over the next 30 days. A late shipment cannot cover earlier meals. A loaded shipment may still be delayed at unloading. The forecast excludes future wild harvests, farm yields and workshop output. |
| Production potential | Estimated farm and workshop throughput at current staffing when inputs, suitable land and storage are available. Crop timing and current pantry movement appear separately. Wild production is visible in observed history and the established settlement and worksite food outlooks. |

Stock objectives protect an origin’s exports. A food objective is a reserve across edible goods using full local demand. Goods objectives retain unreserved amounts in their own inventory units. Construction and seed can claim different quantities of the same good, and the greater applicable route or stock floor protects the same shelf. Meals and local jobs continue to draw eligible supplies. Recommendation approval rechecks ownership, the current proposal and its quoted quantities, then calls the standard supply-route command.

Route selection considers nearby available suppliers, compatible storage, free carriers, land trails and existing routes. It can recommend reviewing a route that is already carrying cargo or changing an idle route. A town can draw provisions from several sources with different jobs and schedules. The first forecast is deliberately conservative and uses confirmed cargo. The player still needs to staff fields and approve proposals before they can supply the town.

## Implementation and scale

- The specialization and objective registry lives in `src/definitions/national-economy.js`. Technologies, recipes, facilities and inventory profiles use the existing registries. Player roles change no productivity multipliers.
- Settlement objectives and farm estimates save with their owning entities. Format 19 restores version 18 without adding objectives, towns, routes or inventory. Older crop estimates become available when a plot is configured or planted. The existing ledger folds history into monthly and annual totals. Route reports use an origin and destination index. National assessment reuses parsed daily ledger buckets and caches reports by immutable simulation snapshot and nation.
- The national panel builds only while visible, pages comparisons at 16 rows and throttles updates during accelerated playback. Trail suggestions run on request. The planner tests up to five nearby origins per request within 180 km, and inspects a bounded queue of requests. Approved routes continue to use the ordinary simulation for dispatch, unloading, return, recall, and carrier accounting.
- Rivals use the same food and workforce accounting, site commands, research, reservations, and domestic route planner. Each gets one staggered development turn per 12 days by default. `advanceCampaign` accepts `rivalPlanningInterval` and caps visits at 20 per day. The default permits one secondary settlement per rival, checked in roughly 90-day windows. Colonization, a reachable owned district, an eligible founder cohort, capital reserves and carried rations are required. Frontier claims still use existing food, stone, workforce and territorial rules.

## Validation

All 434 logic tests passed with `npm test`. The eight focused tests in `tests/national-economy.test.js` include two-year farm-to-capital and materials outpost supply, two years of immigration alongside domestic logistics, and a two-year three-rival founding scenario. It audits ledger totals against local inventories and loaded routes, checks workforce limits, restores intermediate saves, and exercises shortages, blocked unloading, reserve floors, stock protection, granaries and preserved food.

`npm run playtest:civilization` completed two 3,600-day campaigns on the procedural land map. The generous case grew from one rival capital to two rival settlements. The lean case grew from four rival capitals to eight rival settlements. Both restored at years one and ten. The lean player retained 79 residents at year ten with one day of provisions under its fixed build order. `npm run playtest:town-building` also passed its promotion and intake checks.

`npm run benchmark:logistics` measured the simulation and a full national assessment separately in the Cloud environment with Node 24. The simulation measurement covers 60 days after warm-up. Assessment times use fresh snapshots with previously indexed history, and repeated access to the same snapshot returns the cached report.

| Settlements | Facilities | Routes | Mean simulation day | Warm assessment | Save |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 30 | 5 | 3.02 ms | 1.06 ms | 0.09 MiB |
| 50 | 500 | 100 | 14.10 ms | 15.14 ms | 1.05 MiB |
| 250 | 2,500 | 1,000 | 69.61 ms | 40.88 ms | 5.38 MiB |

`npm run benchmark:rivals` first-month means were 26.2 ms, 68.2 ms and 221.8 ms/day for 3, 30 and 100 rivals respectively on the procedural fixture. These shared-machine measurements describe the workloads above. A concurrent 200-rival stress run averaged 856.2 ms/day with 302 worksites and a 7.43 MiB save. Simulation timings vary with geography and contention. Rendering uses its own checks.

The Chromium rendering smoke test and the full Logistics browser campaign passed. Logistics used the repository’s pinned Playwright 1.56.1 and covered the Nation submenu, objective changes, resource comparison, route approval and navigation to the selected route. A focused Chromium check also passed the new panel’s controls independently of the globe renderer. The full browser matrix was incomplete after timeouts in the campaign and production suites on the Cloud machine.

## Current limits

- Suggestions consider the best bounded set of local candidates, one shipment at a time. The planner may miss viable trails or better combinations of routes. It estimates round-trip capacity before delays and works alongside the existing manual route editor.
- Format 18 has no exact historical cross-settlement import and export attribution. Version 19 starts the split with new movements. Earlier production, consumption, and combined transfer history survive.
- Preservation improves transport density and storage compatibility. Food still has no spoilage clock. Farm planning uses existing climate suitability and growth days without a seasonal planting calendar or irrigation. It assumes labour, inputs and compatible storage for the quoted potential.
- Rival development uses a bounded opening strategy and the same immediate founding relocation used by the Council. It stays within land transport and existing domestic tools. Player immigration retains its finite regional pool. Interregional and international migration, negotiated markets, and unattended player management remain future work.
