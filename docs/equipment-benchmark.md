# The First Replacement: two-year equipment comparison

Run `node scripts/benchmark-equipment.mjs` from the repo root. Add `--json`
for checkpoints at 30, 90, 360 and 720 elapsed in-game days, with labour
hours, delivered timber, available ground stock, and manufacturing costs.

The benchmark compares two ways to use the same workers after the Hafted
Axes unlock. One puts six permanent workers on the wood site and assigns
others to build and run a Woodworking Shelter and Toolmaker as needed.
The other assigns those same workers to hand gathering on the same
ground, on the same days. Both start with the same six logs and 100 stone
blocks, with no axes or split billets. Construction, processing, cutting,
hauling, equipping, wear and replacement are the regular simulation.
The study does not count knowledge acquisition or the extraction of the
starting stone; stone consumed is reported separately.

The equipment policy makes two or six axes, then keeps up to one full
spare set in local inventory and restocks as replacements are drawn. There
are no inter-settlement deliveries in this comparison. The two-town
replacement test covers remote production and actual cargo separately.

The terrain is a fixed synthetic oak ground with normal depletion and
regrowth. A pantry refill prevents hunger in both arms. Before each daily
tick, an identical timber outlet takes only unreserved town logs above
30; the threshold keeps town storage from determining the result. Logs
only count after actual unloading, and net logs subtract every log
consumed for construction or for making billets. Spare tools and leftover
billets are not credited. Timber delivered but not yet removed by the
outlet is included. Logs still in the field do not count. The script
checks conservation and equal assigned workers daily.

| Site | Tool target | Equal worker-days | Net logs: hand → tools | Difference | First break | Made / replaced | Stone blocks spent |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 250 m, 180 m radius | 2 | 4,358 | 2,946 → 3,027 | +81 | Day 112 | 16 / 12 | 22 |
| 250 m, 180 m radius | 6 | 4,423 | 2,976 → 3,215 | +239 | Day 115 | 48 / 36 | 54 |
| 250 m, 800 m radius | 2 | 4,342 | 4,320 → 4,315 | −5 | Day 281 | 8 / 4 | 14 |
| 250 m, 800 m radius | 6 | 4,374 | 4,320 → 4,315 | −5 | Day 311 | 24 / 12 | 30 |
| 10 km, 800 m radius | 2 | 4,338 | 736 → 715 | −21 | Day 649 | 6 / 2 | 12 |
| 10 km, 800 m radius | 6 | 4,350 | 747 → 715 | −32 | Day 720 | 12 / 1 | 18 |

The compact crews first pulled ahead on days 74 and 53 respectively. The
woodland was still producing at the end; estimated accessible stock was
35.5% and 32.6% of its starting level in the tool arms. The nearby wider
site delivered six logs a day with or without tools. A fully equipped
crew there saved about 1,757 cutting worker-hours without delivering a
single extra log. The long-haul crew spent about 15,264 worker-hours
hauling and 4,245–4,714 cutting. Even the latest first break was replaced
the same day from local spares. These are scenario results, not a
universal payoff or calendar lifespan for axes.
