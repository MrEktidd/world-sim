# Economic Foundations 0.4.0

## Preflight and implementation plan

The starting point is `8ec5a66` (0.3.9). Its daily profiler separates extraction, transport, research, and rival development. Version 21 archives preserve the original physical stock resolution. New campaigns currently use 250 m stock tiles. Older archives can also contain angular stock keys. The 464-test logic suite passed, and the unmodified game launched through its campaign entry point in Chromium.

- Procedure-based geology and species feed `ResourceQuery`, the renderer, surveys, and worksite placement. Extraction already caches worksite geometry and the canonical reserve density; its daily richness and harvest passes still iterate the fine stock tiles. Keep terrain sampling and generation at their current scale and aggregate the footprint into geographically bounded, resource-specific pools. Key reserves on geography and resource ID. An operating region contributes only the productive overlap sampled for that resource.
- The daily engine develops rivals through the same placement, workforce, and worksite commands. Worksite extraction and hauling share the crew's labour budget and field inventory. Equipment and research modify productive hours and rates. Forecasts already replay the worksite planner against a private inventory and stock draft. Route arrivals, meals and crop cycles, local processing and research, and outbound dispatch run in that order. Keep those stages and ledgers intact.
- Prove pooled timber through both owners, the shift forecast, depletion and dated regrowth, survey and map queries, and archive reload. Preserve legacy reserve keys, balances, recovery timestamps and extraction behaviour by running the same planner with the saved finer grid. New campaigns select the pool geometry explicitly. Expand to gathering, hunting, fishing and surface deposits once timber passes. Quarries are still planning-only.
- Share a quantity-based throughput contract across extraction and processing. Keep the current recipe durations, batches, field and local storage checks, food protections, and farm season rules. Exercise a synthetic high-capacity process with the same planner and show that costing depends on inputs, outputs and constraints. Keep current hauling and storage timing.
- Re-run the matched profile, existing logic and browser suites, and campaign playtests. Document reserve semantics, balance changes, timing misses and the 0.4.1 handoff.

## Matched baseline

Run `node scripts/profile-daily.mjs --rivals=3,30 --warmup=720 --days=60` on Node 24.24.0. The existing profiler found no organic wars in either fixture. Save sizes are serialized JSON bytes.

| Rivals | Worksites | Changed stock tiles | Save bytes | Day mean (ms) | Day p95 (ms) | Extraction mean (ms) | Extraction p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 24 | 365 | 977,523 | 10.29 | 23.92 | 6.02 | 11.10 |
| 30 | 221 | 4,346 | 7,394,112 | 88.59 | 171.56 | 66.45 | 126.02 |
