# 0.4.21 — Economic Balance & Performance

This is a focused follow-up to the Age of Commerce, not another economy system. The goal is to make existing decisions clearer, free up workers that cannot productively work, and remove repeated computational work without changing physical inventories or save formats.

## Player-facing changes

- **Economy → National economy → Next decisions** is a compact, prioritized review drawn from the existing settlement assessment. Recorded hunger and forecasts are labeled separately; real blocked routes open their own inspector, available workers can open the exact settlement workforce, and a visible production gap can open an unlocked recipe at an existing workshop. The player remains in control; none of these buttons silently issues an order.
- Commercial delegation releases managed workers only when every order is idle or blocked and no batch is paid. It reassigns them when genuine inputs and storage become available, preserves manual queues and ready alternatives, and avoids repeated failed assignment transactions. A managed order may select a different unlocked recipe producing exactly the same good if its current recipe is blocked and a viable alternative exists.
- Rivals use valid local stockpile placement. Previous 55m positioning was always rejected by the settlement's 75m separation requirement; now the normal player-equivalent placement command tries up to four bounded local positions. A blocked returning foreign cargo can prioritize a legitimate depot where real capacity is insufficient, without creating resources or deleting cargo. Existing one-stockpile cap remains; no guarantee of universal caravan recovery.
- The stockpile ledger reuses the visible row controls and updates only changed numeric cells when the row identity/order is unchanged. Filtering, sorting, membership, pagination, Catalogue links, keyboard focus, zero styles and live values remain intact. Save frequency and recovery guarantees are unchanged.

## Performance evidence and limits

A mature matched 30-rival campaign (42 towns, 268 starting sites) exposed expensive repeated destination-plan creation in the extraction and hauling stages. Capacity-only previews now sum integer tick capacity, cache it per settlement/good within the day's staged inventory ledger, and invalidate the settlement cache on real delivery. Actual placement and stock withdrawals still use the existing authoritative plan. Same-day mixed-goods deliveries and restoration are explicitly tested.

In a 20-day instrumented probe, 32,273 capacity queries required **27,212 full sorted placement plans before, 3,284 after** (87.9% fewer); 8,294 aggregate room misses. Two matched 90-day timing pairs from the same restored day-720 state reached byte-identical final state hashes. Pooled extraction-stage mean 46.67→40.11ms; pooled process CPU/day 124.27→112.98ms; pooled wall mean 89.96→80.06ms. Individual pairs varied materially with shared machine load; one was slower, the other faster. Average pair-wall p95 167.52→158.53ms, still well above the 50ms target. This is an evidenced reduction in work, not a device-wide speed guarantee. Use `scripts/profile-daily.mjs --rivals=30 --warmup=720 --days=90 --fixture=../commerce-checkpoint` and reuse that identical save with `--reuse` for matched tests; the script now reports both CPU and wall plus final state hash. Do not compare differing campaign trajectories as an equivalent performance benchmark.

Synthetic Chromium ledger test (100 changing-value updates; 164 storable goods, 40 visible rows) measured mean 18.52→1.69ms and p95 33.1→4.7ms; hidden mean 9.56→0.53ms and p95 14.5→1.2ms. Three-goods mean 1.33→0.31ms. These measure the ledger DOM update, not global frame rate or a player's computer. Resource-view dirty/render overhead and extraction geometry for a cold campaign still warrant dedicated profiling.

## Gameplay validation

`node scripts/benchmark-commerce.mjs --rivals=3,10 --geographies=ordinary,continental,islands --days=730` adds actual geographic variation and rival hungry-town-day/severity counters. All organic campaigns use real generation and autonomous simulation, not injected demand or forced trade. No trade on an isolated or self-sufficient map is a legitimate outcome. The controlled benchmark still demands a real repeat exchange; the existing 3-rival decade CI verification is retained.

Isolated workshop correction, matched 730-day organic samples (before→after; differs from the final integrated storage-planner trajectories):

| Geography / rivals | Completed trades | Missed ration % | Free workers |
|---|---:|---:|---:|
| Ordinary / 3 | 6→0 | .61→.60 | 16→21 |
| Ordinary / 10 | 13→11 | 1.51→.61 | 96→110 |
| Continental / 3 | 0→0 | 2.80→2.80 | 52→52 |
| Continental / 10 | 7→7 | 2.61→2.61 | 109→113 |
| Islands / 3 | 6→2 | 7.86→8.34 | 13→22 |
| Islands / 10 | 11→11 | 1.48→1.48 | 163→165 |

The ordinary 3-rival sample made more footwear and met more local demand, reducing its need for trade; in a full decade it completed 11 genuine exchanges across three different relationships and restored successfully. The isolated storage repair on continental 10-rival built nine legal depots, reduced blocked cargo days from 456 to 0 and returning days from 444 to 0, with no stranded caravan at year two; trade counts 7→4 and hunger severity 2.61→1.26%. This is a changed economic trajectory, not identical simulation for that gameplay fix. Focused return-conservation regression verifies cargo and crew are preserved and released, no barter completion is fabricated, and save restoration succeeds.

Final integrated revision: 566 logic tests, controlled 240-day verification (3 completed exchanges), and 3-rival 3,600-day verification (10 completed exchanges among 3 repeating pairs, exact restore). Six integrated 730-day cases restored successfully with **zero blocked or recalled days and no cargo still stranded at the end**. The ordinary 3/10 samples completed 3/9 exchanges, continental 0/4, islands 0/15. Missed ration percentages were respectively 0.69/0.36, 3.09/1.26 and 0.46/0.50. Some geography-specific hardship persists; the continental 3-rival case increased slightly compared with the baseline. These are useful balance probes, not playtest certification for every world.

## Next design work

- Play several genuine campaigns by hand. Balance depends on map and player strategy; no single sample certifies healthy play on all geographies.
- Investigate cold generation, extraction/haul scaling and resource overlay GPU work independently. Reassess 30 and larger rival counts on controlled weaker hardware. Autosave remains 30 seconds during continuous play, with explicit pause/visibility flush and recovery checkpoints.
- Before geographic expansion, audit other rival placement offsets (including hearths), depot location/upgrade logic, and return-capacity reservations for fully saturated networks. Do not delete goods or invent storage. Economy and logistics already provide meaningful choices; currency and deeper geopolitics can follow a stronger regional loop.
