# The Rise of Civilization

World Sim 0.4.3 starts from National Direction (0.4.24).

## Implementation checkpoints

1. Establish achievement-based national development and buildable institutions.
2. Add local charters and policy choices through National Direction and settlement priorities.
3. Expand physical civic investment and delegation, with bounded rival decisions.
4. Verify the Government workspace, older saves, and the cost of running mature worlds. Compare three first-decade approaches.

Each checkpoint should remain playable and independently verifiable.

## Foundation checkpoint

- Monthly recognition uses earned Village rank, population and evidence from existing farm deliveries, completed workshop batches or inhabited owned outposts. Rival reviews run on staggered planning turns.
- Build a Public Works Office after Settled communities recognition and Town charters research. It spends three logs, eight stone (or the normal raw-stone alternative) and 36 labour-hours. The building keeps one worker assigned.
- Authorize shelter construction in National economy with a specific target and existing unassigned-worker limit. Jobs use the existing 12-place shelter plan at two logs and 24 labour-hours each. Commonwealth recognition extends staffed Public Works authority outside the office's own town.
- Older saves start with their existing controls and qualify on the next review after loading. Council halls retain their existing district bonus.

## Settlement charters checkpoint

Town charters research and a staffed Records Office authorize a town to adopt a charter after local evidence. An agricultural settlement must deliver a harvest. An industrial settlement must complete a batch. A frontier settlement must have 12 residents and own its district. A learning settlement must reach Village recognition and staff its own office.

Charters adjust existing production and research work rates while keeping resources, minimum batch times, and local priority controls. Frontier charters can use a staffed Public Works Office outside their town. Charters can be changed or revoked and remain valid if an office goes idle. Issuing a new charter requires staffed authority.

Government → Settlements shows requirements and tradeoffs. National direction previews optional charter changes within the selected scope. Stale proposals are rejected if authorization changes before enactment.

## Civic investment checkpoint

- Commonwealth governments can preview and authorize housing for one settlement or all inhabited settlements. Each target uses the current population plus the selected spare places. The preview excludes shelter already queued and shows additional timber and labour. Existing local responsibilities and worker limits carry over.
- Commerce is an additional route to recognition. Study Pack trains and complete a foreign exchange at a settlement with a finished Marketplace.
- Rivals review the same evidence and charter requirements on staggered turns. A well-provisioned capital can use local stores and builders to invest in a civic office. Rival housing uses the same construction and worker rules.

## Ten years of play

Run `npm run playtest:rise-of-civilization`. Each approach starts from the same imported river map with 120 residents and the default stock. The script uses normal campaign commands and reloads each year. Cultivation's ordinary research reward supplied the first seed. The following are three player plans on this map.

| Approach | First path / Commonwealth | Charter | Investment and outcome after ten years |
| --- | --- | --- | --- |
| Agriculture | Day 510 / 570 | Day 518 | Three fields produced 3,016 kg of barley and the grain kitchen cooked 64 kg of grain. Buildings used 17 logs and 38 stone. Housing delegation used 42 logs for 21 shelters. Haven finished with 372 residents. |
| Industry | Day 120 / 540 | Day 210 | A woodworking chain produced 216 household sets. Delegation maintained charcoal at the hearth and produced 12 kg. Buildings used 13 logs and 37 stone. Housing delegation used 42 logs for 21 shelters. Haven finished with 372 residents. |
| Territory | Day 150 / 360 | Day 280 | Scouts secured one additional district and founders established March 106. Carriers delivered spruce logs. Buildings used 10 logs and 25 stone. Housing delegation used 52 logs for 26 shelters. Haven and March 106 finished with 408 and 17 residents. |

None of these runs recorded a capital meal shortage. Unrestricted raw-material hauling filled the stores in earlier trials. Holding material crews to stock goals and reassigning weak food crews left storage and labour for the selected approach. The three campaigns used the existing Welcoming Customs policy with a 12% annual intake ceiling after they could support it. Population, immigration, settlement recognition and spoilage use the existing rules. The three runs share a fishing and wild-food base. They represent different investments on one map, and Commerce is covered by the shared exchange tests.

## Validation

The Node suite passed all 583 tests. After tuning rival review offsets and avoiding redundant economy lookups, 33 targeted tests passed again. The static campaign browser test covered import, founding, clock, archive, offline reload and narrow layout. The Council and gamebar suites passed. A separate Chromium check opened the ten-year Territory archive through the normal launcher, exercised civic housing and charter controls, and checked the settlement panel at 360 px.

## Mature-world benchmark

The baseline is `6f373b77`. The runner writes identical baseline day-3600 snapshots for 10 and 30 rivals. Each measured run restores those snapshots, advances 30 untimed days, then times days 3631–3990. Use the same runner in the two checkouts and `--rivals=10,30 --warmup=3600 --days=1 --save-fixtures=DIR` on the baseline to produce the fixtures. Run each revision with `--rivals=10,30 --warmup=30 --days=360 --load-fixtures=DIR`. The recorded trials used Node 24.22.3 on one pinned Cloud CPU.

The table reports medians from three baseline runs and two runs with the final scheduling change. Save size is the final uncompressed simulation JSON.

| Rivals | Mean day, baseline → 0.4.3 | p95 day, baseline → 0.4.3 | Save, baseline → 0.4.3 |
| ---: | ---: | ---: | ---: |
| 10 | 21.96 → 26.21 ms | 48.56 → 55.48 ms | 2,750.33 → 2,751.19 KiB |
| 30 | 43.99 → 50.43 ms | 71.58 → 82.52 ms | 6,976.01 → 6,978.09 KiB |

Both sampled timing medians increased. The 30-rival p95 ranged from 65.26 to 99.19 ms on baseline and from 69.46 to 95.57 ms on 0.4.3. Both final saves grew by less than 0.04%, and town, worksite and workshop counts matched. Nine and 22 nations earned national recognition in the 10- and 30-rival replays respectively. No rival office or charter was completed in those replay windows. A separate 180-day profiled replay with 30 rivals averaged 48.82 → 49.27 ms/day. Rival development accounted for 4.35 → 4.41 ms/day and extraction for 23.80 → 23.63 ms/day. The ten-year test covers one geography and three player approaches. It leaves comparative Commerce campaigns and tighter performance measurements on target hardware open.

## Government screenshots

- [Development and civic institutions](rise-of-civilization/institutions.jpg)
- [Public housing investment preview](rise-of-civilization/investment.jpg)
- [Settlement charter and local tradeoffs](rise-of-civilization/settlement-charter.jpg)
- [Settlement charter at 360 px](rise-of-civilization/mobile-charter.jpg)

## Council follow-up validation

- Manufacturing recognition now requires a real completed manufacturing batch. Mixed-purpose facilities record the last manufacturing completion separately from any food-processing completion. Legacy saves retain unambiguous manufacturing evidence; ambiguous legacy mixed-site production requires a new qualifying batch. Valid charter saves require a string ID.
- Rival civic-office reviews no longer depend on the town selected by regular rival development; civic charter selection rotates by review count. All three offsets were tested with a three-town rival and real built/staffed offices. Local housing reviews resume paid, partially built shelters after the crew becomes available, without charging twice. Increasing housing targets requires operational authority; remaining work can finish and targets can be reduced.
- Government shows actual institutional status, material/worker requirements, earned milestones, and next-stage prerequisites. Housing previews distinguish current beds, authorized targets, future costs and projects already queued. Charter opt-in is reset when strategy/scope changes; stale successful charter drafts are cleared.
- The ten-year playtest now verifies Commonwealth, provisioned capital, actual institutions, chronology of each selected development path, and real frontier deliveries. Agriculture, industry and territory all passed. The targeted Commerce progression test starts with raw fibre and provisions only, constructs its loom and marketplace, completes a real delivered exchange, restores in-flight and completed saves, earns Commerce-only Settled recognition, and staffs Public Works. It does **not** establish a fully organic decade of Commerce-first play on arbitrary maps.
- Local full suite: 588 logic tests passed; focused Council/Commerce Chromium smoke passed with the new opt-in reset assertions. Final official CI and matched performance runs will be checked separately. Active civic stress fixture is explicitly synthetic, seeds recognition and prerequisites for setup, then exercises the ordinary construction, staffing, charter, housing and persistence mechanics.
