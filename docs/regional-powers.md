# Regional Powers

Open **Government → Settlements** in a Commonwealth, select an owned non-capital town and choose **Review regional seat**. A seat needs a charter, Village rank or higher, at least 60 residents and completed shelter for everyone. Its district must belong to the same nation. Finish a local Council hall and Records Office, and assign one worker to the office.

The existing construction costs apply. The Council hall uses five logs, twelve stone blocks or the ordinary raw-stone alternative, and 40 labour-hours. The Records Office uses two logs, five stone blocks or the ordinary alternative, and 24 labour-hours. Commissioning uses those completed facilities and adds no construction cost.

The proposal names a direct supply route to or from the capital. It needs a completed delivery and enough active carriers. A paused route, blocked or recalled load, missing route or idle program controlling the route suspends the seat. Delivering another load is required after changing the route's cargo or path. If the approved route is removed, revoke and commission the seat with a different verified route.

An operational seat adds four districts. Up to three seats can be commissioned, including any that are temporarily suspended. The base administration remains 3, 7 after Town charters, and 13 after the first completed Council hall. **Territory → Frontier** shows used and available districts. If activation is lost, existing districts and ongoing work remain. New claims and player military contests requiring administration wait until there is room again. Existing frontier adjacency, surveys, capital-based supplies, claim costs and diplomatic rules still apply.

Seat eligibility and capacity resolve against the acting nation. A controlled test changes the actor and nation order to verify that each seat stays with its owner. Save format 27 preserves the approved route and seat designation. Rival autonomy, regional expedition origins, local supply accounting and mature-world timing remain follow-up work.

## Validation

The logic fixture researches the enabling studies and earns Commonwealth using ordinary commands. It builds and staffs the outpost's own institutions with delivered supplies, checks the material ledger, and reaches the old district cap through ordinary scouting and claims. It then commissions a seat and pays for the fourteenth adjacent district through the same claim command. Unstaffing, route suspension, ownership loss, foreign and stale commands, duplicate designations, and archive restore exercise the same rules.

`npm test` passed all 601 logic tests. The `regional-seats` Chromium suite imports that campaign through the static launcher. It verifies that Frontier blocks the fourteenth claim at 13 / 13, commissions the seat from Government, makes the claim at 13 / 17, and reopens the exported campaign with 14 / 17. Revocation then shows 14 / 13 and the same district remains owned.
