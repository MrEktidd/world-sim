# Resource architecture · Alpha 0.3.0

## Definitions and extension

`src/resources/registry.js` builds a version 1 catalogue from the geology, species and goods modules. The registry keys definitions and recipes separately by permanent lowercase IDs. Keep published IDs stable. Names and descriptions may change independently. Ingredients, quantities, byproducts and inventory balances reference IDs. Dawn retains its original four starting balances, including the historical timber stock. Domestic stock and products have no native ranges.

For an existing biological group, add a tuple in `species.js` with ID, temperature optimum in Celsius, moisture from 0 to 1 and optional reference density. For a separate pack, pass a further object to `createRegistry` at the shared registry entry point. For example,

```js
const pack = {
 version: 1,
 resources: [{
  id: 'hazel', name: 'Hazel', kind: 'wild', group: 'Trees',
  unit: '% cover', tags: ['timber'], color: '#bcaa62',
  components: {
   habitat: {medium: 'land', temperature: 13, moisture: 0.65, forestAffinity: 0.4},
   capacity: 100, growth: {maturityYears: 8}
  }
 }]
};
```

Optional components are preserved by the registry and ignored by systems that do not consume them. The wild sampler reads habitat and capacity. Recipe inputs and outputs are positive quantities keyed by definition ID. The mill recipe yields flour and bran, and baking has multiple inputs. No production or seasonal simulation runs. This release supports code-defined packs. A runtime pack manager and embedded pack files remain future work.

## Spatial model

The resource field API retains the geological generator. Biological generation uses a seeded planet-wide species selection and two scales of spherical noise. Native ranges cross the longitude seam. Isolation is statistical, without an explicit migration model or continent graph. The sampler uses imported temperature when present, otherwise latitude and terrain height. Biome proxies vegetation and moisture, with a river bonus. Inland water includes generated lakes. River lines on land affect moisture only. Salmon use freshwater habitat in this version.

Suitability scales a species reference density to a local carrying capacity. The regional distribution and abundance controls determine the occupied fraction. Vegetation uses percentage cover, wildlife uses animals per square kilometre, and aquatic biomass uses kilograms per square kilometre. All densities are illustrative estimates. Individual organisms are never allocated.

The map requests byte fields at 1024 × 512 in a worker. Each texel represents current density relative to the species reference density. Three texture bands separate land, lake and ocean. The inspector samples geographic coordinates directly, so tiny lakes and narrow habitats can be present below the map resolution. Settlement peaks use a 3 × 3 sample around the centre at 0.35 degree intervals. Nation summaries use the existing area-weighted territorial land mask and exclude unowned waters.

## Persistence and validation

Campaigns store source geography, lake features and versioned generation rules. The archive entry is `resources/generation.json`. Ecosystem version 1 records species IDs, global and category factors, diversity, isolation, guarantee and per-ID offsets. Unknown extension fields round-trip with the rules. Fields are reproducible views and are never written back on opening. Keep the version 1 catalogue parameters and generator behavior available when adding a later version. Founded legacy campaigns without the ecosystem property retain the original fish and timber behavior.

Run `npm test` and the repository browser suite. Run `node scripts/benchmark-ecosystem.mjs` to generate all 52 species against a synthetic 4096 × 2048 source raster. This measures sequential generation and field sizes, excluding rendering, world import and lake construction.
