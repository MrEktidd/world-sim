# The Age of Tools

A staffed wood gathering area produces whole logs of the targeted species. A surface stone gathering area can supply raw limestone, obsidian or gypsum. Allow the crews to haul these goods home. Primitive tool sets (`tools`) are general inventory. They remain transportable and do not count toward specialized coverage.

The Toolmaker’s Workshop needs 2 logs of any species, 2 stone blocks (or 0.02 t of one compatible raw rock) and 16 worker-hours. Keep it within local storage reach. After construction, one or two workers can operate it. Select the matching recipe for your stock. Split a log at a Woodworking Shelter to make more billets. One batch uses 2 kg of billets from any species and one block or 0.001 t of the selected rock. It yields one hafted stone axe after 12 worker-hours and at least two days. Hunger can extend this time. Release staff to stop repeat production. A paid batch waits if output storage fills.

## Allocation and output

An axe is reserved in the supporting settlement’s local inventory. The quantity stays in storage and becomes unavailable for other jobs and shipments. Return releases the hold in place, even in full storage. Shrinking a crew releases excess units. Closing a site, changing supporting settlement or disconnecting its equipment supply releases the affected crew’s allocation. Use a supply route and wait for unloading to equip a crew in another town. Enable **Keep this crew equipped** to set a tool count. The worksite takes only available, unreserved tools from its local storage network. It can fill when supplies unload or tools finish manufacturing; neither remote stock nor cargo still in transit counts. An enabled crew will reserve needed local spares before exports depart. The goal is capped by actual crew size, and lowering it returns excess. Turning it off retains current equipment. Changing supporting towns clears the goal. If an axe breaks, an enabled target replaces it only from unreserved local stock.

Two axes for six workers raise the crew’s gathering rate by 6% (18% × 2/6). The inspector compares whole goods harvested next shift with and without equipment, starting with the same partial lots. It accounts for minimum staffing, outstanding hauling, field space, resources and haul time. It assumes this crew acts first. Other crews using the same reserves or storage can change the result. Equal estimates can mean the crew saves labour or makes partial progress without completing another lot.

### Reading actual results

The worksite shows the date, destination, and goods from its most recent day of successful deliveries. This is not a forecast and may include more than one unloaded load. Older saves start recording it with the next real delivery. The next-harvest estimate measures production at the site, not goods received at the town.

When the two harvest estimates tie, check the bottleneck before making more axes. Field storage may not fit another lot (including logs), the town may not have compatible space for what is ready to move, or available hauling time may limit extraction. Where the two forecasts leave different partial progress, the readout can show how far each would get toward the next lot.

Before 0.3.833 changed timber materials, an equal-labour inland comparison found that six axes first overtook direct gathering after 61 days at a compact site 250 m from town with enough stockpile space. At day 90 they delivered 34 kg more net wood and 27 more spruce logs. Default storage erased the advantage; at 10 km direct labour delivered 206 vs. 160 kg net. These are scenario results, not a fixed payoff promise.

### Timber-era payoff check

Replayed the ordinary generated inland start (seed 6, cell 130; `plans[1]` in `scripts/playtest-first-year.mjs`) with its original four food sites. Started wedges then axes with eight researchers and branched at the unlock on day 121. Both branches had eight standard stockpiles and six permanent spruce cutters. The tool branch built and staffed a Woodworking Shelter and Toolmaker with two workers each when needed, split one actual spruce log, and equipped each axe as it finished. The comparison assigned the same number of worker-days to the wood crew and skipped the buildings. Costs deduct four actual construction logs and one split log; unused billets are not credited, and stone is tracked separately.

| Ground | Six axes, net delivered logs (30 / 90 days) | Direct labour (30 / 90 days) |
|---|---:|---:|
| Compact nearby, 250 m away, 180 m radius | 147 / 467 | 164 / 442 |
| Wide nearby, 250 m away, 800 m radius | 265 / 805 | 270 / 810 |
| Long haul, 10 km away, 800 m radius | 25 / 85 | 46 / 106 |

The compact branch spent 12 stone blocks on the two buildings and six axes. Food outcomes were unchanged in this run; the pantry had roughly 107 days left at the 90-day checkpoint. On the wide nearby ground, both branches grossed 810 logs despite the axe branch spending 292 fewer cutting worker-hours. Cutting faster isn't useful if storage or delivery is the real limit.

## Condition and replacements

Axes have 700 productive hours at full condition. A shift charges the actual cutting worker-hours divided across its assigned crew; it does not charge idle time or hauling. Fractional work toward a harvest lot counts. Breakage is posted as a physical loss after the shift. A crew without enough spares keeps gathering without the bonus on its unequipped workers. At the current balance, gear works at full efficacy until it breaks.

The green fill on an equipped icon drops in ten-percentage-point steps. Hover or focus the strip for the current percentages. The replacement readout compares tools at 20% or less with the free local pool. One spare does not cover several worn tools. Closely supported sites may claim from that same pool, so the count is a snapshot, not a promise. Loaded inbound tools are shown separately; they only count as local stock after unloading. Wear uses sparse groups of equally worn axes, not an object per axe; tools that have never worn are represented by the plain inventory count. The oldest free condition is allocated or dispatched first within a stock record. Condition follows reservations, unreserved stock, outbound and recalled cargo, and split unloading. There is no repair yet.

700 hours is a starting balance, not a claim that tools pay for themselves everywhere. In the compact 90-day test above, even the earliest axe could not have seen more than about 585 cutting hours at that site. In a controlled oak-ground run with six workers, full coverage, ample pantry and storage, fresh axes broke at the end of day 106 at 250 m from town and day 197 at 10 km. These are in-game days under those conditions, not a calendar lifespan.

The [two-year equipment comparison](equipment-benchmark.md) includes actual wear and replacement costs. A separate two-town test follows manufactured axes through a paused delivery, reload in transit, and two replacements.

## Extending the definitions

Register a counted good and storage dimensions in `src/resources`, a workshop recipe in `definitions/production.js`, and the knowledge, placement and capability grants in `definitions/technologies.js`. Register compatibility, displayed compatible harvest goods and label, workers per unit and rate bonus in `definitions/equipment.js`. The simulation indexes reservations by site. Restore rejects orphan, duplicate, remote and excess holds.

Run `npm test` for the two fresh campaign sizes and shipment checks. With the server running and Playwright installed, set `WORLD_SIM_TOOLS=/tmp/equipped.png` when running `npm run test:browser -- production` to play the equipment walkthrough and capture the inspector. See [testing](testing.md).

![Wood gathering inspector showing two equipped workers in a crew of six](equipped-worksite.png)
