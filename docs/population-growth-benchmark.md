# Population growth, 0.3.841

Run `node scripts/benchmark-population-growth.mjs` from the repository
root. Add `--json` for the individual paired outcomes. To reproduce
the 0.3.84 baseline, copy the benchmark script into a checkout of that
version and run it there.

This isolates shelter and demographics, not self-sufficiency. Each
of 24 seeds starts the usual 120 residents on the same small fixed map
with the same ages, birthday offsets, floors and rates within a paired
trial. Only starting shelter differs: 240 places (housed), 90 places
(moderate crowding), or 30 places (severe crowding). Model cohorts
age normally for 1,440 in-game days. Real pantry goods are replenished
without labour so there is no hunger pressure in any arm. Expected
births are reconstructed from the actual surviving monthly age
buckets and the live model's crowding factor, before seed-based
rounding. No work, shelter construction, or migration is simulated in
this controlled comparison.

| Starting shelter | Median net growth/year, 0.3.84 → 0.3.841 | Mean residents at year 4 | Mean actual births | Mean expected births |
| --- | ---: | ---: | ---: | ---: |
| Housed | 1.43% → 2.31% | 127.17 → 131.67 | 19.79 → 24.79 | 19.24 → 24.33 |
| Moderate crowding | 1.13% → 2.22% | 126.25 → 130.46 | 18.79 → 23.50 | 18.21 → 22.85 |
| Severe crowding | 0.52% → 1.33% | 124.29 → 126.54 | 16.46 → 19.13 | 16.34 → 18.45 |

The housed range from the 10th to 90th percentile was **0.62–2.49%**
before and **1.23–3.44%** after. These are outcomes from fixed starts,
not a target the simulation forces on every town. Year-four eligible
workforce mean was 74 in all arms. Earlier births do not provide
earlier working-age eligibility.

## Balance choice

A trial changing only the 20–34 and 35–39 fertility rates from
.112/.077 to .134/.092 (about +20%) put the housed median at **2.02%**.
The chosen rates, **.148/.100**, reach **2.31%** without changing any
other age band, natural mortality, food rules, or working ages. The
result is intentionally not tuned harder to hit a round number.

The first quarter of uncovered residents still contributes the same
linear penalty, up to 5% of expected births. After 30 continuous days
crowded towns interpolate between the definition's loss points: 5%
at 25% unhoused, 14% at 50%, 24% at 75%, and at most 30%. During
the trial, mean expected birth reduction in the severe arm increased
from **15.07% to 24.14%**; the mean paired population gap between
housed and severe rose from **2.88 to 5.13 residents**. Moderate
crowding only averaged **5.34% to 6.05%** as growth sometimes pushed
it past one quarter unhoused. Fully covering shelter removes the
effect; there are no additional death, work, or eviction rules.

## Food cross-check

`node scripts/playtest-first-year.mjs --verify` still passes. The
ordinary and generous planned starts remain fully fed and reach 123
instead of 122 people. The lean plan misses its first meal on day 118
instead of 119, still with 11 days of warning, and ends at 91 either
way.

`node scripts/benchmark-food-labour.mjs --years 4 --cases 'mixed inland,mixed orchard stretch,coastal marine' --crews 24,30`
checks what happens if the player never changes the initial wild-food
portfolio. Both coastal runs remain fully fed and finish with 136
rather than 131 residents. The already-marginal inland cases first
miss meals 11–32 days sooner, still after their warnings. Warning lead
is 4–11 days versus 5–11 before. More mouths make fixed food plans
tighter; neither output rates nor warning rules were changed here.
