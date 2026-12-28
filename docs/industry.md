# The Age of Industry · 0.4.1

Open **Economy → Production & Industry**. Pick a settlement, then a workshop. Browse all recipes lets you plan before building. Select **Trace** beside a household good to find a producer. Follow the upstream and downstream menus to switch stages. Underlined goods, buildings and knowledge open their World Catalogue entries.

## First orders

Build and staff a Woodworking Shelter near storage. Maintain one board of a species available locally at normal priority. Add a high priority order to maintain twelve sets of household utensils. A missing board lets the saw run. Carving takes the next turn when boards arrive. Surplus sawdust can fuel smoking or become charcoal. Check **Workforce** for idle people before moving anyone off food.

- **Produce quantity** counts the primary output made since creation. **Maintain stock** checks unreserved local stock and pending batches. Both round up to whole lots.
- **Continuous** runs whenever funded. **Process surplus** requires a positive floor for at least one ingredient. Input floors apply to the order and help protect exports. They do not earmark specific inventory for the order or keep unrelated local consumers from using it.
- Higher priority starts first. Arrows set the sequence within a workshop for ties. One workshop can run one batch at a time. A blocked order yields. Pause and cancel let paid work finish. Cancel every order to regain manual recipe selection.
- National economy estimates the next eligible workshop job over its 30-day outlook; stock targets and funded batches limit future demand, blocked head orders yield to ready alternatives, and surplus orders only draw on existing excess. Historical consumption remains visible separately. Supply proposals request at least a full next batch when materials are missing. This is a bounded planning estimate, not a second simulation of future production.
- Use **National economy** for settlement targets, roles and transfer proposals. Delegated industry starts staffed idle workshops for fundable local objectives. From 0.4.11 new delegated maintain orders follow their local stock target and input floors when the objectives change. Unlink to keep the current order as a manual target, or delete the stock objective to stop new batches while paid work completes. Older unmarked snapshot orders stay manual; replace them if you want delegation to recreate them. A stock objective holds units back from household issue, so maintain enough extra stock for local use.

See [Household industry](household-industry.md) for replacement periods, barter margins and climate. [Orders screenshot](industry.png) · [Footwear chain](industry-trace.png). Images show the panel rendered in Chromium with day 31 benchmark state.

## Audit of main c21c3e8

The Council and rival reviews used to remove incidental hides and seeds above 40. A review now needs blocked food cargo and calculates space from mass and volume. It examines one blocked parcel and protects reserved units, crop seed, targets, planned shipments and selected or outstanding recipe inputs. Check Council events for the reason and the inventory ledger for quantities. Spoilage still applies. Worksite collection also responds to high targets and order floors.

Run `node scripts/audit-industry.mjs` to audit interchangeable units and trace production from extraction and cultivation. With all terrain and knowledge available, all 77 processing recipes are reachable. The toolmaker now dresses 16 kg of limestone or gypsum into four 3 kg blocks. This closes the gap between measured quarry tonnes and starting stone used for spears and tools. The difference is cutting waste.

Of 165 inventory definitions, 42 lack a producer in this graph. These include generic starter or legacy goods, livestock and milk, milling products, water, ores, refined metals, gems and fossil fuels. Preserve their IDs for saves. The graph omits initial grants and assumes a viable crop seed source. It cannot predict local geography. Boneworking awaits an actual bone yield. Food Preservation now also gains practice from hunting and fishing after granaries.

## Two-year playtest

Run `node scripts/benchmark-industry.mjs`. Each onboarding portfolio has one extra joiner, no research crew and fixed food crews. The last column measures serialized growth rounded to KiB for these ASCII fixtures.

| Start | Assigned worker-days | Days short of meals | Final residents | Household sets issued | Save growth |
| --- | ---: | ---: | ---: | ---: | ---: |
| Generous | 33% | 0 | 129 | 26 | 128 |
| Ordinary | 41% | 0 | 129 | 26 | 184 |
| Lean | 41% | 394 | 123 | 25 | 168 |

All three became villages. Each sawed 12 boards, made 40 sets and recorded only 24 busy workshop days out of 720. Reassign the crew between replacement cycles. Carving yields 14.7 base barter units over one pine board per 12 worker-hours, before trade spread, local prices and labour costs. This measures potential value, not realized sales.

## Rival benchmark

Run `node scripts/benchmark-rivals.mjs --days=730 --rivals=3,30` on both revisions. These are separate runs on the same two-core Cloud instance. The table compares the original main code with release code in 45402c6.

| Rivals | Mean ms/day main → expansion | p95 ms/day | Final save KiB | Towns |
| --- | ---: | ---: | ---: | ---: |
| 3 | 4.51 → 4.75 | 11.22 → 11.01 | 993 → 994 | 7 → 7 |
| 30 | 36.45 → 33.54 | 73.14 → 60.91 | 7796 → 7755 | 49 → 49 |

Timings vary with contention. A second release run alongside browser inspection took 5.37 and 49.90 ms/day respectively. These samples cannot establish a speedup. The larger campaign had 194 regional worksites, five queued workshops and four settlements with active household issues. No rival entered joinery with a five-log minimum. Artisans now retain one log instead of two. Other rivals keep two. Neither benchmark recorded completed trades. Trade and distribution tests cover individual exchanges. Future work should measure sustained cross-town deliveries, expand rival planning beyond joinery and test lean starts with adaptive food crews.
