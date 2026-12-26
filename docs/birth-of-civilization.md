# Civilization campaigns

## A first year

Found near edible plants and game. Compare projected deliveries with demand in Capital outlook. Leave two people free for scouts or four for an expedition. Open **Territory → Frontier** and locate a candidate on the globe. Choose a direction with a short land trail. A survey reveals the current owner when it returns.

Three openings work independently.

- **Trade**. Survey widely. A gift of two tool sets yields ten standing after delivery. At five standing, passage opens foreign gathering grounds and triples caravan range. Trade shows a preferred barter based on the partner’s stock and needs. Research Pack trains to halve journey time.
- **Settlement**. Study Pathfinding, then Colonization. Reserve stone for claims and a week of provisions for twelve settlers. Open an outpost’s supply panel and arrange deliveries before moving more people. A new camp shelters eight. Build housing and develop local worksites.
- **Defence**. Keep tools for the militia or study Arms making. Build a spear workshop and assign workers to the spear recipe. Drill doubles militia strength. A patrol costs more food but improves the odds on a disputed border. Envoys and ten standing offer a peaceful alternative.

The Council’s milestones are optional. A large workforce with no storage can still starve. Gathering crews retain a useful amount of incidental goods and leave excess behind. Existing stock is not automatically erased on upgrade. If an older campaign has a full store, make room for food or use Protect reserves for its optional capital cleanup.

## Rules and limits

- Choose a total or a density per million or ten million km² of dry land. The displayed founding count is a ceiling of up to 200. Dry land, suitability, distance and a bounded sample limit viable starts. Rival capitals inherit the campaign’s starting scenario. The original player remains first in the campaign. Previous solo saves stay solo.
- Each rival receives a planning turn every 12 days. It uses live resource surveys and the same placement, staffing, hauling, research and housing commands. Pioneers attempt expansion every 90 days. Guardians and merchants do so every 180. In 0.3.87, rivals can found a second settlement on a reachable owned district after learning Colonization. They transfer existing cohorts and carry real food from the capital. See [The Connected Nation](connected-nation.md).
- Land supply range starts at 85 km of trail effort. Pathfinding and Frontier mandate each double it. Travel uses the supply route pace and terrain penalties. Scouts cover one cell. Expeditions also report on adjacent cells. You can scout beyond a surveyed district if it is unclaimed or you have passage. Each traveller needs one ration per day. A district costs one stone per started 1,000 km², three free workers and six rations per outbound day. The initial limit is three additional districts. Town charters add four and a finished council hall adds six.
- Only a surveyed adjacent district can be contested. Occupied settlements are protected. Passage allows temporary work in a host’s territory. Withdraw foreign worksites before breaking passage. A non-aggression pact prevents attacks. A successful attack requires strictly higher strength. The losing side can lose an adult. Attacking costs 30 standing. Patrol adds two on attack and three on defence. A completed palisade adds four on defence. Public works bonuses apply nationally once.
- A militia draws four eligible workers or eight under Levy. Recruit with one spear kit or two tool sets and three rations per recruit. Monthly upkeep costs three rations each, doubled on patrol. Insufficient provisions disband the force. Standing down releases workers. Equipment is expended on issue.
- Caravans use two workers and capital inventories. Both lots leave available stock at departure and remain in transit until both can be deposited. Full storage defers settlement until space opens. A blocked exchange can be recalled. Both loads stay with the same crew until their original stores have room, with no completed trade or standing gain. Free cargo quantities exclude reservations. The ledger records distribution on arrival, and edible deliveries appear in the Food Outlook. No currency is created.
- **Internal resettlement** moves two existing residents per month when wellbeing differs by at least ten points, the destination has space and seven days of food, a trail exists and the origin can maintain its jobs. It does not grow the nation.
- **Immigration** is separate. Welcoming Customs unlocks an optional receiving settlement, annual intake of up to 25% of the year’s opening population, and optional minimum and maximum ages for the lead applicant. Whole households stay together. Monthly reviews use actual space in finished shelter and keep at least 21 days of local food after arrivals. A receiving settlement needs a reachable land trail. No fallback settlement receives people without your choice. A finite founding-region pool works in solo campaigns; it is not migration from rival nations.
- Town promotion is earned through residents, completed shelter, local food and a functioning livelihood, checked across consecutive monthly reviews, including at least 95% of the previous month’s actual ration demand met (0.4.11). Village is still a physical scale classification, not a measure of food security. Government → Settlements shows the current requirements. A Town keeps its rank once earned; immigration is not required.
- Guild labour increases wood and stone productivity by 30% and reduces plant gathering by 20%. Measured rations feed at 80% of full demand below ten days of food, rounded up. Stock forecasts use full rations. Protect reserves retains ten units of exports and checks the capital monthly for blocked food deliveries. Only if food still cannot fit, the Council clears surplus non-edible hides and seeds up to the space needed for one blocked delivery. Stock targets, reservations, sowing, construction claims, route floors and all selected or queued recipe ingredients are protected. Losses appear in the ledger and a Council event identifies the blocked food. Wild crews also collect incidental goods up to higher settlement stock targets and production reserves. Frontier mandate costs three standing with every contact on each claim.

- Each town can choose a priority independently. Provisions increases wild food productivity by 15% at a cost of 20% wood and stone productivity. Materials increases wood and stone by 20% at a cost of 15% wild food. Balanced applies neither modifier.

## Reproduction

Use Node 22 or newer. Run `npm test`, `npm run playtest:town-building`, `npm run playtest:civilization` and `npm run benchmark:rivals` from the repository root. Town building compares ten passive years without policies and four years with intake off, open or age-filtered on the same ordinary start. It expands and rotates surveyed wild grounds but does not cultivate, trade or import food. The comparison measures earlier promotion and exposes longer-term food pressure; it is not a sustainable four-year build order. The playtest runs fixed generous and lean portfolios with one and four rivals for 3,600 days each and restores serialized checkpoints at years one and ten. The benchmark measures the first 30 days at three rival counts. The world and logistics benchmarks exercise different workloads, so compare each fixture only with its own baseline.


## Campaign observations

Both campaigns began with 120 residents and used the same seed on different parts of the benchmark world. Each capital staffed local worksites, studied Pathfinding, adopted Frontier mandate and Protect reserves, sent an expedition and raised a militia. After contact each sent a gift, completed a physical trade and gained access. The lean settlement prioritized provisions. The script checks that each rival staffed worksites and advanced its research, that everyone remained inhabited and that both checkpoints survived reload.

| Opening | Rivals | Residents at year 1 | Residents at year 10 | Full-ration days at year 10 | Rival populations at year 10 |
| --- | ---: | ---: | ---: | ---: | --- |
| Generous | 1 | 123 | 143 | 427 | 132 |
| Lean | 4 | 93 | 77 | 1 | 132–149 |

These fixed portfolios demonstrate a balance risk. A lean start can lose a third of its population even after prioritizing food. The script holds worksite choices fixed for ten years. A player can survey more productive sites, move crews and use incoming food offers.

## Save and performance notes

Simulation format 19 preserves the nations in older campaigns and accepts format 18 campaigns without creating rivals. Archive export includes active missions, cargo, claims, treaties and council policies alongside normal settlements and inventories. The dedicated browser suite is available with `npm run test:browser -- council`.

Rivals share the ordinary extraction and transport simulation. Their planning step samples the proposed marker and four offsets for a shortlist, then runs standard placement checks. Production uses the actual operating region. Research stages effort and all completions in one daily pass. Route estimates are cached per world with a 512-entry bound. Frontier lists page ten districts at a time.
