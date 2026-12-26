# 0.4.22 — Leaner Simulation

This release is deliberately separate from draft PR #102, the experimental background worker. The separate worker branch remains intact for future hardware testing. The active game retains its existing main-thread simulation, and improvements target player pacing and actual computation/serialization rather than introducing another simulation authority.

## Pacing and scheduling

Adjust real seconds per simulated day in Settings. Existing 1×, 2×, 5× and 10× multipliers describe requested time; actual speed depends on the device and work per day. Limit the work admitted by each clock callback so elapsed real-time demand after a stall cannot turn one slow task into a multi-day synchronous freeze. No simulated date is skipped simply to compensate for elapsed wall time; pause and food crisis alerts remain committed-day boundaries. The default remains unchanged unless the player chooses otherwise.

## Detailed history retention

The current economy, markets, supply forecasting, economic map and food/stockpile data use exact rolling windows at most 30 days long. Preserve those windows, not just the current calendar month. Older player data keeps settlement-level summaries; older rival data can use national summaries rather than retaining every historical town row. Preserve independent trade/cargo records and all physical stock, population, research and AI behavior. The saved history's reporting granularity changes, not the simulation; older v1–24 campaigns are validated and migrated to simulation save format 25. Detail older than the rolling window is not recoverable by settlement for rival nations; national totals and all player settlement summaries are preserved. Daily/monthly/annual folds must not double count overlapping partial periods.

## Extraction

Profile the actual shared-resource extraction system in a mature campaign. Prefer exact reuse of immutable geometry and same-day calculations with demonstrably valid invalidation; preserve shared reserve depletion, transport/storage limits and physical goods. Measure original and candidate on the identical checkpoint and distinguish CPU from elapsed wall time. No arbitrary throughput claims, no artificially changed economic rules to reach a benchmark.

## Validation

Compare main and candidate at matched seeds and geography: rolling 7/30-day data, actual inventories and trade records, asset/worker assignments, events, research, ranks and save restoration. Report intentionally compacted history separately. Check normal browser flows, pacing preferences and bounded catch-up, long campaign restores, and extraction performance and deterministic parity. Software-rendered cloud results are not hardware GPU benchmarks.

### Retention checkpoint: actual mature save migration

On two matched day-720 saves (same starting state before and after migration), clearing only older daily detail while keeping settlement summaries reduced the 10-rival JSON from 2,968,502 to 2,324,180 bytes, and the 30-rival JSON from 7,992,820 to 6,230,416 bytes. Coarsening only older rival rows by nation further reduced them to 1,967,291 and 5,304,698 bytes respectively (33.7% and 33.6% total reduction). Both had 61 prior daily buckets; both now retain 30. The migration preserved exact 7/30-day rows for all nations, all non-history state, and annual national totals. These fixture sizes are not a universal save size or CPU speed estimate; older player settlement summaries remain, and current physical state is entirely preserved.

The independent paired three-rival 730-day run from founding produced identical non-history gameplay SHA-256 `c82e05ad24ab72efb74e3f8b975200df3ec1403f1977b52250a0d349fbae89f9`, exact recent detailed rows and exact annual sums. Save JSON fell from 1,090,680 to 686,749 bytes (37.0%); history from 842,612 to 438,681 bytes. Timing during that run was contended and is not a clean speed estimate. Synthetic trade/rank tests that manually jumped the calendar now use the existing calendar-only `advance` helper so their fixtures satisfy the new retention invariant without running unrelated systems or weakening assertions.

### Extraction checkpoint: exact work and route reuse

A CPU profile of 90 mature 30-rival days identified `productionPlan` (about 31% of extraction samples) and `haul` (about 24%) as the largest subphases, with delivery-room calculation, repeated inventory measurements and worksite delivery geometry among their costs. The candidate reuses a field inventory measurement for all targets in one production plan, a day-local immutable inventory-version measurement for staged destination planning, and exact reach/route checks when the supporting geometry remains unchanged. Every staged deposit replaces the inventory object; actual sorted placement, compatibility, mass/volume, quantities, reserves and transaction order remain unchanged. Support/legal placement is checked on each route request; anchor, positions, range, radius, terrain and hydrology changes invalidate relevant cached results.

Four interleaved main/candidate restored runs per rival count (60 measured days, after 5-day warm-up from day 720) gave identical full simulation-state hashes on the extraction changes alone. Averaging the two runs per variant, the 10-rival extraction mean was 24.54→14.45 ms and the 30-rival extraction mean 79.41→58.17 ms; overall CPU/day mean was 91.05→61.80 and 210.11→160.22 ms respectively. The host was severely variable (30-rival baseline wall mean 129.8 and 185.95 ms), so these are directional observations, not promised percentage speedups or device requirements. The exact output parity and avoided measurements are the stronger evidence. Release-wide comparison with history retention is separate.

On a separate instrumented 15-day extraction comparison at the same mature 30-rival checkpoint, the full state hash was identical. Inventory-usage calculations fell from 29,153 to 16,355 (−43.9%), the goods entries measured from 201,810 to 89,115 (−55.8%), and `storageReach` evaluations from 6,978 to 390 (−94.4%; distance calculations from 13,956 to 780). Delivery, harvest, richness and lot-fitting call counts were unchanged. These are measured work-count reductions, not an estimate of overall speed.

### Independent integrated comparison

The Council compared the original main and the fully combined candidate from identical day-720 saves, restoring each, warming five days and advancing 60 further days. At day 785 both 10- and 30-rival variants matched canonical game-state hashes exactly (excluding only save version and intentionally changed history), all retained national commodity/category totals and the actual 7/30-day reports for every nation. Both final saves restored exactly.

| Rivals | Main save JSON | Candidate save JSON | Main history | Candidate history |
|---:|---:|---:|---:|---:|
| 10 | 3,164,125 B | 2,029,721 B | 2,512,088 B | 1,377,684 B |
| 30 | 8,573,632 B | 5,491,790 B | 6,850,546 B | 3,768,704 B |

Combined final saves are 35.9% smaller in both fixtures, with history approximately 45% smaller. For the 10-rival case 1,275 seven-day rows, 5,251 thirty-day rows and 770 aggregate national categories matched; for 30 rivals these counts were 3,365, 14,654 and 1,998. The whole integrated timing pair was noisy and did **not** establish a reliable end-to-end speed gain: 30-rival wall mean 135.54→139.76 ms, p95 254.18→327.65 ms; 10-rival wall mean 93.67→110.00 ms, p95 244.92→240.31 ms, on a heavily variable host. The cache count reductions and deterministic outcomes are reliable; the 50 ms day p95 target remains unresolved and actual hardware-backed frame/input performance is unmeasured.

Reproduction: generate a mature fixture with `scripts/profile-daily.mjs --rivals=10,30 --warmup=720 --days=1 --fixture=/path/checkpoint` on original main. Run `node scripts/compare-lean-fixture.mjs <checkout> /path/checkpoint-30.json 60` from the candidate for each checkout. Its `--check-days` option adds boundary reports; keep those outside timing runs.
