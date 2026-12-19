# Alpha 0.3.881 — A Neighbour Worth Knowing

## Read an offer

In **Trade → Barter**, a reachable neighbour you have met can ask for food if its capital forecasts a missed meal within 14 days. The request still needs a usable land trail, a free caravan crew, and food the sending town can spare. It offers goods it has available above local reserves. An invitation describes what the neighbour needed when it sent the offer, not its entire present inventory. Letting it expire costs no standing. Completed exchanges still move physical goods and can affect relations.

Compare what each town sends and receives, the crew and travel provisions you commit, the expected duration, and the food your own town has available. The caravan can arrive after the first missed meal, so a request is not proof you can avert it. Approving an offer rechecks current stock, reserves and carrying capacity. No goods or workers move before dispatch. A cargo that cannot finish or unload follows the existing caravan rules.

## Pricing and agreements

In 0.3.88 the same pair of towns accepted 4 tools for 4 stone, then accepted those 4 stone for 5 tools in the reverse trade. Negotiated prices now use the same two-town valuation in both directions. Standing and marketplaces improve terms, but do not turn unchanged market conditions into an automatic profit from immediately reversing the same trade. Differences in local scarcity can still make an exchange worthwhile. Exact quantities and timing matter: travel rations, stock floors, perishability and crew availability all constrain real shipments.

Recurring exchanges keep the agreed quantities rather than repricing or resizing without consent. When a deal cannot run at the agreed terms, review the reason and decide whether to keep or replace it. Embargoes stop new departures without deleting cargo already on the road.

## Older campaigns and performance

Save format 20 is unchanged. Campaigns upgraded from before 0.3.88 should expect old perishable stock to begin aging when play resumes. A large pantry that stayed full in the old version can shrink sharply. Use compatible storage and check timely supply before depending on those reserves.

The rival benchmark can sample mature campaigns rather than extrapolate from the first month. For a year-one sample run `npm run benchmark:rivals -- --rivals=3,30 --warmup=360 --days=60`; for year three use `--warmup=1080`. Run these separately to avoid competing for CPU time. Compare the same seed, settings and sample windows, including slow-day tick times, active settlements and routes, and save size. A 10× clock allows 100 ms per simulation day; busy maps can miss that target even when the initial month is fast.
