# Economic Foundations 0.4.0

## Preflight and implementation plan

The starting point is `8ec5a66` (0.3.9). Its daily profiler separates extraction, transport, research, and rival development. Version 21 archives preserve the original physical stock resolution. 0.3.9 starts new campaigns with 250 m stock tiles. Older archives can also contain angular stock keys. The 464-test logic suite passed, and the unmodified game launched through its campaign entry point in Chromium.

- Procedure-based geology and species feed `ResourceQuery`, the renderer, surveys, and worksite placement. Extraction already caches worksite geometry and the canonical reserve density; its daily richness and harvest passes still iterate the fine stock tiles. Keep terrain sampling and generation at their current scale and aggregate the footprint into geographically bounded, resource-specific pools. Key reserves on geography and resource ID. An operating region contributes only the productive overlap sampled for that resource.
- The daily engine develops rivals through the same placement, workforce, and worksite commands. Worksite extraction and hauling share the crew's labour budget and field inventory. Equipment and research modify productive hours and rates. Forecasts already replay the worksite planner against a private inventory and stock draft. Route arrivals, meals and crop cycles, local processing and research, and outbound dispatch run in that order. Keep those stages and ledgers intact.
- Prove pooled timber through both owners, the shift forecast, depletion and dated regrowth, survey and map queries, and archive reload. Preserve legacy reserve keys, balances, recovery timestamps and extraction behaviour by running the same planner with the saved finer grid. New campaigns select the pool geometry explicitly. Expand to gathering, hunting, fishing and surface deposits once timber passes. Quarries are still planning-only.
- Share a quantity-based throughput contract across extraction and processing. Keep the current recipe durations, batches, field and local storage checks, food protections, and farm season rules. Exercise a synthetic high-capacity process with the same planner and show that costing depends on inputs, outputs and constraints. Keep current hauling and storage timing.
- Re-run the matched profile, existing logic and browser suites, and campaign playtests. Document reserve semantics, balance changes, timing misses and the 0.4.1 handoff.

## Shared reserves

New campaigns sample operating regions using the existing 250 m stock-sampling setting. They group positive resource and habitat samples into approximately 1 km latitude-adjusted pools. Each pool key is a geographic band and column. Each resource in it has its own balance. Sites cache the covered pools and their sampled productive overlap. The cache refreshes when a site, map, generation rule, stock model or supporting settlement position changes. Fields, borders, placement requirements, and geological and ecological layers keep their existing geometry.

A pool's initial capacity comes from the same procedural quantities over its full footprint. Every owner draws from the same balance. Access is bounded by the amount sampled inside the operating region and the remaining fraction of the pool. Daily crew priority rotates as before. Within a pool several patches of the same habitat can share one population or reserve. Coastal and freshwater fisheries still require their respective habitat. Narrow streams use the existing clipped river strips. Very small patches are subject to the map and survey sampling limits.

Only debited pools become stock records. Each dated renewable balance approaches its initial capacity lazily. Pooled balances use their actual recovery curve because the legacy rounding threshold can erase a whole shift's harvest in a large reserve. Geological stock stays depleted, and the surface method cannot harvest the buried fraction. Fruit, other renewable plant yields, and bee products debit yield balances. The underlying plants and bee population retain their own roles in yield calculations.

## Capacity and forecasts

Production rates are in lots per work hour. The planner applies technology, equipment and geographic access, then bounds work against inventory, extractable input, and allocated crew time. Hauling still consumes hours from the same crew. Field goods and route cargo reach settlement inventory when the existing delivery ledger records arrival.

Workshops quote inputs and output storage in aggregate and prepay one active batch of funded lots. Capacity is defined by the recipe. The shipped recipes have a capacity of one lot per batch and keep their existing elapsed time, input protections and consumption rules. The aggregate fixture uses a fixed bill of materials. Recipes with interchangeable goods or alternate inputs remain limited to one lot. Allocating mixed alternatives across multiple lots is deferred. A facility can retain prepaid progress while waiting for storage. Test fixtures demonstrate a million-lot quote and a multi-lot batch surviving reload. A constrained quote uses a bounded search over aggregate quantities. Production and delivery commit through the existing ledgers. Farm growth and harvest windows retain their existing seasonal rules.

The shift estimate replays earlier crews that can affect a shared reserve or supporting town. It follows the same rotation as the day update and includes indirect dependencies. The replay stops at 12 earlier crews or two cold worksite footprints and falls back to a labeled isolated estimate when it crosses either bound. The longer food estimates use the same harvest, hauling and recovery calculations, with the available first-shift replay and later shifts simulated for the selected crew alone. The inspector shows geometric pool access even while idle and dates each recorded availability reading. Observed deliveries and the current pantry outlook stay separate from estimated first harvest and arrival.

## Save compatibility

Simulation format 22 stores the stock-model version, pool resolution and resource groups. Versions 1–21 are restored on their original stock grid, including supported angular fallback records. Reserve values, depletion and recovery timestamps keep their old meaning. Existing campaigns and new campaigns execute the same worksite planner with different stock geometry. Validation rejects a stock entry at the wrong resolution for its resource. Stock model version 1 records a fixed resource-to-group mapping in code, so introducing a new recipe cannot silently change the stock grid of an existing campaign. A regression archive captured on 0.3.9 preserves a depleted angular entry and a recovering physical entry through new harvests and reloads. The 1 km pooling benefit applies to new campaigns. Current-format snapshots reload mid-harvest, mid-haul and during workshop production.

## Matched profiling

Both releases ran `node scripts/profile-daily.mjs --rivals=3,30 --warmup=720 --days=60` on the same host and seed using Node 24.24.0. Each measurement covered days 721–780. The final comparison ran consecutively with browser checks paused. Neither fixture produced organic wars. Counts describe the final day. Modified stock records are sparse geographic records. Site–pool links count each worksite target's references, including repeated references to the same shared pool. Save sizes are serialized JSON bytes.

| Release | Rivals | Towns | Worksites | Changed tiles | Changed pools | Site–pool links | Save bytes | Day mean (ms) | Day p95 (ms) | Extraction mean (ms) | Extraction p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.3.9 | 3 | 7 | 24 | 365 | — | — | 977,550 | 13.46 | 33.36 | 8.70 | 16.32 |
| 0.4.0 | 3 | 7 | 23 | 0 | 41 | 281 | 949,269 | 11.63 | 24.77 | 7.49 | 14.81 |
| 0.3.9 | 30 | 46 | 221 | 4,346 | — | — | 7,394,348 | 77.48 | 160.12 | 54.03 | 98.79 |
| 0.4.0 | 30 | 51 | 221 | 0 | 485 | 2,649 | 7,490,638 | 47.80 | 67.34 | 27.30 | 40.04 |

The 30-rival extraction mean fell by 49.5%, just short of half. Its whole-day p95 reached 67.34 ms against the 50 ms target. The same fixture has 89% fewer changed natural stock records and five more towns. The chronology, inventories and other save components keep the overall save size close to 0.3.9. The in-memory ledger still copies its sparse record dictionary when it writes changes.

The default fixture had zero active timber pool links in the timber-only checkpoint. `node scripts/profile-timber-pools.mjs` measures four active, overlapping spruce crews on the same geography under the two stock models. The fine grid carries 140 site–stock links. The pool grid carries 24. Both produce 152 logs in the 20 measured days. Two short alternating runs measured mean extraction ranges of 0.43–0.62 ms for fine stocks and 0.32–0.57 ms for pools. Those ranges overlap.

The 100,000-cell world fixture ran 120 crews for 180 days across gathering, hunting, timber, stone, and fishing, including connected land, aquatic and blocked haul routes. It had 1,067 site–pool links and seven changed pool records. Sustained mean day time was 74 ms, compared with 146 ms in the baseline sample. Its cold day took 2.76 seconds, compared with 2.09 seconds on the baseline. The large-world runs overlapped other validation, so treat wall times as indicative. Run `node scripts/benchmark-civilization.mjs --100k`, optionally with `--fine-stocks` for a control using the same fixture.

The high-capacity workshop test quotes one million lots using one inventory availability read, the same as a one-lot quote with the same recipe and inventory layout. It debits one million logs and plans six million boards plus two million units of sawdust using aggregate integer inventory quantities. The short-input variant uses fewer than 24 availability reads.

## Playtest notes and Council handoff

The 360-day food playtest had zero hungry days on the generous and ordinary starts. The lean scenario issued a food warning on day 144 and first missed meals on day 155. It had 143 hungry days with the fixed staffing plan. The intended warning, research, and food-delivery checks passed.

All 475 logic tests passed. GitHub Actions passed its Node 22 logic job and all eight Chromium suites. Local Chromium also passed the updated production smoke through the game entry point, including the Shared reserves readout, harvested timber delivery, save and reopen, board production and food processing. [GitHub Actions validation](https://github.com/MrEktidd/world-sim/actions/runs/51672602208)

The two-year provisioning check verified first deliveries and settled output for all seven fixed plans, including coastal and river fishing. The logistics benchmark conserved cargo across runs up to 250 settlements and 1,000 routes. The longer town-building script still missed Town promotion in the managed ordinary scenario on both 0.3.9 and 0.4.0. The first shortage moved from day 354 to day 437. The ten-year generous scenario passed on 0.4.0 and first ran short on day 1681 on 0.3.9. The open and restricted immigration variants both promoted on 0.4.0.

Council review should consider the changed fresh-game balance, especially shared renewal and the length of the lean shortfall. The remaining performance work is the mature daily tail and cost of cold footprint and reserve sampling. Schedule commodity consolidation, storage and hauling changes, equipment controls, settlement autonomy, and larger rival and route scheduling for 0.4.1–0.4.2. The 0.4.0 branch ends at Council review.

## Council corrective pass

The reserve panel reports which pools a worksite can reach even before its first shift. Separate worksite regions can share a pool, including with other nations. The first-delivery panel marks harvests and arrivals as estimates even while the long-run forecast is pending or falling. The contested single-lot fixture gives the first rotating crew the lot and verifies the other crew has no first-shift output. The displayed pantry outlook uses current stock and demand.

### Repeated warm profiling

The baseline was `2a06ec5`. Both versions loaded the same day-720 30-rival archive, warmed for five days and timed days 726–785. The three pairs ran alternately on the same host, without running browser checks or other benchmarks during that sequence. Every run ended with 51 towns, 221 worksites, 485 changed pools and the same serialized campaign hash `79687f9c7f02…`.

| Pair | Build | Day mean (ms) | Day p95 (ms) | Extraction mean (ms) | Extraction p95 (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Baseline | 61.01 | 119.52 | 33.22 | 63.09 |
| 1 | Corrected | 63.69 | 113.94 | 36.16 | 57.81 |
| 2 | Baseline | 73.08 | 115.00 | 42.76 | 68.97 |
| 2 | Corrected | 63.78 | 103.46 | 36.97 | 64.33 |
| 3 | Baseline | 68.72 | 116.62 | 38.91 | 59.58 |
| 3 | Corrected | 75.09 | 120.73 | 43.23 | 59.25 |
| Median | Baseline | 68.72 | 116.62 | 38.91 | 63.09 |
| Median | Corrected | 63.78 | 113.94 | 36.97 | 59.25 |

The timings vary across runs. The medians show no daily throughput regression in this fixture, and the matching saves confirm identical campaign outcomes. The repeated p95 remains above 50 ms.

### Active war and distributed production

The same mature save staged a legal rival raid and garrison at districts 107 and 131. Recruitment used workers, equipment and provisions. The raider paid 20 rations for a two-day march. Two existing staffed looms each received 18 kg of flax as explicit fixture setup. No rival count, site count, geography or natural abundance settings were reduced.

Both 60-day runs had active war throughout, three formations at peak, 13 moving formation-days and three repulsed raids. Production came from 179 sites across 44 towns and 30 owners, spanning about 20° of longitude and 18° of latitude. Both runs debited 479 renewable pools, had real route cargo on all 60 days, completed 519 deliveries and recorded 12 funded loom batches and 12 corresponding input withdrawals. Both saves reloaded.

| Build | Cold restore (ms) | First day (ms) | Later day mean (ms) | Later day p95 (ms) | Extraction mean (ms) | Extraction p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 296 | 1,801 | 77.49 | 198.18 | 42.11 | 111.98 |
| Corrected | 240 | 1,956 | 82.49 | 155.80 | 51.10 | 109.35 |

The war run validates the workload and game rules. Its single timing sample per build does not establish a wartime speedup. Use `node scripts/profile-council.mjs --fixture /path/to/mature-30.json`. The baseline comparison takes `--repo /path/to/baseline-checkout`. Generate the mature archive with `node scripts/profile-daily.mjs --rivals=30 --warmup=720 --days=60 --fixture=/path/to/mature`.


### Selected inspector on a mature campaign

The Chromium profile used the original player town in the 30-rival save, with two three-worker spruce sites sharing reserves and one reserved axe at the selected site. The fixture supplied the otherwise unattended town with 250 kg of dried apples, granted the existing axes technology, and started the timber crews at the selected rotation. Each run kept the real worksite panel mounted and measured 15 actual state refreshes, including style and layout. The selected crew was in the final 6.3% of the rotation. Both builds produced 60 logs at the selected site and 58 at the competing site during the sampled shifts.

| Build | Cold campaign load (ms) | Survey and placement (ms) | First day (ms) | Inspector and layout mean / p95 (ms) | Next frame mean / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 305.5 | 149.4 | 2,357.0 | 59.68 / 144.30 | 66.68 / 168.10 |
| Corrected | 233.7 | 234.3 | 1,549.5 | 8.83 / 20.60 | 19.88 / 52.90 |

The browser ran with software rendering, and the cold and placement columns are single measurements. The inspector timings cover its real update and layout, while the next-frame timings also include scheduling and the rest of the loaded page. These are measurements of a selected panel under late shared-reserve contention on this host.

Run `node scripts/profile-council.mjs --inspector --url http://127.0.0.1:8814 --fixture /path/to/mature-30.json` with the corresponding checkout served at that URL. Use `--repo` for the baseline engine and point `--url` to its own server.
