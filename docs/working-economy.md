# A Working Economy · 0.4.11

This update makes existing industrial capacity, local provisioning and trade useful and legible without adding goods, shortening useful lives, or adding a new daily simulation.

## Make the economy work for you

- **Economy → Production & Industry:** orders show actual status, funded output, protected inputs, and whether staffed labour is currently idle. Use Manage workforce to reassign crews between orders. Household demand shows next known cohort expiry, not a guarantee of future consumption. Stock objectives protect goods from issue; make extra for households when reserving supply.
- **National economy → Delegation:** new delegated maintain orders follow the settlement's stock objective and input reserve changes immediately. Unlink an order to retain its present fixed target and floors. Deleting the corresponding objective cancels future lots, but paid work is delivered using the ordinary batch completion path. Existing unmarked orders (including older delegated snapshots) are unchanged. Ending delegation prevents creation of new automatic orders; existing linked orders follow explicit player changes to their target unless unlinked.
- **Settlement outlook:** when supplies are failing, look for unused labour and compare a new food ground's first delivery and ration forecast with the pantry. A different accessible reserve matters, not just increasing the number of crews. The existing Provisions focus trades materials productivity for better food productivity.
- **Government → Settlements:** see the previous month's ration coverage, present shortage, and rank requirements. Town now requires at least 95% of the previous month's measured rations to have been met, a full latest meal, 21 days of reserves, housing and an eligible livelihood, across two reviews. Village still reflects physical scale. No earned town rank is revoked; legacy campaigns without a measured review use their existing evidence until the next measured monthly review.
- **Political view:** a new campaign with rivals but no contacts has a shortcut to Expeditions. The hint disappears after contact. No hidden nation identity or location is revealed.
- **World Catalogue:** goods with no current producer have descriptive status badges; detail distinguishes existing pathways that require research. A mapped deposit is not necessarily an extractable ore. Existing items can still be transported or traded when stock exists. Shared reserve explanations do not imply knowledge of who depleted a pool when the ledger cannot identify contributors.

## Measured adaptive provisioning

`node scripts/benchmark-lean-adaptive.mjs --verify` compares the two-year industry benchmark's exact lean start with a bounded strategy using ordinary player commands. At day 30, switch to Provisions and use existing resource surveys and food forecasts to choose an additional ground. Repeat if reserves remain below 45 days at a monthly decision. A maximum of eight new workers is assigned per expansion with four workers kept free. The chosen actions in this fixture were two additional blueberry grounds at days 30 and 150. No starting stock, technology, resource density or productivity changes were made to the economy; save/reload at day 360.

| Measurement, 720 days | Fixed plan | Adaptive plan |
| --- | ---: | ---: |
| Days short of meals | 394 | 0 |
| Unmet rations | 18,681.9 | 0 |
| Share of rations unmet | 21.17% | 0% |
| Final 90 days short | 66 | 0 |
| Food delivered/day, final 90 days | 87.66 | 204.98 |
| Residents | 123 | 129 |
| Food reserve days | 0 | 52.75 |
| Assigned workforce-days | 41.03% | 59.63% |
| Workshop busy days | 24 | 24 |

This proves the particular lean situation is recoverable, not that every possible geography is balanced. The workshop remains quiet once its limited household orders are satisfied, by design.

## Purposeful regional and overseas trade

`node scripts/benchmark-industry-trade.mjs` establishes a staffed woodworker on a compact synthetic map with generous starting food and raw materials. The fixture supplies raw stone to the foreign capital at initialization, but does not inject manufactured goods. The workshop makes 96 household sets and earns an observed manufacturing specialization. Found a second settlement, establish actual domestic supply routes, scout to earn contact, then improve relations and authorize a real recurring barter (four household sets for two stone every 30 days). Four deliveries complete in the next 120 days, for 16 sets and eight stone. Household issue is recorded at the home, second settlement, and foreign capital (the foreign household coverage also includes possible local manufacture). A save and restore during the agreement preserves it.

Raising the exporter's stock objective to its available 62 sets blocks the next scheduled exchange without losing stock; lowering the reserve lets the deal retry and complete. The fixture ultimately records six completed trades by day 241. This is a deliberate player-led trade test, not proof that autonomous rival markets or every geography naturally support the same activity. The passive rival benchmark's zero trade count remains an open organic-balance question; it doesn't exercise deliberate contact and agreement creation.

The focused industry regression also starts with raw bison hide, timber and known Food Preservation, builds a drying shed and woodworking shelter, tans the hide into 16 kg of leather, produces six pairs of footwear and six tunics, then verifies household issue and improved hunting/gathering productivity at day 30. The save restores exactly.
