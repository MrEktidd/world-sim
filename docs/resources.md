# Resource architecture · Alpha 0.3.35

## Catalogue and generation

The registry assigns stable IDs to geological deposits, species, products, and recipes. Definitions live in `src/resources` and accept versioned code-defined packs. Components describe habitat, reference density, physical traits, recoverable fractions, and inventory precision. Runtime pack installation remains future work.

Geology and ecosystems have independent profiles, category abundance adjustments, overrides, and distribution seeds. Each setup stage can randomize its own shared defaults or every resource individually, or reroll its distribution. Category randomization, selected-resource rerolls, and stage reset are available under Advanced resource controls.

Imported geography and versioned generation rules reproduce the initial distribution. The version 2 ecosystem profile uses imported temperature when available, biome and latitude proxies, regional noise, and habitat preferences. Rivers use imported centerlines and estimated widths based on discharge. Coastal habitat checks for land within 50 km in cardinal directions. Version 1 ecosystems retain their previous behavior when opened.

## Queries, stocks, and quantities

`ResourceQuery.point` evaluates procedural geology and biology at geographic coordinates. `ResourceQuery.within` integrates a spherical catchment in kilometres. It increases sampling density within 2 km and samples narrow lakes independently. Local river estimates clip the river strip to the catchment and use the intersected width and length. `overArea` accepts weighted geographic area samples and can apply sparse stock changes with a membership predicate. Settlement surveys default to 50 km. National reports distinguish territorial estimates from accessible waters near the capital.

A point query returns procedural potential, current abundance, suitability, carrying capacity, and extractable density. Area queries integrate quantity, carrying capacity, geological reserve where applicable, and extractable quantity. Geological reserve is the remaining total stock. Extractable quantity uses the resource’s implemented method to count its remaining surface layer, wild stock, or renewable yield. Deposits such as copper report their geological reserve even before a method can extract them. Carrying capacity describes the original habitat or deposit potential. Forest models estimate cubic metres, plant and aquatic models estimate kilograms, wildlife models estimate headcount, and geological models estimate tonnes from concentration. Reference densities and recoverable fractions are provisional.

Use `stockAt(point, resourceId)` to obtain the shared reserve ID and its spherical area. New campaigns retain the 250 m setting for sampling worksite geography and use approximately 1 km pools for natural resources with implemented harvests. Longitude widths adjust by latitude. Existing campaigns retain their stock grid. Overlapping catchments reference the same stock. `set-resource-stock` records a remaining fraction on the resource's configured grid. Sparse adjustments persist in simulation state. Renewable products use separate yield entries, leaving the natural stock available to support future harvests. Legacy physical tiles take precedence over overlapping 0.001-degree records for that resource. [Economic Foundations stock model](economic-foundations.md)

The map uses 1024 × 512 procedural fields for the land, lake, and ocean layers. Resource fields are refreshed by effective generation rules. Thin river lines and lake markers use point queries and blend selected species using the same color weighting as raster layers. These markers can reflect local stocks. Coarse raster overlays show procedural potential. Survey estimates remain approximate for small patches, coastlines, and partial tile intersections. Direct river clipping uses a local planar approximation. Estuary salinity and migration are outside the current model.

Report caches track authoritative simulation stocks, capital catchments, geography, generation settings, and territorial ownership. A stock adjustment can refresh a report without rebuilding its procedural coverage fields. The worker retains potential summaries for up to four territories.

## Inventory and persistence

Simulation format 2 structurally validates mutable inventories and campaign references. It serializes quantities as decimal numbers in catalogue units, including records from Alpha 0.3.01. Convert through `quantityTicks` or use `addQuantity` for deterministic arithmetic with safe integers. Kilograms, litres, and cubic metres support three fractional digits by default. Tonnes support six, giving gram-level increments. Tools, livestock, boards, and other countable goods use whole units. The catalogue can override precision through `components.measurement.precision`. Validation and display share the same rules. Quantities and sparse stock adjustments are part of the campaign save and `.world` archive.

Run `npm test` for deterministic fixtures and save tests, `npm run test:browser` for browser regressions, and `node scripts/benchmark-ecosystem.mjs` for the 52-field synthetic world and catchment benchmark.
