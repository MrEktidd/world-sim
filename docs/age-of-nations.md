# Alpha 0.3.9 — The Age of Nations

## Development plan and scope

The preceding release on main is 0.3.881. The proposed 0.3.89 optimization and general diplomacy refactor has not landed, so this update adds an independent, sparse bilateral conflict model rather than replacing the entire Council. It uses the existing economic commands, population, land trails, contacts, technology, and archive infrastructure.

1. **Mobilization:** define formation sizes, research and costs in a shared registry. Commit soldiers to their owning settlement's workforce and release or reduce them when the workforce or military-age population contracts.
2. **Operations:** validate a reachable land trail and reserve local food before dispatch. Save the route and committed arrival date; project one marker from actual elapsed simulation days.
3. **Conflict:** declare bilateral war against discovered nations, contest empty bordering districts, raid occupied enemy settlements, defend with real recruited soldiers, and establish an armistice and truce.
4. **Autonomy:** stagger decisions for warring rivals. After year one, a bounded review lets a sufficiently supplied Pioneer rival consider adjacent foreign land.
5. **Migration:** extend the existing immigration policy with a separate opt-in for nearby foreigners. Existing residents move between towns and share the regional admission ceiling.
6. **Validation:** preserve older saves, check physical stock and workforce accounting, test in-flight restart and deterministic outcomes, and measure performance against the prior release.

## Player guide

Open **Military → Military forces**. Choose an owned settlement and raise a Warband (4 members, 2 tools) or study Arms making to recruit Spearmen (8 members, 2 spear kits). Both cost three rations per member to raise, and recruitment protects three days of local food. Issued equipment is consumed, as in the old militia command; standing down does not refund it. You can have up to six formations per town. Former capital militia controls remain available; both systems use the same labour pool and military-age eligibility.

At home, select a district and inspect the march, provisions and blockers. Garrisons operate in owned land. Contesting a district requires a bordering, unoccupied enemy cell, valid supply reach and available administrative capacity. Raids target adjacent enemy settlements and destroy up to twice the attacking membership in unreserved tools and stone. They cannot capture a settlement or create loot. Defenders include stationed troops; home formations, capital militia and a local completed palisade protect a settlement from raids. Ties favor the defender; a repulsed formation loses one serving adult from its home cohort.

A deployment prepays field provisions, including travel both ways and time on station, beyond the ordinary settlement meals already counted for the recruits. A three-day local pantry floor is protected. Garrisons and successful contests stay for up to fifteen days and then return. Raids return immediately. You can recall a stationed formation earlier, or stand down a returned formation. Outbound formations complete their march before returning. The globe marker estimates progress along the saved land trail, not individual paths or a separate animation clock.

Discover a civilization before declaring war. Existing non-aggression pacts block war; foreign worksites under passage must be withdrawn. Declaring war suspends new agreements and trade (already dispatched cargo follows existing caravan rules). The legacy militia cannot bypass the explicit war/truce system. After fifteen days, peace is available and imposes a ninety-day truce. Trade embargoes remain until explicitly lifted.

Foreign conflicts between two discovered nations appear in Military. Rival leaders use the same formation commands and available food, equipment and workers. Each war persists its own alternating decision counter; capable rivals can replenish or raise up to three formations while reserving civilian labour and limiting recruitment to a quarter of eligible adults. Pioneer rivals may initiate war against the player after year one only when serious known grievances, hostile standing, an unprotected border and a feasible march exist. Legacy border disputes count stationed formations, and displaced garrisons retreat. Changed targets or peace cancel paid marches explicitly. Their decisions are intentionally bounded; full tactical combat, siege/settlement capture, negotiated war reparations, continuous resupply, detailed faction diplomacy, and rival-to-rival trade are future work.

## International migration

Research Welcoming Customs, choose a receiving town and an annual intake ceiling under Government → Policies, and enable the foreign migrant checkbox. Foreign applicants can reach any owned settlement connected to their actual source, independently of the original domestic applicant region. A known peaceful partner must grant passage; a nearby source town must be food-stressed or overcrowded, its residents must be able to leave without stripping current assignments, and a verified land trail must exist. Up to one two-person cohort group can move per month. At least one adult must meet the lead-age policy. Destination shelter and 21 days of full food per resident are required, and every arrival counts against the same annual capacity as regional households. This is an abstract monthly cohort transfer, not a persistent travel mission or a separate household census.

## Save and validation

Simulation format 21 reads format 20 and older supported saves without fabricating formations or conflicts. The optional military data contains bounded formation rows, bilateral conflicts and saved routes. Restore rejects invalid owner, size, workforce, route and war state. The offline shell includes all new modules.

Matched short benchmark windows (days 31–60, no active wars, 3 and 30 rivals) retained identical town, worksite, and save counts to 0.3.881. Mean/p95 milliseconds per day: 3 rivals 55.26/214.35 → 30.21/120.43; 30 rivals 196.60/298.58 → 148.02/204.42. Shared-machine timings are noisy and these are not mature or wartime profiles; **this is not evidence of a scalability improvement**. The 30-rival result still exceeds the 100 ms p95 target. The corrective profiling pass isolated extraction as the dominant cost; new maps use 250 m spatial stock cohorts and existing saved stock keys remain unchanged. See [mature-case profiles and reproducibility](simulation-profile-039.md).

Logic tests include physical recruitment, deployment/reload, raiding, defence casualties, territorial transfer, bilateral foreign war, truces, age-based workforce reconciliation, international migration, and save upgrade. Additional regressions cover simultaneous rival wars across reload, legacy dispute garrisons, migration independent of the original region and explicit canceled marches. The Council browser smoke fixture now covers recruitment, garrison, reload and return; local Chromium could not launch because its runtime executable is absent. Review the browser CI before merging.
