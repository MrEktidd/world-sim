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

## The Living World (0.4.36)

Use Map Layers at local zoom. Turn on Active supply crews or select Show trail. Smooth crew movement blends successive observations of the same leg along the saved spherical path. This can lag by one observation. Leg changes and unload blocks snap into place. The return arrow is amber for recalls. Pausing dispatch lets an existing trip continue under the usual rules. Pausing the clock, requesting reduced motion or selecting performance quality shows the committed position. No foreign journey is projected.

Dashed ochre tracks and solid pale graded roads follow saved domestic corridors even without a crew. Traffic and funded work can both establish a track. Their identical established level has one appearance. Road drawing stops at 128 visible corridors. Very dense maps may omit some roads.

With settlements and labels enabled, roofs indicate completed housing bands. Village lanes widen at 120 residents and a completed council hall adds a gabled roof. Charter tints are wheat for agriculture, clay for industry, blue for learning and brown for frontier. The clusters are decorative. They do not measure lots or count structures.

Fields require visible worksites. Brown fallow soil becomes planted rows, green growth and golden harvest. Rows are a small ornament clipped to the farm region, limited to 48 visible centres. Plan outlines are dashed, queued outlines dotted and building frames solid amber. Completed sites use the normal marker. No ambient industry effects were added.

### Validation notes

Day 720 fixtures from main bd3bad0 were restored and run through day 810 on both revisions. The resulting JSON matched byte for byte for each rival count. A separate sequential replay measured the following means. Earlier runs under simultaneous browser load varied substantially, so these samples cannot establish a speedup or parity.

| Rivals | Main ms/day | Draft ms/day | Main / draft frame p95 ms | Main / draft pointer p95 ms | Main / draft canvas clears |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10 | 53.16 | 52.28 | 16.7 / 16.8 | 15.7 / 15.9 | 0 / 0 |
| 30 | 120.99 | 103.99 | 16.7 / 16.8 | 16.8 / 15.8 | 0 / 0 |

The Chromium timing sample used the domestic overlays alone at 960 × 540 over a static capital view with 17 camera offsets, 60 measured frames and 30 subsequent pointer events. No eligible trips or roads crossed these views. This checks idle overhead only. An earlier draft cleared the empty road canvas 17 times. The renderer now defers clearing until a visible segment is found. Active traffic, full terrain input latency and very dense cities still need profiling on a representative desktop. Close and wider browser canvas fixtures exercised the four farm stages, charter colours, road levels and a carrier. Automated tests cover phase transitions, date line interpolation, idle roads, ownership and crop invalidation.

### Council polish pass

Nearby supply crews default on at local scale and their toggle persists with the campaign. The geographic entities and Living World controls are separate, with a compact key. Ambient details yield to non-Satellite and economic/governance atlas views; explicit tracked routes remain usable.

Route interpolation uses the same trail, dispatch and phase, resumes from the last rendered point on rapid observations, snaps on speed changes or pause, and redraws at no more than 15 Hz during cosmetic movement. Established tracks are indexed by owned endpoints and seam-aware geographic path chunks. The overlay examines at most 4,096 candidate chunks and projects at most 4,096 segments per update, draws at most 128 actual roads and does not redraw unchanged traffic-only levels. A route trace is not suppressed just because an unrelated road is present.

Settlement silhouettes distinguish encampments, villages, towns and cities at equal housing and preserve the bounded housing tier. Regional field patterns fit the projected farm footprint rather than a fixed 216-pixel square. These remain ornaments and are not surveyed construction or crop acreage.

Added regression tests for identical paths across campaigns, geographic culling and traffic-only update stability, interrupted motion, dispatch/trail changes, speed/resize, rank silhouettes and saved nearby-crew preference. No changes to simulation, route durations or the save schema version.

### Natural supply trails

New domestic cargo routes first find a valid terrain-weighted land corridor, then run a bounded local refinement. The refinement tests longer direct arcs and small alternate bends across actual land cells, accepts them only when distance and travel effort do not increase (within numerical precision), and retains existing bends where a shortcut would cross water, unsuitable terrain or an invalid ford. Reciprocal routes use canonical geometry, and route previews and authorization share the same path selector. Existing trips and already-established roads are preserved, including corridors whose previous cargo route was removed.

Road construction checks all sampled route districts, not just its now-sparser waypoints, so simplified geometry does not bypass foreign-territory restrictions. Existing international, military, immigration and worksite search callers retain their original routing behavior. Refinement uses an explicit bounded sample/attempt allowance at route survey time, not a new daily simulation pass. Tracks have darker earthy shoulders and a fine worn surface, with rounded joins; graded roads are wider and continuous.
