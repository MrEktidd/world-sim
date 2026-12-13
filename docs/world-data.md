> Historical WorldBuilder reference. For the current campaign workflow and save model, see [World Sim](simulation.md).

# World data in Alpha 0.1.85

## Authoring civilizations

Use **Civilization import options** in the project library to choose which Azgaar systems become active. The uninhabited preset starts with zero imported population and unassigned civilization layers. The full source stays in the project. **Make uninhabited copy** in the library retains the foundation, articles, places, physical edits, and history. It clears the copied civilization entities, territorial overrides, and settlements. Links to those entities remain visible as unresolved references. The original project and its checkpoints remain available.

Create nations, cultures, religions, and provinces from World Data or the globe's **Civilization** menu. A nation can have a capital without claiming land. Capital assignment changes settlement allegiance. Painting changes territorial ownership. A settlement on land claimed by a different nation can show both affiliations in its inspector.

The **Territory editor** has single-cell and angular brushes for nations, cultures, religions, provinces, and rural population. Assigning a cell with an existing owner transfers that cell. Erase clears the assignment. Restore removes the authored patch and shows the active project's baseline, which may be unassigned on an uninhabited world. Drafts are previewed on the globe and can be cleared. Apply saves the whole draft as one edit in Studio undo history. Use Alt-drag to orbit while painting.

## Persistence and resolved geography

Studio module 4 adds three fields to the existing archive and IndexedDB records. The civilization registry stores authored entities and imported metadata overrides. Territory changes store sparse patches keyed by stable source cell ID. An optional mask selects active imported systems. Older archives and project records open with empty additions. The IndexedDB schema version advances to 4 and the portable container stays at format 1.

The resolver indexes nation membership and invalidates reports for affected nations and their neighbors. It computes area and composition from the edited cell polygons and adjacency. The political worker derives borders from shared polygon edges and builds the ownership raster used for resource reports. A culture or religion edit leaves the political ownership raster intact. Calculated national population uses the active rural total and affiliated settlement population. An unknown component yields an unknown total. Cells GeoJSON exposes its combined source population for inspection and density visualization, but that value cannot provide an independent rural subtotal. Add a rural density or set a manual national population in those worlds.

GeoJSON imports preserve polygon holes. Source-backed caches from earlier versions rebuild on first open to apply the fix. Source refreshes preserve painted cells when their source IDs and polygons match. Import changes to painted geometry as a separate project. GeoJSON sources that omit cell adjacency can still be painted, with adjacency-based statistics limited to the information available in the source.

## Optional Azgaar layers

The import worker classifies FeatureCollections by geometry and properties. A route is a LineString with a route group, while river exports carry hydrology fields. A zone includes cell IDs or zone styling and may contain disconnected polygons or holes. A marker uses its Point coordinates instead of the original map's pixel coordinates. External markup stays inert. Layer validation rejects malformed geometry, duplicate IDs, mismatched files and mixed collections before writing.

The optional `edits.layers` row contains the original files. Existing projects default to an empty row. The worker builds the runtime `mapLayers` records on load. These are separate from the shared terrain cache. Portable archives list file names in `layerNames` and store the original bytes at fixed paths under `sources/`. The archive size estimate includes these entries. Layer changes go through the project revision check, and checkpoints and duplicates retain their own file selections.

The entity keys are `route:<id>`, `poi:<id>` and `zone:<id>`. IDs can start at zero. Imported geography enriches a matching Full JSON route and keeps the catalog name if the external name is missing. Marker and zone keys cannot collide with authored `marker:` and `region:` keys. Name and note overrides remain in Studio. File replacement assumes stable IDs within the same map.

The overlay uses spherical bounds and the atlas viewport radius to reject distant features. It caches sampled paths, prioritizes links by projected length and group, and spaces visible markers in screen coordinates. The 3D camera adaptively subdivides nearby paths. Hit testing uses drawn segments, visible symbols and even-odd zone fills. The local terrain projection follows the same height approximation as Studio pins, so relief can appear in front of a path without hiding it. No changes to the terrain materials or mesh are required.

Run `node tests/map-layers.test.js` for the geometry, resolution and archive tests. The browser suite adds import, picking, reimport, checkpoint and offline coverage using synthetic exports.

## Reproduce the large-world benchmark

Run `npm run benchmark:world` to build and import a deterministic, 300,000-cell synthetic Full JSON export, resolve 1,000 geographical picks, paint 5,000 cells, update a regional report, and build political and thematic display buffers. In one local run the 146.4 MiB source produced a 53.1 MiB typed cell cache. The sparse changes used 287 KiB of JSON. The worker import took 9.5 s, 1,000 picks took 8 ms, the 5,000-cell edit and report took 81 ms, and political plus thematic rasterization took 299 ms. These are CPU measurements on a single synthetic map.

Polygon selection, flood fill, imported flag artwork, mixed demographics, nested administration, and historical playback remain future work.

## 0.1.84 foundation

## Data model and source support

The project stores the original files as its foundation. The import worker derives a terrain raster and a versioned cell cache from those files. The raster continues to serve the atlas terrain pipeline. The cell cache exposes source IDs, shared vertices, polygon and adjacency offsets, source columns, and a spatial index. The application derives area on the reference sphere from source polygons. Changing the planet radius changes physical areas and density.

Full JSON contains packed cells and a separate climate grid, with the packed cell’s `g` field identifying its climate sample. Available columns include elevation, biome, feature and river IDs, rural population, settlement and cultural affiliations, area in source units, suitability, development, prosperity, markets, goods, and route links. Fields vary with the exporter version. An absent numeric column or value is unknown. Affiliation ID zero is unassigned where the exporter uses that convention. Some IDs, including feature IDs, can validly start at zero. Precipitation is displayed in Azgaar’s source scale. [Azgaar Full JSON exporter](https://github.com/Azgaar/Fantasy-Map-Generator/blob/master/src/services/io/export-json.ts)

Cells GeoJSON provides polygon geometry, optional neighbors, numeric affiliations, and exported population. Azgaar’s exported GeoJSON population already includes urban population. The importer retains the counts and numeric references even when the file lacks named records or population scaling metadata. Exported elevation keeps its source units in the cell inspector. [Azgaar GIS export](https://github.com/Azgaar/Fantasy-Map-Generator/blob/master/docs/wiki/GIS-data-export.md)

Rivers GeoJSON continues to provide editable river guides. A raster-only or bundled world can use settlement editing. Cell inspection and the cultural, religious, and density layers require source cells. A recovered raster with political ownership can also use the Political view.

## Resolved entities

`WorldEntities` registers imported, authored, and calculated entries. Existing IDs such as `state:7` and `burg:12` stay valid. New settlements use `burg:wb-<uuid>`. The registry exposes the original record, an authored overlay, resolved properties, related entity IDs, and article IDs. A generic entity can use a custom type, and additional structured types can be registered independently of the article model.

Settlement position and label placement are stored independently. An authored settlement’s allegiance changes its nation listing without changing ownership of the surrounding cells. Imported settlements are hidden by a reversible removal record. An authored settlement can also be restored with its original ID. A capital change across existing settlements is one undoable transaction. When restoring a removed capital to a nation that already has one, the existing capital keeps its assignment and the restore action reports that choice.

Imported national totals use Azgaar’s rural population multiplier and its separate urbanization multiplier. Authored national totals remain fixed. When a nation is configured to calculate its total, imported rural population is added to the resolved population of its affiliated settlements. An unknown component yields an unknown total. The density theme shows imported rural population for Full JSON and the exported combined population for Cells GeoJSON. Territory in this release reflects the imported source.

## Local storage and archives

The IndexedDB database opens at version 3 with the existing stores and records preserved. The Studio module uses version 3, adding settlement patches to the existing Studio metadata. Archives with older Studio versions are read and upgraded, including the existing migration for nested articles and embedded images. The archive format remains version 1. Original source files and authored modules travel in the archive. Source-based projects rebuild derived cell caches after import.

When opening an older source-backed project, the app derives the missing cell cache in a worker and attaches it to the existing terrain cache. If indexing fails, the project opens using the existing terrain cache with a status message. The cell cache is optional, versioned, and derived. Save, duplication, and checkpoints use the same transactional Studio edits as articles.

## Limits and validation

The analytical layers use a shared 2048 × 1024 derived cell raster, with a worker recoloring it when the theme or highlighted group changes. Cell picking uses polygon geometry independently of that display resolution. Cell boundaries use one canvas, a spatial query at close zoom, and a draw budget. The selected cell can be outlined at wider zooms. The existing orbital and terrain renderers handle their original views.

A synthetic 200,000-cell test exercises the shared-vertex cache, 1,000 lookups, and thematic raster creation. The cache uses about 22 MiB for that fixture, excluding the original file, JSON parsing, terrain textures, and browser overhead. A separate Chromium benchmark used a 142.6 MiB synthetic Full JSON file with 300,000 cells. The worker import took 4.9 s, compared with 3.9 s in 0.1.83. The cell cache occupied 53.1 MiB of typed arrays. The project and raster cache read took 0.47 s, compared with 0.20 s in 0.1.83. The run also measured 12.5 ms for 1,000 picks, 0.49 s to build the density raster, 3.8 ms for a settlement save transaction, and 6.3 s to produce a 19.2 MiB archive. These timings measure one synthetic workload and exclude terrain startup and GPU frame rates.

Cell geometry and source classification can vary with the exporter. There is no territory painting, development visualization, or calculation of new economic data in this release.
