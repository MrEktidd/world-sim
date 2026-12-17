# Dawn of Civilization · simulation version 9

## Campaign and geography

World creation configures planet scale, geology, ecology, and the founding scenario. The early tribe starts with 120 people by default. Its scenario definition supplies group weights, configurable age bias within each group, food days, raw goods, shelter, and inherited knowledge IDs. Founding validates its geographic site and instantiates the scenario once. Settlement IDs link the simulation, the geographic index, and the interface.

Source maps, imported goods, and generated natural resource stocks have their own geographic data. Campaign supplies use the existing goods registry and live in physical inventories. A regional resource survey describes availability in the environment.

## Population and work

Each settlement owns sparse year-of-age population counts and an abstract housing capacity. National reports sum settlement counts. Age policies determine civilian eligibility. Minimum and maximum military recruitment ages are stored for future policy work. Separate assignment records identify the workplace, supporting settlement, and number of workers. Removing a workplace releases its assignment. Reduced eligibility trims assignments by stable workplace ID. Explicitly changing a workplace’s supporting settlement releases its old assignment.

Age is the first demographic axis. Additional characteristics can use separate distributions or selected cohort subdivisions when needed. Housing and cohort counts can change independently. Settlement and national reports identify residents without shelter.

## Physical goods and storage

An inventory ID identifies its holder and owner. The holder supplies the physical location. Sparse goods and reservation maps store quantities in registry units. Operations convert decimal quantities to checked integer ticks at the arithmetic boundary. The registry merges unit defaults with explicit resource measurements. Volumes estimate packed or loose bulk, and livestock volume estimates standing space. The inventory display scales units such as kilograms to tonnes as needed.

A storage profile defines capacity and permitted tags. Settlement storage, open stockpiles, and primitive food storage can participate in a local network. The campaign policy sets the local handling distance to 1 km by default. Ordinary transfers require both holders to use the same network and be within that distance. Local deposits fill compatible inventories atomically. Capacity reductions retain goods and block further deposits while over capacity.

Field goods can be delivered only to an established worksite’s supporting settlement and its compatible local inventories. The default delivery range is 24 km. A town’s position correction stays within its original anchor limit. Its current position may disconnect storage. Network reach must also pass the original anchor distance, so correction cannot extend local transfer or delivery reach. Stocked buildings and worksites cannot change position or supporting settlement until their goods and reservations are cleared. Loss of network access leaves goods at their physical holder.

A reservation records the inventory, resource, amount, purpose, and requesting entity or project. Consumption and release act on the specified hold and requester. Available quantities exclude all outstanding holds.

## Extraction and delivery

Early harvest profiles define the input stock, required inherited knowledge, base rate in natural resource units per eight-hour worker-day, and inventory output per lot. For example, logging consumes 0.12 m³ of standing timber for a log and 2 kg of fuel wood, 50 bee-equivalents of yield produce 25 g of honey and 4 g of wax, and 0.001 t of accessible stone produces 0.001 t of raw stone. Output quantities use inventory ticks. Mass and volume constrain storage and load sizes independently.

Crews need minimum staffing to extract. Productive area, local abundance, and settlement distance modify the base rate. Selected targets share available hours. Whole lots can accrue fractional production progress, and the ledger checks field storage for every output in a lot before withdrawing the natural input. Work only charges hours for quantities completed or fractional progress retained.

Physical stock tiles share one canonical reserve estimate across crews. For deposits with an implemented surface method, the accessible portion is the excess above the inaccessible layer. Other deposits report geological reserves awaiting a compatible method. Hunting, fishing, timber cutting, and destructive foraging debit their underlying stocks. Fruit, berries, honey, and wax debit a separate yield within the tile, scaled to the natural stock that supplies it. Harvest-specific stock modes, recovery durations, rates, and output conversions live in the extraction definitions. The stock and recovery interfaces can also support future changes to population dynamics.

Only changed tiles store fractions and update timestamps. Recovery is calculated from elapsed days on demand. The time constants are 45 days for bee products, 100 days for plants and fruit, 40 days for aquatic populations, 720 days for wildlife, and 2,400 days for forests. Monthly cleanup removes fully recovered entries. A stable rotation changes which crew draws from a shared tile first. National surveys refresh on month boundaries during production. Footprints and surveys approximate fine terrain edges and partial tiles.

Land worksite hauling uses cached terrain-weighted trails at 3 km/h plus 24 minutes of handling for an abstract round trip. Narrow crossings add travel time and broad rivers block deliveries. Fishery trips retain their previous abstract water-to-shore handling. Placement uses the same calculation before confirmation. A stranded worksite without reservations can be abandoned with explicit confirmation; its goods are recorded as a loss, its assigned workers are freed, and no stock is moved. Each trip has 25 kg and 0.075 m³ of capacity per carrying share. An oversized indivisible item requires enough shares to carry the full unit. An oak log weighs 75 kg and requires three shares, so its round trip over 10 km costs 21.2 worker-hours. Fractional hours committed to an unfinished trip carry over for the same good and route duration. A changed route can invalidate spent travel hours without removing any undelivered goods. Goods remain in field storage until the trip can finish and the destination can accept them.

Crews prioritize available unreserved field inventory, then estimate the labour needed to deliver projected extraction output. Destination capacity, route distance, and available labour determine the allocation. When production or delivery is blocked, the other activity can use the time. Automatic delivery and both worksite delivery commands share the same trip and inventory ledger. The legacy amount-based command supports an atomic quantity request or partial delivery with `allowPartial`. Explicit worker reassignments transfer the moving crew's share of spent hours. Worksite and settlement balances cap further work that day.

`worksiteProductionReport(state, id)` returns the most recent calculation for a worksite. It includes available hours, extraction and hauling hours charged, unused time, route time, operating area and distance modifiers, and production and delivery statuses. Per resource it includes base rate and units, lot size, abundance, field and reserve lot limits, target hours, expected pre-rounding output, and actual completed quantities. Historical saves get calculation details when the worksite next runs.

## Settlement food

Each resident needs one ration per day. Automatic hauling runs before meals, and manual deliveries since the previous meal appear in the next meal’s delivery report. Meals and the stockpile forecast use the supporting settlement’s storage network and exclude reservations. The settlement storage tab reports physical item quantities for yesterday’s deliveries and meals. Ration coverage and demand are shown separately.

The meal allocator visits inventories by ID and goods by item ID. Withdrawals follow the inventory unit’s precision. If the smallest possible serving provides more than the outstanding demand, the settlement carries the remaining prepared portion to its next meal. A settlement with no residents uses no stock. Food shortages count consecutive days, with no effect on demographics or labour in this release.

| Food | Rations per kg | Food group |
| --- | ---: | --- |
| Dried apples | 12 | Fruit |
| Species-specific fish and seafood | 10 | Protein |
| Wild game meat | 8 | Protein |
| Cooked fish | 11 | Protein |
| Cooked game | 9 | Protein |
| Bread | 8 | Grains |
| Dates | 8 | Fruit |
| Olives | 5 | Fruit |
| Apples, blueberries, strawberries and grapes | 3 | Fruit |
| Carrots | 3 | Vegetables |
| Tomatoes | 2 | Vegetables |
| Honey | 6 | Unclassified |

Existing generic provisions retain their saved identity and provide one ration per unit. The default start gives 300 kg of dried apples, or 3,600 rations for 120 people. Raw grains, flour, potatoes, and other ingredients without edible definitions await processing. Households handle basic preparation of fish and game. Fish gathering is balanced at 5 kg per worker-day before local modifiers, with a 40-day stock recovery time constant.

Per-settlement eating records preserve the item identities needed for future diet calculations.

## Settlement supply routes

At dispatch, destination targets consider available stock and incoming cargo, and each origin protects local meals, queued construction and the highest origin reserve for a good on its unpaused routes. Higher-priority shipments are evaluated first. At equal priority, routes drawing on the same stock receive a fair share; indivisible remainders go to the longest-waiting routes. An unmet minimum holds the departure, even when the shortage is at the destination rather than the origin.

Carriers stay assigned through outbound travel, unloading, and the empty return or recall. Cargo remains physically out of stock while loaded, including when waiting to unload, and does not count toward either settlement’s available goods. Recall changes the destination of the cargo without duplicating it or writing a delivery. The Economy Logistics page reports the last delivery and active leg, while the national stockpile shows a separate transit balance per good.

## Construction and processing

Woodworking Shelters, Communal Hearths, and Plank Storehouses use the same settlement crews and local inventory network as the rest of the economy. Place them within local storage reach of both the town and its original anchor. The first two use directly obtainable wood and stone. The storehouse also requires six boards, which may come from multiple species. Stone from the appropriate surface gathering sites can replace starting stone blocks.

Placement creates a plan. Queue it to wait for materials. The simulation reserves a complete funding package across local inventories. Reserved stock stays unavailable to other jobs, and cancelling an unfunded or reserved plan releases its holds. With builders available, the project consumes the holds once and progresses by available worker-hours. Once funded work begins, the building can pause without losing materials or progress. It becomes operational only at completion. Storehouse builders return to the workforce. Up to two builders at a shelter or hearth stay assigned as its crew.

Each operational workshop runs one assigned recipe and holds at most one in-progress batch. The recipe specifies input and output quantities, inherited knowledge, elapsed days and labour. Starting a batch consumes its inputs after checking room for all outputs. A batch waiting for crew or output space keeps its accumulated labour and committed inputs. Recipe changes wait for the current batch to complete. The woodworking batch uses one log over at least two days and 12 worker-hours. A hearth batch uses 2 kg of fish or game and 1 kg of wood over at least one day and four worker-hours, producing 2 kg of cooked food.

Each day runs extraction and worksite hauling, arriving supply shipments, settlement meals, local construction and processing, then outbound supply dispatch. Construction gets first claim on its inputs. A temporary allocation protects partial materials for waiting projects without posting inventory reservations; a fully funded job still posts holds. Job priority rotates within each class over stable facility IDs. New output takes up physical storage space immediately. Meals, recipes, and construction may use it starting the next day. Jobs quote only their settlement’s inventories and share the settlement and crew hour budgets. The job pass uses facility and inventory indexes without querying the map.

The benchmark below records the extraction and hauling baseline from 0.3.35.

## Economic history

Campaigns retain the latest 128 detailed transactions. Persistent reports use sparse calendar buckets keyed by resource, nation, settlement, and activity. The current month and two preceding months retain daily detail. Older days contribute to monthly totals, and months outside the 24-month window contribute to annual totals. Annual reports combine retained days, months, and annual aggregates. Month boundaries trigger compaction.

Production, consumption, initialization, and loss each record their own quantities. Transfers and deliveries record separate outbound and inbound distribution legs. Treat those legs as two views of the same movement when reporting national totals. Reservation creation and release appear only in recent transactions. Consuming a hold records the underlying consumption or loss.

## Time and persistence

The engine accepts commands and produces validated snapshots. Calendar callbacks can run at daily, weekly, monthly, seasonal, or annual intervals. Simulation advances independently of rendering, and opening a campaign resumes from its saved day in a paused state. Daily extraction and hauling use manual workforce assignments. Aging and starvation effects are future simulation systems.

IndexedDB saves the simulation alongside planet settings. The simulation module in a portable world archive has a matching version in the manifest. Version 5 adds identified reservations, campaign logistics settings, and persistent economic aggregates. Version 4 saves retain their physical balances and convert existing holds to project reservations. Economic aggregates begin with activity recorded under version 5. Version 6 adds sparse recovery timestamps and per-worksite production, delivery, and fractional progress. Version 7 preserves those fields and adds renewable yield stocks, in-progress delivery hours, per-crew labour accounting, and the latest production calculations. Version 8 adds meals, serving remainders, and food delivery reporting. Version 9 adds construction phases, reservation references, assigned recipes, and in-flight batches. Existing goods and partial hauling progress are retained. Older fish stocks settle their accrued recovery at the old rate when loaded.

## Active economy benchmark

Run `node --expose-gc scripts/benchmark-civilization.mjs` or add `--100k` for the smaller fixture. Both run 180 days across five extraction methods, 14 target selections, and overlapping regions on procedural land and river habitat. The warm average measures the next 12 days after the first day. Sustained timing covers the remaining 167 days. RSS includes world import, mapping, and simulation. Save size is the uncompressed JSON for the campaign, including its economy and history.

Observed on the release validation machine with Node 24:

| Cells | Crews | Cold day | Warm mean per day | Sustained mean per day | RSS before / after | Peak RSS | Save size before / after |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100,000 | 120 | 428 ms | 25 ms | 21 ms | 519 / 519 MiB | 626 MiB | 3.78 / 7.49 MB |
| 300,000 | 320 | 1,671 ms | 142 ms | 86 ms | 1,055 / 1,060 MiB | 1,255 MiB | 3.94 / 12.55 MB |
