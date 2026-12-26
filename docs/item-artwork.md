# Item artwork overhaul (draft)

The first batch introduces 53 individually authored 32×32 transparent RGBA PNGs, covering all current Food and Seafood goods (excluding retired inventory aliases). Each has its own canonical catalogue ID; the generic Food/provisions good remains covered. Other existing artwork, gear icons, map markers, sidebar icons and fallback glyphs remain intact.

New assets live in `assets/icons/items/` and use exact catalogue IDs. Add a PNG and register its ID in `src/definitions/item-art.js`; the shared content resolver and offline file list then use it without changing simulation definitions or individual UI views. Authored artwork takes precedence over older generic/industry assets for registered IDs only.

The art is intentionally compact, with hard pixel edges, transparent padding, dark outlines, natural item-specific palettes and directional highlights. Review each icon independently, enlarged and at native size. Do not generate a sheet and slice it into assets or create identical recolours where distinct silhouettes can communicate identity.

No release version bump until the icon overhaul's intended scope is ready for review and merger.
