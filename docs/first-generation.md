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

Founding samples the center and four nearby patches per finalist. The survey checks 24 points on three rings, tries at most five placements and displays up to three sites. A missed deposit or disconnected trail can leave no suggestions. Long-run rates use year two of an isolated replay. Other crews, limited storage, weather and depletion may change results. Forecasts are transient and discarded on campaign changes.

For a matched check, use `scripts/profile-daily.mjs --rivals=3 --warmup=720 --fixture=/tmp/mature` on 82053df, then run with `--rivals=3 --reuse --days=60 --fixture=/tmp/mature` on both revisions. One local comparison of days 726–785 with 7 towns and 35 worksites gave identical final state hashes. Mean wall time was 18.35 ms/day on main and 21.03 on the draft, with p95 44.91 and 55.06 respectively. These single runs shared a machine with browser tests. They cannot establish a speed improvement or rule out a regression.

Use `npm test` and `bash scripts/test-browser-ci.sh first-generation`. Set WORLD_SIM_SCREENSHOTS to an output directory for captures.
