# Linking to the World Catalogue

A dotted underline means a term has a Catalogue entry. Hover or focus to read a short preview; click, tap, or press Enter to open the full entry. Escape dismisses the preview. Map filter checkboxes still turn layers on or off; the term opens the reference instead.

Use a canonical definition ID, not the display text:

```js
import {catalogueLink} from '../game-ui/catalogue.js';

row.append(catalogueLink('copper', null, 'natural'));
row.append(catalogueLink('copper-ore', 'Copper ore', 'good'));
row.append(catalogueLink('route-surveying', null, 'knowledge'));
```

The supported entry types are `good`, `natural`, `place`, `knowledge`, `recipe` and `scenario`. Omit the label to use the Catalogue name. Prefer an explicit type at call sites that know it. Unrecognized IDs render as plain text. Don't turn arbitrary strings, player names, or imported map goods into links just because they match an ID.

For a custom icon or row layout, use a native button and call `bindCatalogueReference(button, id, type)`. Mark only the visible reference phrase with `catalogue-term`. Keep an independent button for placement and an independent checkbox for settings or overlays. Previews come from the Catalogue definition or its short generated summary; pass actual data or authored descriptions in definitions instead of duplicating tooltip copy at call sites.
