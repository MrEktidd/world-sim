# Food labour balance and forecasts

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

## 0.3.72 first-year rules

- Game catches scale by mass. Size still affects the weight and timing of a kill, but the largest species do not also get the same number of kills per worker as the smallest. Wildlife recovery scales by size with faster return for commonly hunted medium game. Gathering rates account for edible yield, and fishing accounts for workable water within the footprint; freshwater renewal differs from ocean renewal.
- An early warning needs a materially weakened source, falling pantry stock, and an imminent projected shortage that a known delivery cannot cover. A high-quality nearby source can compensate. Ordinary shortfalls and the standard four-day warning still work.
- Version 14 saves retain physical stocks. Before new recovery rates apply, older saves settle regeneration owed under their old rate up to the current date.

The fish-based scenarios begin with Fishing Methods already known, so they measure extraction and delivery rather than research timing. For a fresh tribe without Fishing Methods or Cultivation, see the [first-year playtest](first-year-playtest.md).

## 0.3.721 two-year forecast checks

```sh
npm run benchmark:food -- --years 2 --crews 12 --spread --verify
```

The benchmark compares the forecast shown on day zero with Year 2 deliveries from the game (days 361–720). The accuracy check uses the same seven fixed single-source sites, each staffed by 12 workers, plus the same crews split across two grounds when `--spread` is enabled. It targets roughly 20% error on average deliveries and a first-delivery error of no more than two days or 20% of the observed elapsed time, whichever is greater. A site that loses staff or runs out of delivery storage cannot pass as a fully staffed, unblocked fixture. These are representative cases, not a guarantee on an arbitrary map. Add `--json` for per-ground forecasts, first delivery dates, yearly staff and storage data, and signed percentage errors. Positive error means the forecast was too high.

| Source, 12 workers | Long-run estimate (rations/day) | Actual Year 2 | Forecast first delivery | Actual first delivery |
|---|---:|---:|---:|---:|
| Rabbit | 36.7 | 36.7 | 1 day | Day 1 |
| Deer | 27.9 | 27.9 | 4 days | Day 4 |
| Bison | 72.0 | 72.0 | 26 days | Day 26 |
| Apples | 40.2 | 40.2 | 1 day | Day 1 |
| Blueberries | 24.0 | 24.0 | 1 day | Day 1 |
| Trout | 40.1 | 40.1 | 1 day | Day 1 |
| Cod | 92.1 | 92.1 | 1 day | Day 1 |

The broader two-year grid (3, 6, 9, 12, 18, 24, 30 and 36 workers, including mixed and split crews) completed 130 scenarios. At the reported precision, all 271 grounds that had a positive Year 2 delivery rate, kept their planned staff and never hit a storage block matched their starting forecast. Across the full grid, all 292 predicted first deliveries arrived on the predicted day. The other 14 grounds split three total workers over two sites, leaving both below minimum staffing; those sites neither forecast nor made a delivery.

Long-run output models a full stock/regrowth cycle using the existing extraction and hauling rules. It assumes the chosen crew stays on the job, no other worksites extract from the same reserve, and the town has room for shipments. The first delivery estimate uses the current state of the ground, work already completed and cargo in transit. It estimates that site's next delivery, not every source of food the town might receive.

The extra `--spread` scenarios use the same total crew but place one more disjoint ground. Crews split as evenly as possible, with any extra workers assigned to earlier sites. The alternatives use viable nearby sites rather than identical cloned terrain. A more distant or weaker second ground can make a split worse: nine coast fishers averaged 77.4 rations/day in Year 2 on one site and 75.4 on two. Splitting can also postpone the first delivery even when it helps in the long run: 12 bison hunters went from 72 to 108 rations/day in Year 2 when spread over two grounds, but the two grounds first delivered on days 47 and 52 instead of day 26.
