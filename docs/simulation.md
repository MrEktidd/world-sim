# Dawn of Civilization · simulation version 1

## Data and execution

- **Foundation.** The import worker builds the existing raster and typed cell cache. Source IDs can be sparse. Use `CellData.row(id)` before indexing arrays. Neighbor lists contain source IDs. Spatial picking uses the indexed polygons. Spherical areas in steradians become km² when multiplied by radius². The source files, climate, rivers, cell columns and original goods remain independent of campaign changes.
- **Definitions.** `src/definitions/dawn.js` contains the version 1 starting rules and inventory identifiers. Stock is measured in whole units per good per settlement. The capital starts with 240 inhabitants, 144 available workers and no assignments. National totals come from settlements. Dawn has no rural population.
- **State.** `src/simulation/engine.js` holds the pure command and restoration functions. A snapshot contains identity, mode, day index, seed, current 32-bit generator state, rules, player ID, nations, settlements, sparse owners and events. The project holds the display name, foundation reference and setup options. Local copies have separate project IDs and preserve the simulation lineage.
- **Integration.** `src/projects/campaign.js` validates a foundation once per mount and builds a disposable projection for WorldEntities and ResolvedCells. It uses the legacy identifier shape so the political worker, label renderer, inspectors and national resource reports can use the same entities. The population theme derives settlement density separately to avoid adding those people a second time as rural residents. The projection is never saved as Studio edits. Time changes update only the small snapshot and calendar.

The UI submits `initialize` and `found` commands. The latter validates names, color, cell, land, occupation and settlement center before returning a new snapshot. A deterministic breadth-first traversal adds land through accepted neighbors, up to seven cells and 2,500 km². A single indivisible capital cell can exceed the budget. A missing center falls back to the polygon bounds midpoint only if it picks the same cell. Rejecting a command leaves the input and generator untouched. Founding generates two IDs and one chronicle entry. The UI publishes the result to persistence and refreshes the projection. Future actors should call this same command boundary. Only a single player founding is supported.

## Time

Day zero displays as Day 1 of Month 1, Year 1. Twelve 30-day months make a 360-day year. `advance(state, days, systems)` runs pure callbacks in daily, weekly, monthly, seasonal and annual order on completed intervals of 1, 7, 30, 90 and 360 days. Weeks continue across year boundaries. No economy callbacks are installed.

The UI polls a monotonic clock every 100 ms. The default is one second per day. Fractional progress survives pause within a session. Gaps above two seconds are discarded and a poll emits at most 30 days. Hiding the tab pauses play. Loading always starts paused at 1× on the saved whole day. There is no wall-clock catch-up. Simulation modules have no browser dependencies.

## Persistence and compatibility

The existing IndexedDB database and version 4 stores support arbitrary module rows. A campaign uses a separate `simulation` row alongside planetary settings, generation rules and other foundation edits. The manager batches writes and uses the existing revision check and checkpoints. Source-backed caches can be rebuilt. Export keeps the format 1 .world ZIP container and adds manifest field `simulationVersion: 1` and required entry `simulation/state.json`. The snapshot also has `version: 1`. Original sources travel once in the archive. Local checkpoints stay in IndexedDB.

An archive without this module is a legacy foundation. Compatible local legacy records open as separate Dawn copies. Conversion drops Studio metadata, article media, label placements, settlement edits and territorial patches from the copy. Existing generation settings, paint and physical edits remain. The source archive or original local record stays unchanged. Use Full JSON to replace a recovered legacy cache where available. Old WorldBuilder clients do not support campaign saves.

The archive reader checks entry names, sizes, checksums and versions. After geography is available, restoration reconstructs the expected initial transition in isolation and compares all fields, including inventories, owners, generator and event history. It publishes only the validated snapshot, without dispatching another live founding event. Unsupported versions fail closed. Freeze version 1 rules and introduce a migration and new validator before changing them or adding mutable economic systems.

## Resources and developer mode

The resource worker and national report use the same seed-bearing source, planetary radius, generation configuration and existing paint. Generated fields describe potential. Imported Azgaar goods are geographically located sites. Legacy brush strokes are spatial evidence. None defines extractable quantities. A future deposit compiler should consume these sources once, map sites and field samples to stable cell IDs, and preserve provenance. Version its output and define stable deposit IDs, type, position, cells, richness, renewal policy and initial reserves. Keep remaining reserves, discovery and extraction capacity in campaign state. Use the same deposit queries for overlays, placement validation and production.

**Settings → Developer mode** shows a read-only snapshot for this session. Cell inspection is available to everyone. Direct editors are disconnected. To reintroduce a scenario editor, validate proposed changes through commands, update all dependent ownership, affiliation and workforce constraints atomically, and invalidate affected map and report caches. Scale and generation controls close at founding.

## Limits and next steps

The local perspective renderer, individual trees and Studio editors are outside the gameplay module graph. The globe still uses shared shaders, terrain sampling for drainage, and resource paint rendering for converted worlds. The standalone graphics test still loads the legacy renderer. Large maps incur initial validation and worker rasterization costs. Detailed performance varies by browser and hardware.

Next, establish versioned deposit queries, then construction and inventory transactions. Add workforce allocation and production only after conservation and save migrations have tests. Benchmark before moving the engine to a dedicated worker. AI nations, growth, logistics, diplomacy, war and victory conditions remain outside this release.
