# The First Generation

The Amber Sound is original fixture geography created for World Sim with a bounded Voronoi mesh and manually composed hills, bays and biome regions. The checked-in Full JSON is the reproducible source. It contains 530 cells and no custom starting grants. Import, world placement, resource generation, campaign storage and founding follow the custom importer.

## Measured openings

Run `node scripts/playtest-generation.mjs`. Each start uses the existing benchmark cell and default population and stores. The player checks nearby food every seven days while below 45 pantry days, selects a non-overlapping site by delivery and hauling, and keeps at least four workers free when adding a crew. All saves round-trip at day 180. No simulation commands are injected by the game UI.

| Start | First food | Hunger days | Unmet | Delivered / demand (rations) | End pantry days | Free workers | Result after 360 days |
|---|---:|---:|---:|---:|---:|---:|---|
| Generous | 1 | 0 | 0 | 99,997 / 44,070 | 73.3 | 48 | Village, Cultivation and delivered harvest |
| Ordinary | 1 | 0 | 0 | 77,747 / 44,070 | 56.5 | 51 | Village, Splitting wedges, surface stone delivery and manufacturing batch |
| Lean | 1 | 0 | 0 | 87,696 / 44,070 | 68.7 | 32 | Village, Cultivation and delivered harvest |

Gross delivery includes food that can subsequently spoil. The industry run releases its stone crew after one delivery. Leaving it active in a trial led to 56 hunger days. Check storage as well as staffing when expanding. The unchanged fixed first-year lean plan had 143 hunger days, first missed meal on day 155. The existing two-year adaptive lean benchmark recorded zero missed meals.

## Limits and verification

Founding comparisons scan in cancellable 128-cell batches, retain up to 32 candidates per terrain plus a bounded spatial fallback, then sample the center and four nearby patches per finalist. At most four finalists receive resource samples. Recommendations prioritize usable methods and show locked potential separately; delivery trails are checked only after founding. Manual map placement remains available if no candidate is found. The survey checks 24 points on three rings, tries at most five placements and displays up to three sites. A missed deposit or disconnected trail can leave no suggestions. Long-run rates use year two of an isolated replay. Other crews, limited storage, weather and depletion may change results. Forecasts are transient and discarded on campaign changes, day ticks, and navigation away. Explicit surveys share the bounded 16-job forecast queue with worksite timing and long-run forecasts. Each browser slice has a six-millisecond target; one expensive individual operation can still overrun that target.

For a matched check, use `scripts/profile-daily.mjs --rivals=3 --warmup=720 --fixture=/tmp/mature` on 82053df, then run with `--rivals=3 --reuse --days=60 --fixture=/tmp/mature` on both revisions. One local comparison of days 726–785 with 7 towns and 35 worksites gave identical final state hashes. Mean wall time was 18.35 ms/day on main and 21.03 on the draft, with p95 44.91 and 55.06 respectively. These single runs shared a machine with browser tests. They cannot establish a speed improvement or rule out a regression.

Use `npm test` and `bash scripts/test-browser-ci.sh first-generation` (the latter is now in the official CI matrix). Set WORLD_SIM_SCREENSHOTS to an output directory for captures. Use `node scripts/benchmark-founding.mjs` or `--300k` to check large synthetic geography scan and legal placement time independently of rendering or resource generation. Neither is a full hardware/browser responsiveness test.

## Council correction pass

The guide now uses the player trade counter / own successful barter history, never rival-only exchanges. Each national development path has independent advice; evidence comes from the same report used by Development. Food advice can open the explicit survey directly, with construction retained as an alternative. Founding comparisons have a selected state and are cancellable, and survey labels show actual units and bearing.

Repeated serial CPU-only profiling (same fixture and exact state hashes, no concurrent browser rendering):

| Case | Main median run mean | Corrected median run mean | Main median p95 | Corrected median p95 |
|---|---:|---:|---:|---:|
| 3 rivals, mature | 7.19 ms | 8.39 ms | 14.49 ms | 17.36 ms |
| 30 rivals, 365-day campaign | 71.62 ms | 65.35 ms | 118.21 ms | 98.93 ms |

Two runs per revision, 60 / 120 measured days respectively. Swapping only the original main extraction module back into the corrected source produced 7.37 / 67.79 ms median means. All same-sized scenarios produced identical hashes. The spread across repeated main-only measurements is substantial (30-rival mean 54.75–79.79 ms). Neither a day-tick speedup nor a causal regression is established. This CPU-only comparison does not measure UI, WebGL or weak-player hardware.

Large founding checks on synthetic real cell geometry (no resource layer or rendering): 100k cells returned four legal distinct locations in 89.33 ms total generator execution (longest individual step 1.89 ms); 300k returned four in 358.16 ms (longest individual step 92.19 ms). The UI yields between scan batches and validation/sample steps rather than blocking for the full comparison. A single operation or GC may still exceed its slice. The regular resource-enabled fixtures and browser tests exercise survey and founding on smaller maps.
