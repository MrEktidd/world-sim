# Dawn of Civilization · simulation version 5

## Campaign and geography

World creation configures planet scale, geology, ecology, and the founding scenario. The early tribe starts with 120 people by default. Its scenario definition supplies group weights, configurable age bias within each group, food days, raw goods, shelter, and inherited knowledge IDs. Founding validates its geographic site and instantiates the scenario once. Settlement IDs link the simulation, the geographic index, and the interface.

Source maps, imported goods, and generated natural resource stocks have their own geographic data. Campaign supplies use the existing goods registry and live in physical inventories. A regional resource survey describes availability in the environment.

## Population and work

Each settlement owns sparse year-of-age population counts and an abstract housing capacity. National reports sum settlement counts. Age policies determine civilian eligibility. Minimum and maximum military recruitment ages are stored for future policy work. Separate assignment records identify the workplace, supporting settlement, and number of workers. Removing a workplace releases its assignment. Reduced eligibility trims assignments by stable workplace ID. Explicitly changing a workplace’s supporting settlement releases its old assignment.

Age is the first demographic axis. Additional characteristics can use separate distributions or selected cohort subdivisions when needed. Housing and cohort counts can change independently. Settlement and national reports identify residents without shelter.

## Physical goods and storage

An inventory ID identifies its holder and owner. The holder supplies the physical location. Sparse goods and reservation maps store quantities in registry units. Operations convert decimal quantities to checked integer ticks at the arithmetic boundary. The registry merges unit defaults with explicit resource measurements. Volumes estimate packed or loose bulk, and livestock volume estimates standing space. The inventory display scales units such as kilograms to tonnes as needed.

A storage profile defines capacity and permitted tags. Settlement storage, open stockpiles, and primitive food storage can participate in a local network. The campaign policy sets the local handling distance to 1 km by default. Ordinary transfers require both holders to use the same network and be within that distance. Local deposits fill compatible inventories atomically. Capacity reductions retain goods and block further deposits while over capacity.

The simulation delivery command takes available goods from an established worksite and deposits them into its supporting settlement’s network. The caller supplies the expected settlement ID. The command checks ownership, configured delivery range, and destination capacity. With partial delivery enabled, it transfers only the quantity available and accepted by the network. The default worksite delivery range is 24 km. Stocked holders must empty their inventory before changing position or support settlement. Loss of network access leaves goods in their physical inventory.

A reservation records the inventory, resource, amount, purpose, and requesting entity or project. Consumption and release act on the specified hold and requester. Available quantities exclude all outstanding holds.

## Economic history

Campaigns retain the latest 128 detailed transactions. Persistent reports use sparse calendar buckets keyed by resource, nation, settlement, and activity. The current month and two preceding months retain daily detail. Older days contribute to monthly totals, and months outside the 24-month window contribute to annual totals. Annual reports combine retained days, months, and annual aggregates. Month boundaries trigger compaction.

Production, consumption, initialization, and loss each record their own quantities. Transfers and deliveries record separate outbound and inbound distribution legs. Treat those legs as two views of the same movement when reporting national totals. Reservation creation and release appear only in recent transactions. Consuming a hold records the underlying consumption or loss.

## Time and persistence

The engine accepts commands and produces validated snapshots. Calendar callbacks can run at daily, weekly, monthly, seasonal, or annual intervals. Simulation advances independently of rendering, and opening a campaign resumes from its saved day in a paused state. This release uses the calendar and manual assignments. Aging, consumption, extraction, construction progression, and logistics are future simulation systems.

IndexedDB saves the simulation alongside planet settings. The simulation module in a portable world archive has a matching version in the manifest. Version 5 adds identified reservations, campaign logistics settings, and persistent economic aggregates. Version 4 saves retain their physical balances and convert existing holds to project reservations. Economic aggregates begin with activity recorded under version 5.
