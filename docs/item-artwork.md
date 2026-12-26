# 0.4.23 · A World Illustrated

The complete item artwork pass introduces **162 individually authored 32×32 transparent RGBA PNGs**: 53 food and seafood goods, 87 other physical goods (including six previously SVG-only equipment/industrial goods), and 22 distinct living tree/wildlife species. Twenty-four appropriate pre-existing PNG files remain in use, including the newly assigned existing woven cloth image. All 164 current storable goods resolve to distinct 32×32 images, never a glyph or an icon shared by another physical good. Retired aliases remain excluded.

Natural deposits, plants, and aquatic species have 55 deliberate same-subject aliases to their corresponding raw/harvested good art. A living tree or land animal instead has its own distinct sprite (not a timber bundle, meat or hide). All 77 active natural entries thus have actual art. All 30 geographic definitions and the separate capital marker now have dedicated ivory SVG art: 17 original additions complement the 14 original credited Game-icons assets. Roads retain their ordinary line representation on the map; their new SVG is for the Catalogue. Existing sidebar and gamebar symbolic icons are unchanged.

## Extending the icon library

New pixel assets live in `assets/icons/items/`, using exact catalogue IDs. Register the ID in `src/definitions/item-art.js`; the shared content resolver and offline precache both use that manifest. If a new natural source truly depicts the same thing as an existing physical good, add its deliberate alias; don't alias unrelated goods merely because they share a category. Authored pixel art takes precedence over legacy generic/industry assets for registered IDs only. Unknown future definitions retain the existing fallback behavior. Source material art and the old SVG item files are retained; no simulation fingerprints or save format versions change.

The art is intentionally compact: hard native pixel edges, transparent padding, dark outlines, natural item-specific palettes, directional highlights, rich pixel clusters. Species, cut forms, textures and silhouettes are individually composed and reviewed enlarged and at actual size; the contact sheets are assembled from finalized separate files, never the source of the assets. Preserve this style.

Original map SVGs live with the credited legacy art in `assets/icons/map-nodes/`; add the manifest entry and offline precache path. New original symbols are explicitly distinguished from existing third-party credits. Keep the ivory vector marker language distinct from inventory pixel art.

## Verification

Tests enumerate the actual live resource registry, require every storable good to resolve a unique existing 32×32 PNG cached offline, and permit only explicit same-subject natural-resource aliases. Check each original PNG is native RGBA, every geographic definition resolves a unique offline SVG, and original credits remain valid. Browser smoke tests confirm fully loaded, unique images for the complete throwaway stockpile, decoded Catalogue natural/source and place art, and existing missing-image fallback behavior. All images reviewed at native and enlarged size. No campaign data changes.
