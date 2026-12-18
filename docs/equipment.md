# The Age of Tools

A staffed wood gathering area produces wood and logs. A surface stone gathering area can supply raw limestone, obsidian or gypsum. Allow the crews to haul these goods home. Primitive tool sets (`tools`) are general inventory. They remain transportable and do not count toward specialized coverage.

The Toolmaker’s Workshop needs 8 kg of wood, 2 stone blocks (or 0.02 t of one compatible raw rock) and 16 worker-hours. Keep it within local storage reach. After construction, one or two workers can operate it. Select the matching recipe for your stock. One batch uses 2 kg of wood and one block or 0.001 t of the selected rock. It yields one hafted stone axe after 12 worker-hours and at least two days. Hunger can extend this time. Release staff to stop repeat production. A paid batch waits if output storage fills.

## Allocation and output

An axe is reserved in the supporting settlement’s local inventory. The quantity stays in storage and becomes unavailable for other jobs and shipments. Return releases the hold in place, even in full storage. Shrinking a crew releases excess units. Closing a site, changing supporting settlement or disconnecting its equipment supply releases the affected crew’s allocation. Use a supply route and wait for unloading to equip a crew in another town. There is no automatic refill.

Two axes for six workers raise the crew’s gathering rate by 6% (18% × 2/6). The inspector compares whole goods harvested next shift with and without equipment, starting with the same partial lots. It accounts for minimum staffing, outstanding hauling, field space, resources and haul time. It assumes this crew acts first. Other crews using the same reserves or storage can change the result. Equal estimates can mean the crew saves labour or makes partial progress without completing another lot.

## Extending the definitions

Register a counted good and storage dimensions in `src/resources`, a workshop recipe in `definitions/production.js`, and the knowledge, placement and capability grants in `definitions/technologies.js`. Register compatibility, displayed harvest good, workers per unit and rate bonus in `definitions/equipment.js`. The simulation indexes reservations by site. Restore rejects orphan, duplicate, remote and excess holds.

Run `npm test` for the two fresh campaign sizes and shipment checks. With the server running and Playwright installed, set `WORLD_SIM_TOOLS=/tmp/equipped.png` when running `npm run test:browser -- production` to play the equipment walkthrough and capture the inspector. See [testing](testing.md).

![Wood gathering inspector showing two equipped workers in a crew of six](equipped-worksite.png)
