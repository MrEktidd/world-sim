# Dawn of Civilization · simulation version 4

## Campaign and geography

World creation configures planet scale, geology, ecology, and the founding scenario. The early tribe starts with 120 people by default. Its scenario definition supplies demographic weights, food days, raw goods, shelter, and inherited knowledge IDs. Founding validates its geographic site and instantiates the scenario once. Settlement IDs link the simulation, the geographic index, and the interface.

Source maps, imported goods, and generated natural resource stocks have their own geographic data. Campaign supplies use the existing goods registry and live in physical inventories. A regional resource survey describes availability in the environment.

## Population and work

Each settlement owns sparse year-of-age population counts and an abstract housing capacity. National reports sum settlement counts. Age policies determine civilian eligibility. Separate assignment records identify the workplace, supporting settlement, and number of workers. Removing a workplace releases its assignment. Reduced eligibility trims assignments by stable workplace ID. Explicitly changing a workplace’s supporting settlement releases its old assignment.

Age is the first demographic axis. Additional characteristics can use separate distributions or selected cohort subdivisions when needed. Housing and cohort counts can change independently. Settlement and national reports identify residents without shelter.

## Physical goods and storage

An inventory ID identifies its holder and owner. The holder supplies the physical location. Sparse goods and reservation maps store quantities in registry units. Operations convert decimal quantities to checked integer ticks at the arithmetic boundary. The inventory display scales units such as kilograms to tonnes as needed.

A storage profile defines capacity and permitted tags. Settlement storage, open stockpiles, and primitive food storage can participate in a local network within 1 km of their supporting settlement. Local deposits fill compatible inventories atomically. Transfers require both holders to belong to the same storage network and be within 1 km of one another. Workplace stores account for their goods separately. National inventory totals report balances across the owner’s holders. Reserved goods reduce the available balance. Capacity reductions retain goods and block further deposits while over capacity.

Campaigns retain the latest 128 inventory transactions with the operation, day, resource, quantity, reason, and involved inventories. Reasons include initialization, production, consumption, transfer, reservation, and loss. The history supports aggregate reporting over retained entries.

## Time and persistence

The engine accepts commands and produces validated snapshots. Calendar callbacks can run at daily, weekly, monthly, seasonal, or annual intervals. Simulation advances independently of rendering, and opening a campaign resumes from its saved day in a paused state. This release uses the calendar and manual assignments. Aging, consumption, extraction, construction progression, and logistics are future simulation systems.

IndexedDB saves the simulation alongside planet settings. The simulation module in a portable world archive has a matching version in the manifest. Version 4 carries cohorts, shelter, knowledge, inventories, staffing, and bounded transaction history. The archive reads older campaign modules through the existing compatibility path and derives cohorts from their recorded population totals.
