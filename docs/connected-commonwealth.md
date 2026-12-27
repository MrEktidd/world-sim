# The Connected Commonwealth

## Authorize larger decisions

Earn Commonwealth recognition, research Town charters and staff the appropriate civic office. In **Government → Institutions**, open a program and select the towns it can affect. Review the proposed work and its costs before authorizing. The Government gamebar shows program status on hover.

| Program | Authority | Choose in the proposal |
| --- | --- | --- |
| Food Security | Public Works Office | Two to twelve towns, a reserve in days, carrier caps and workers to keep free. The proposal lists the loads, crews and travel times for named domestic routes. |
| Industrial Development | Records Office | An idle, staffed workshop and learned manufacturing recipe in each selected town. Set the output objective in National Economy and optionally approve extra stock for export. |
| Public Works | Public Works Office | An existing placed plan, shelter goal or specific upgrade to an existing supply corridor for each town. Set the builder cap and workers to keep free. |

Food Security keeps the higher of the program goal and the origin's manual food objective. Existing stock reservations, sowing stock and pending construction still have their ordinary claims. Credited domestic cargo must survive to arrival. A blocked or recalled load retains its physical cargo. An authorized route repeats while its destination needs food and the origin has surplus. Expand or change the authorized route set by revoking and reviewing a fresh proposal. Use Logistics to pause or recall an individual route. Saving a manual route edit detaches that route from Food Security without deleting it, its cargo or its existing obligations; the rest of the program keeps its approved routes. Revoking removes idle, unequipped program routes. Routes with cargo or fitted frames become paused manual routes and retain their existing obligations.

Industrial Development adds normal maintain-stock orders. The local stock objective is the protected export floor. An optional export buffer adds to the amount the workshop produces, and the standard Logistics commands control delivery. Unlink a production order to keep its current target under manual control. The work already paid for can finish after a pause, revoke or authority loss.

Public Works reviews at most one selected town per day. Place facilities as usual. For a placed plan or road upgrade, approve the exact project or corridor. Shelter authorization repeats up to the chosen target in 12-place units. Projects wait for the available local materials and builders. Use **Find material supply** to see proposals for an approved plan that lacks inputs. Funded work follows the ordinary construction queue after pausing or revoking.

An agricultural charter can support food shipments, an industrial charter can keep spare output for neighboring towns, and a frontier charter can protect inputs for its own infrastructure. Charter and role choices continue to use the existing requirements. A useful pairing depends on the local stock, workforce, route and storage.

- [Food Security proposal in the desktop campaign](connected-commonwealth/food-security.webp)
- [Public Works in a 360 px campaign](connected-commonwealth/public-works-mobile.webp)

## Campaign checks

The three-town test in `tests/national-economy.test.js` starts with seeded civic authority and local supplies. A frontier town ships real logs to the industrial town. Its commissioned sawmill pays for batches and ships six boards to an approved frontier storehouse. The farm's actual harvest becomes cooked grain and reaches the capital on a Food Security route. All three charters and two additional shelters are exercised. The test saves and restores during the chain and audits the physical ledger. Five program and route approvals cover commitments that require at least ten individual commands to configure and staff manually. This count compares the commands for those commitments on the same fixture.

The regional Chromium suite uses the static game launcher and a seeded Commonwealth archive. It exercises Food Security preview, authorization, pause, resume and Logistics navigation, Industry export targets, Public Works material supply navigation, Government hover details and the 360 px layout. It exports and reimports the active programs through the launcher. The accounting and long-run replays run separately in Node.

With programs disabled, the delegation checkpoint `d530919` and merged `c16ed67` produced byte-identical simulation JSON after 30 days from each of the 10- and 30-rival day-3600 snapshots. The later rival policy changes intentionally alter organic outcomes.

## Commerce-first player campaigns

`node scripts/playtest-rise-of-civilization.mjs --path=commerce --verify` runs a decade on the generous starting geography with two autonomous rivals. It gathers natural flax, weaves six cloth, pays for the Marketplace and completes its first foreign exchange on day 268. Commerce is the first and only earned path on day 270. The capital earns Commonwealth on day 360, completes 21 paid shelters, and reaches the tenth year without a missed meal. The run completes three foreign exchanges and restores at each year boundary.

The lean geography also reached Commerce on day 270 and Commonwealth on day 360 in an exploratory decade. It finished with 319 residents and 113 days with capital meal shortages, mostly in the final year. The ordinary start had no flax or cotton within the tested worksite search radius and never funded a Marketplace. These starts use normal founding provisions and no grants of goods, knowledge or recognition. Use `--geography=lean` or `--geography=ordinary` to reproduce those conditions without the generous run's no-shortage assertion.

## Rival civic reviews

Two ordinary merged-main campaigns at day 3600 supplied identical starting snapshots for a 360-day traced comparison. Nobody received extra goods, knowledge or recognition. Before and after regular rival development, inspect the pantry and unassigned workers on the actual civic slots.

| Rivals | Merged 0.4.3 first blockers at the actual gate | Established offices, old → new | Chartered towns, old → new |
| ---: | --- | ---: | ---: |
| 10 | 84 labour, 16 pantry | 0 → 7 | 0 → 4 |
| 30 | 164 labour, 66 pantry, 30 logs, 30 recognition, 10 already staffed | 2 → 17 | 1 → 9 |

The first-blocker distribution was the same before the ordinary AI turn on each baseline fixture, even though those turns assigned some free workers. Every recognized rival already had Town charters when sampled at the mature start. The revised review keeps one worker free, waits for seven days of local food and a covered latest meal, and can start with a single builder. The ordinary material network and builder account still pay for it. In the revised traces, labour or pantry blocked 74 of 100 and 190 of 300 reviews. The two runs retained 24 and 63 foreign exchanges at the end, compared with 26 and 63 on merged 0.4.3.

Independent ten-year campaigns with three rivals and default starting resources produced the following results. The last column counts completed foreign exchanges as they happened, including those outside the retained history.

| Geography | Recognized rivals | Staffed rival offices | Rival charters | Completed foreign exchanges |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 3 | 3 | 3 | 8 |
| Continental | 2 | 4 | 2 | 0 |
| Islands | 3 | 2 | 2 | 0 |

Run `node scripts/benchmark-rivals.mjs --rivals=10,30 --days=360 --load-fixtures=DIR --trace-civics` to audit current review reasons. Run `node scripts/benchmark-commerce.mjs --rivals=3 --days=3600 --geographies=ordinary,continental,islands` for fresh autonomous starts.

## Mature performance and saves

Day-3600 snapshots came from `c16ed67`. Each timed replay restored the same snapshot, ran 30 warm-up days, then timed 360 days. This is the median of two trials per revision in baseline–revised–revised–baseline order, pinned to one Cloud CPU with Node 24.22.3. The revised code was `889b760`. These trials ran without the civic tracer.

| Rivals | Mean ms/day, old → new | p95 ms/day, old → new | Final simulation JSON KiB, old → new |
| ---: | ---: | ---: | ---: |
| 10 | 20.16 → 19.02 | 41.94 → 37.06 | 2,751.77 → 2,791.08 |
| 30 | 39.17 → 40.06 | 62.86 → 63.46 | 6,931.68 → 6,942.81 |

Both fixtures restored. Their later states diverge because revised rivals actually build offices and change charters. The 30-rival measured mean and p95 rose slightly, while both fell in the 10-rival sample. These two trials per revision establish neither strict performance parity nor the timing on a player's hardware. Format 26 loads earlier archives; the format bump keeps an older game from interpreting active program routes as unrestricted manual routes.
