# First-year playtest

Run from the project checkout:

```sh
node scripts/playtest-first-year.mjs --verify
node scripts/playtest-first-year.mjs --json
node scripts/playtest-first-year.mjs --case lean --json
```

All three starts begin with 120 residents, 74 eligible workers, 30 days of starter provisions, and neither Fishing Methods nor Cultivation. They run the live simulation for one 360-day game year on three chosen inland cells of the food benchmark's deterministic procedural world. This is a small repeatable playtest of these portfolios, not an independent sample of maps or an estimate of the share of viable founding locations.

The script opens a nearby gathering ground first, then places the other sites over the next six days. It assigns four settlement workers to Fishing Methods on day 7. They are unavailable for other jobs until the project completes (around day 82 at full productivity). No fishing or farming site supplies the town, even after Fishing Methods completes. Workforce in the table is measured before assigning researchers. Crews harvest and haul actual goods. The test keeps advancing after warnings without adding rescue supplies, moving any sites, or touching the initial assignments.

| Start | Food sites / workers | Free when research starts | First food | First warning / missed meal | Year-end pantry | Last 90 days: food delivered / demand per day |
|---|---:|---:|---:|---|---:|---:|
| Generous | 3 / 24 | 50 | Day 1 | None / none | 233.1 days | 195.9 / 122.7 |
| Ordinary | 4 / 30 | 44 | Day 1 | None / none | 112.5 days | 125.7 / 122.7 |
| Lean | 4 / 30 | 44 | Day 1 | Day 108 / 119 | 0 days | 56.2 / 93.7 |

The lean town ends the year with 91 people. The other two finish with 122. Fishing Methods finishes on day 82 in all three runs.

## What this teaches

- **Get fast food moving first.** In the generous start, the first apple delivery arrives on day 1, but the bison ground opened on day 2 does not deliver until day 41. A high-yield source need not be an early source.
- **Watch which way the pantry is moving.** The ordinary town builds a buffer early, then roughly holds it once crews settle. The lean town has more pantry days at day 30 (34.3) than at founding (30), even though the selected grounds together project only about 56 of the initial 120 rations/day after regrowth and haul time are factored in. It needs a different food plan, not simply another copy of the same weak ground.
- **Use coverage, not a quota.** A strong three-site portfolio and an ordinary four-site portfolio can both get through the year and leave labour for other jobs. Four producing sites and the same 30 workers do not guarantee survival at the lean location. Keep 24–30 workers as a starting target, not a rule.
- **Don't use reserve percentage alone to declare failure.** In the ordinary run, individual grounds end at about 19–31% of their initial accessible reserves while the portfolio's last-quarter delivery rate is near what the town eats. Long-run output relative to demand is more useful than a universal target for stock remaining.

`--verify` checks that all three starts have the intended early technology gates, can complete research with some workforce free, and get at least one physical delivery from each planned site. It also checks that the generous and ordinary fixtures avoid hunger, and that the lean fixture's existing food warning precedes its first missed meal. JSON includes per-site forecasts, actual first deliveries, and workforce and pantry checkpoints for reproducing the findings.

## Reading the new Food Plan

Settlement Outlook separates pantry stock from confirmed cargo, estimated arrivals, and regrowth-adjusted coverage. The total describes staffed wild-food grounds, not cooking, crop harvests, or imports. Grounds sharing stock can overstate the combined projection. Outlook collects exact site projections for early portfolios of up to eight staffed grounds; larger settlements can still see actual deliveries and inspect projections individually. Fishing placement now requires Fishing Methods; previously built fishing grounds are unaffected.
