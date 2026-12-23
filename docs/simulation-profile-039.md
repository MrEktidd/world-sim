# Daily simulation profile and stock cohorts (0.3.9 correction)

The daily loop was instrumented with an optional `profileStage(name, ms)` callback; normal simulation behavior and ordering remain unchanged. `scripts/profile-daily.mjs` starts the deterministic 576-cell food/labour benchmark world, can save an intermediate fixture, reloads after the measured window, and reports stage mean, p95, max, state SHA-256, stock count and conflict counts. Profile output includes coarse and fine-resolution campaigns. Timings are host-specific and subject to shared-machine load; none is a guarantee for weaker PCs.

## Finding

On the original PR head (`dc9c39e`), after 720 simulation days, extraction plus tool wear cost 14.75/56.79/255.68 milliseconds per day out of 17.58/66.50/284.71 for 3/10/30 rivals (84–90%). The separately timed wear stage in the follow-up run was 0.01–0.02 ms/day; equipment replenishment was about 0.00–0.01 ms/day. Food-outlook reporting was 0.12/0.21/0.97 ms/day. Spoilage and age stamping together cost under 2 ms/day at 30 rivals. Weekly reporting, wear or equipment scans alone would not materially solve the measured slowdown. Tools are already abstracted into shared reservation condition bins, with productive crew hours and no idle/hauling wear. No weekly equipment accounting state was introduced.

The largest cost is repeated fine-grained stock/tile extraction. The exact-preserving optimization caches static footprint reduction totals, binds stock and recovery lookups once per target, and copies sparse stock dictionaries efficiently on actual writes. Depletion and recovery fractions, harvest draws, ration consumption, spoilage dates, shipments, construction and research remain daily. Same saved 100 m fixtures, restored and warmed five days, yielded identical final JSON hashes after 30 measured days (726–755) before and after the extraction-only change:

| Rivals | Whole-day mean, ms | Whole-day p95, ms | Extraction mean, ms |
|---:|---:|---:|---:|
| 3 | 21.73 → 15.81 | 34.18 → 25.59 | 17.60 → 12.29 |
| 10 | 67.81 → 54.86 | 144.98 → 87.05 | 53.90 → 44.38 |
| 30 | 255.22 → 219.78 | 374.16 → 396.68 | 228.63 → 189.44 |

The 30-rival tail did **not** improve in this sample. Exact SHA-256 parity: 3 `1793bc1b1e5c807f6294d4d459da128b06ae66183265b080d3b6bdd3e700279e`; 10 `1004ba4ef132a03c596e1b8053d3c498135bfcd44d172d21deb00a731f959e0f`; 30 `312d800ff358d2123ad801a760dd95d0c638a21f691d469c24ef6649d634355f`.

## New-world cohort abstraction

New maps prepared by the campaign workspace use 250-meter physical stock cohorts instead of 100 m. Each still has an initial area-scaled reserve, local depletion shared by overlapping crews, dated recovery and finite inventory output. A cohort is a larger spatial aggregation, not an individual tree or animal. Existing archives retain their original `stockResolutionM` and exact physical stock keys; legacy implicit/physical: keys remain 100 m. No stock migration or conversion occurs. 250 m maps have a coarser local reserve distribution, so their harvest histories and economic growth need not match an old 100 m map exactly.

Fresh same-seed campaigns at day 720, then days 721–750 (original PR 100 m vs corrected extraction and new 250 m default, both no organic wars):

| Rivals | Stock tile records at day 720 | Population at day 720 | Towns | Facilities | Whole-day mean, ms | Whole-day p95, ms |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | 2,486 → 364 | 382 → 383 | 7 → 7 | 23 → 23 | 17.58 → 5.26 | 39.54 → 12.93 |
| 10 | 7,951 → 1,281 | 1,258 → 1,265 | 19 → 19 | 73 → 74 | 66.50 → 20.77 | 139.47 → 30.93 |
| 30 | 27,152 → 4,334 | 3,688 → 3,684 | 45 → 45 | 212 → 213 | 284.71 → 116.89 | 525.39 → 513.10 |

The 30-rival extraction mean fell from 255.68 to 72.70 ms/day (72% lower), and saved JSON at day 750 from 9.80 to 7.34 decimal MB. Large rival-planning and extraction spikes remain: the corrected 30-rival sample had a 764.06 ms maximum and still exceeds the 100 ms p95 design target. Day-720 hungry-town counts were 1/1/5 before and 1/1/4 after. These are one seed and a short measured window, not proof of universal balance or weaker-PC suitability. Daily consumption and reserve accounting continue to matter.

A separately forced legal foreign-war scheduling fixture (10 rivals, 250 m, days 726–755, three explicit wars, two surviving formations) reloaded successfully and measured mean 40.95/p95 92.44 ms/day. Some of its foreign pairs are non-adjacent because the benchmark map does not naturally produce wartime borders. This is not a contested march/arrival load test, and these profiling results preceded the integrated military fixes.

A repeat 30-rival 250 m run measured 60 days after restore: mean 86.87 ms, p95 181.45 ms. A separate 30-day legal forced-war scheduling fixture with 30 rivals, three wars and two formations measured mean 72.66 ms, p95 112.76 ms. Both still exceed the 100 ms p95 design budget; these sparse encounters do not test heavily contested simultaneous arrivals.

## Reproduction and regression evidence

Run in a fresh checkout with Node 24:

```sh
node scripts/profile-daily.mjs --rivals=3,10,30 --warmup=720 --days=30 --fixture=/tmp/worldsim-profile
node scripts/profile-daily.mjs --rivals=3,10,30 --days=30 --fixture=/tmp/worldsim-profile --reuse
node scripts/profile-daily.mjs --rivals=10 --days=30 --fixture=/tmp/worldsim-profile --reuse --wars
```

For an original-PR comparison, use the same profiler and stage hooks with its original extraction source and original 100 m new-campaign initialization. Reuse the original fixture for exact optimization-only parity. Compare fresh same-seed fixtures for the 250 m abstraction; never overwrite actual campaign saves. The integrated correction passed all 464 logic tests; 49 focused extraction and simulation tests also passed after extending overlapping-crew conservation to 250 m and testing that the new campaign workspace initializes at 250 m while old v20 physical reserves restore at 100 m.

Future scaling work should focus on finer profiling of extraction, compact immutable stock storage or spatial stock pages, and mature wartime arrival / rival decision spikes. Do not promise a 30-rival performance target from a first-month benchmark or eliminate exact daily economic events merely to reduce their reporting frequency.
