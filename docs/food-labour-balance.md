# Food labour balance (0.3.72)

A new town of 120 people eats 120 rations per day. A typical viable start should commit roughly 20–30 of its 74 eligible workers to sourcing **and hauling** food. That is a starting benchmark for a portfolio of sites, not a guarantee that every species or every map can feed a town on its own.

Run `npm run benchmark:food -- --crews 3,6,9,12,18,24,30,36` to replay the controlled first-year scenarios. Add `--json` for each ground's separate harvest and hauling hours, daily delivery averages, forecast samples and warning history. The benchmark builds 576 cells in Azgaar format, then uses the real ecology and campaign simulation. It places non-overlapping grounds, assigns staff once, and runs 360 days without intervention. It does not refill the pantry or assume shipments arrived. “Ground left” is mean accessible stock relative to starting accessible stock at the end of the year; it includes depletion and regeneration.

| First-year source | Workers tested¹ | First warning | First missed meal | Ground left |
|---|---:|---:|---:|---:|
| Rabbit grounds | 36 | None | None | 21% |
| Deer grounds | 36 | None | None | 20% |
| Bison grounds | 18 | Day 26² | None | 35% |
| Apple gathering | 30 | None | None | 25% |
| Blueberry gathering | 36 | Day 194 | Day 203 | 10% |
| Coastal cod | 18 | None | None | 53% |
| Narrow-river trout | 36 | None | None | 20% |
| Apples, deer, and blueberries | 30 | None | None | 21% |
| Apples, deer, and trout | 30 | None | None | 24% |
| Two apple grounds and a deer ground | 24 | None | None | 29% |

¹ Smallest tested crew that made it a year; for blueberries, the largest tested crew. Not an optimizer for intervening crew sizes. With 30 workers, rabbits, deer and trout alone first missed meals on days 312, 324 and 255 respectively. With 24 workers, the two tighter mixed plans warned on days 326 and 340, ten days before their first missed meal. Keeping a town fed for a year can draw down its starter pantry; it does not prove an indefinitely self-sufficient plan.

² Precautionary warning while waiting for a large, irregular delivery. No missed meal materialized. In the report, all 44 trials that did miss a meal warned beforehand, with at least two days’ lead.

## Rules and forecasts

- Game catches scale by mass. Size still affects the weight and timing of a kill, but the largest species do not also get the same number of kills per worker as the smallest. Wildlife recovery scales by size with faster return for commonly hunted medium game. Gathering rates account for edible yield, and fishing accounts for workable water within the footprint; freshwater renewal differs from ocean renewal.
- Forecasts use current stock, aimed harvests, available crew, productive terrain and the actual delivery route including carrying limits and byproducts. They estimate throughput, not the next discrete kill or permanent supply. They assume space to unload. Actual worksite deliveries are sampled separately over a bounded window, including working days that deliver nothing.
- An early warning needs a materially weakened source, falling pantry stock, and an imminent projected shortage that a known delivery cannot cover. A high-quality nearby source can compensate. Ordinary shortfalls and the standard four-day warning still work.
- Version 14 saves retain physical stocks. Before new recovery rates apply, older saves settle regeneration owed under their old rate up to the current date.
