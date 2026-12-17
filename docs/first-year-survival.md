# First-Year Survival (0.3.71)

## How it works

- A browser-only monitor observes completed simulation days. A fast clock batch stops on the first warning day, before running additional days. Player settlements are checked; alerts never change simulation outcomes or eat/distribute goods themselves.
- The signal uses the pantry trend when reserves are falling and current demand when daily history is still too short. Material inbound loads can avert a projected warning only if due before the reserve runs out. Severe or sustained actual shortfalls are a separate fallback, even if boats or crews are on the way.
- The session suppresses another warning for the same settlement until at least seven consecutive fully fed days and a seven-day pantry buffer. Reopening the campaign starts a fresh warning session. Settings → Gameplay can turn off automatic pauses.
- Arrival estimates only consider a specific food cargo already moving (including a worksite hauling trip with a known load); the estimate assumes current crew and unloading conditions. Farm maturation and remote stocks are not arrivals.
- A seven-day sample log records physical deliveries and rations actually fed, averaged separately from the end-of-day stock trend. Local workshops are not deliveries. Old stock-only samples still contribute to the pantry trend, but not to the delivery or eating averages until replaced by new measured days.
- A worksite can show scarce reserves without doing a second map survey: extraction already samples each target's accessible stock, which is compared with the area's original accessible stock. The indicator is qualitative, not a countdown; different yields, harvesting lots, hauling schedules and recovery preclude a precise depletion date.

## Balance and performance

Scripted trials used two generated 576-cell maps, with actual resource generation and a 120-person start. Three hunters on representative deer grounds first missed meals on day 60 or 68. Combining the same deer site with local gathering kept one start fed all year, but only postponed shortages on the other. Changing sources and assigning more gathering crews at day 52 rescued or largely stabilized both starts. Bison yielded a much larger buffer on these seeds. These are playtest cases, not global balance targets; no harvest yields changed in this release.

A separate autosave copy benchmark on 0.3.7 reached approximately 1 ms at three settlements and 33 ms at the 95th percentile at 250 settlements with 2,500 facilities and 1,000 routes. It measured structured cloning only, not IndexedDB or player-machine frame times. Save cadence, animal balance, spoilage and housing are unchanged.
