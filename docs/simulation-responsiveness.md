# Simulation & responsiveness — 0.4.22 experiment

## Goals

Keep the game clock independent of rendering and input wherever practical, without changing daily economic or civilization rules. The 50 ms daily p95 target is useful as an engine throughput budget, not a universal release gate. Rendering responsiveness and actual days per second are independent measures. A worker cannot make individual computations cheaper, and copying large world/state objects can offset its benefits.

## Pacing

The existing 1×, 2×, 5× and 10× speed multipliers describe the requested cadence, not an unconditional performance promise. A one-second base day requests 1, 2, 5 or 10 days per second; a two-second day requests 0.5, 1, 2.5 or 5; a five-second day requests 0.2, 0.4, 1 or 2. Slower pacing may feel better in an early campaign and leaves more time between calculations, but changes neither the amount produced per simulated day nor the calendar.

## Worker migration

The existing engine is the only simulation authority. Keep its daily ordering, seed, geometry and stock rules intact. The worker reconstructs the same world from the prepared source data and runs sequential ticks, never multiple concurrent authoritative simulations. The renderer continues showing committed data. Use revisions and session IDs, bound work in flight, and discard stale responses on campaign switches. A save or export must describe a confirmed revision, not a partial day.

This first experiment is deliberately opt-in rather than silently replacing the proven gameplay path. Existing synchronous UI actions depend on immediate results, so editing through the worker must be migrated carefully before making background mode the default. The original first checkpoint required pause-to-edit. The live-command iteration replaces that restriction with acknowledged commands and targeted pending states while retaining the main-thread path for compatibility and comparison.

## Validation

- Compare deterministic main-thread and worker outcomes on identical inputs, including resources, placement, food-crisis stopping, commands, save and restore.
- Exercise the actual game: running, pause, resume, save, export, close, campaign switching and visible data refresh. No uncommitted action should be presented as completed.
- Compare warm mature campaigns with 10, 20 and 30 rivals and report actual days per second, frame/input latency, worker round-trip overhead, and memory cost separately. Keep renderer configuration and starting save fixed; report hardware and limitations. Do not extrapolate one host's numbers to all players.
- Retain the original default cadence until playtesting offers a reason to change it. Test 1, 2 and 5 seconds as player preferences and treat 10× as best-effort, not a requirement for all maps/hardware.

### First checkpoint evidence and limitations

The existing engine and the worker have been compared using the same imported geography, real state, commands and actual day advancement. Protocol tests include invalid/stale commands, same-session ordered replies, exact save/restore, stop at the first genuine food warning, failure recovery from the last confirmed day, and late replies after closing a session. A native browser worker completed a five-day batch while the main-thread timer continued to run; this is evidence of thread isolation, not a measured in-game FPS improvement. The main-thread globe and UI still need their own responsiveness measurements.

Top-level patches are useful for preserving object identities, but not yet a bandwidth optimization at mature scale: a representative ten-rival campaign's per-tick patch contained roughly 2.28 MB of JSON-equivalent data against 2.34 MB for the full state (~98%). Twenty rivals showed the same pattern, ~4.32 MB against ~4.43 MB. These sizes are JSON proxies, not exact structured-clone wire bytes. The first prototype therefore remains off by default; a later iteration should explore finer-grained or subscribed projections, separately measure structured-clone time and memory on weaker hardware, and migrate command interactions to asynchronous acknowledgements.

A matched mature day-360 checkpoint was also advanced ten further days with three ordered economic commands at each of 10, 20 and 30 rivals. The actual separate worker and main engine reached identical state at every checkpoint and restored exactly (final JSON SHA-256 prefixes `4aa4a1c8`, `e54621dd`, `fefdbb54` respectively). At thirty rivals the average patch was about 6.19 MB JSON-equivalent versus 6.41 MB full state (~96.5%). Timings during these runs were heavily affected by concurrent rendering and test execution; they are not meaningful throughput or hardware recommendations. Re-run `node scripts/benchmark-simulation-worker.mjs --mode=worker --rivals=10,20,30 --warmup=360 --days=60` in isolation for paired timing and payload measurements.

### Second checkpoint: lossless economic-history buckets

The first checkpoint identified the main avoidable transfer: at day 361 in a mature thirty-rival campaign, economic history itself was approximately 4.72 MB of the 6.13 MB top-level update. Most of that data was unchanged. The worker now sends only changed history period buckets, explicit removals and canonical order; it keeps prior bucket references in the UI mirror. All history totals, timestamps, retention rules and save formats remain unchanged. Missing or malformed deltas terminate the worker without committing an uncertain revision. Legacy history shapes use a validated full replacement.

A real worker on the same day-360 thirty-rival archive advanced to day 390, including three commands and a month boundary. It matched direct simulation and save restoration exactly (final SHA-256 `a7f73e221f33437167bd4de5ee65238bd96d87e69e8a7420775d1809e633d618`, 40 towns and 277 sites). Mean message JSON proxy fell from 6.771 MB using the first worker protocol to 1.295 MB using the new protocol (80.87% smaller); p95 fell from 7.590 to 1.482 MB and max from 7.652 to 1.629 MB. The mean full state was 6.97 MB. Both protocols reached the identical final hash. This is a transfer-size reduction, not a measured FPS gain. The remaining large mutable fields and duplicate world geometry still warrant measurement and later projection work. The experiment remains off by default.

### Third checkpoint: live acknowledged gameplay commands

Players using the experimental worker can now submit gameplay orders while the clock runs. A single admitted command waits behind any accepted day (or worker initialization) and executes before another day request. It receives a receipt for the actual committed revision, including real geographic entity/event and caravan mission identifiers where applicable. The main thread does not apply the same command speculatively. Additional commands while one is outstanding are refused with feedback instead of accumulating a delayed stream of old intentions; retry once the first has completed. Navigation, map controls, and ordinary UI interaction remain independent of the simulation clock.

Commands targeting indexed or implicitly selected state carry a detached snapshot of what the player actually saw. Guard comparisons permit normal progress where a stable identity exists (e.g. unique workshop order terms, a crop cycle, a domestic shipment's dispatch day), but reject replacement targets, ambiguous duplicates, changed destructive contents or changed selected research/toggles. Ordinary stable-ID inputs retain the existing engine's legality checks. A refused command leaves the worker running and the confirmed revision unchanged; an uncertain protocol or failed worker stops without replay or silent competing simulation. Pause, save, export, and campaign switch drain accepted work, then lock through persistence. Main-thread play remains an available mode. No simulation rules or save formats change.

New tests cover a genuine held native worker day and a live research order, acknowledgment before the next day, and a second accepted order drained by pause/save; real worker receipts and stale rejection; guarded inventory, index, research, crop and route identities; deferred research/commerce/council UI controls; stale response and explicit recovery. The optional `tests/worker-responsiveness-benchmark.mjs` compares identical mature campaigns, rotating the real globe and exercising zoom controls at an explicit requested pace; engine throughput, frame pacing and event-loop latency are reported separately, not treated as brittle CI timing gates. Use a representative desktop and repeat with the order of modes reversed before drawing hardware conclusions.

#### Matched real-globe observation (10 rivals, day 360, 5×, 1 s base)

Two short paired runs used the same starting state, viewport (1140×760), performance graphics preset, continuously rotating real globe and periodic real zoom-control calls. Order was reversed in the second pair. Cloud Chromium used CPU/software WebGL; frames were extremely slow in both modes, so these are not hardware-GPU performance estimates. Event-loop lag measures a recurring 100 ms timer, not actual human click-to-paint latency.

| Pair / mode | Observed days/s (5 requested) | Frames over approximately 8s | p95 frame interval | p95 timer lag | Long tasks >50 ms |
|---|---:|---:|---:|---:|---:|
| 1 / Main | 3.65 | 19 | 2050 ms | 1941 ms | 13 |
| 1 / Worker | 2.25 | 4 | 3250 ms | 113 ms | 16 |
| 2 / Worker | 2.62 | 6 | 2467 ms | 50 ms | 8 |
| 2 / Main | 3.24 | 13 | 2800 ms | 1605 ms | 18 |

The worker substantially reduced observed event-loop timer lag in both runs but processed fewer days and rendered fewer frames. The globe is software-rendered on this host and competes for CPU with the worker; no reliable improvement in graphical smoothness or engine throughput has been demonstrated. Keep background mode opt-in, and use the benchmark on an actual GPU-backed desktop (and a representative lower-end machine), with `--gpu=hardware` (verify the actual driver), larger maps, longer runs, command latency, and 1/2/5-second pacing comparisons, before selecting a new default. To repeat, use the script with `--rivals=10 --warmup=360 --seconds=8 --speed=5 --base=1` and `--order=worker,main` for reversed order.
