# Along the Trail (0.3.842)

The goal is to make supply crews visible without implying that cargo has been delivered early or rendering one marker per worker.

- **Follow one route:** pick **Show trail** on a Logistics or settlement Supply card. The route highlights and the crew appears when it has an active trip. Clear it in Map Layers or select another place.
- **See nearby activity:** optionally turn on **Active supply crews** in Map Layers. Nearby crews are shown at local zoom; overlapping markers are culled, with the selected crew taking priority. The layer is off by default and does not change campaign data.
- **Separate arrival from delivery:** an exclamation mark denotes a crew still waiting to unload at the destination (or at home following a recall). The Logistics card shows the reason and cargo still aboard. Empty returning crews are distinct from loaded outbound or recalled crews in the report.

## Data and rendering

Only committed route trips produce markers. Position is an estimate from the leg's remaining work hours along the saved trail, not a second simulation or a claim that each terrain segment takes equal time. Recall reverses that progress; blocked markers anchor at their actual endpoint. Positions do not advance while paused. Report text and labels carry the same meaning without relying on motion or color.

The projection caches trail geometry and immutable route records. Selected-only mode avoids projecting unrelated routes; an independent non-interactive canvas does not request world redraws and skips unchanged frames. The nearby overview filters by scale and viewport, declutters close markers, and draws at most 64. The display cap doesn't limit routes or affect the simulation.

The icon definition is separate from trip state so later transport modes can supply their own marker when a real mode exists. No carts, wagons, worksite crew positions or synthetic relocation journeys in this pass. Instant founding and worksite crew-hour budgets do not currently model a moving party. No save migration, new hauling rules, or runtime dependency.

## Checks

- Trail position, date-line crossing, overload-free single marker, exact blocked endpoints, reverse progress, privacy filtering and render cache.
- Browser supply campaign: select, clear, reselect, toggle nearby crews, save/reopen outbound, unload and return.
- Offline shell includes the renderer, data projection and credited SVG.
