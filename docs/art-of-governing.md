# The Art of Governing

World Sim 0.4.33 makes governing a civilization easier to understand and operate. It preserves the existing simulation, costs, settlement charters, regional programs and seat authority introduced in earlier releases. Simulation archives remain format 27.

## Guide

- **Government → Council** gives the national overview and links to current decisions. **Development** separates earned, current and locked national stages, shows the existing achievement paths and explains the next capabilities.
- **Institutions** presents the actual construction, staffing and authority behind civic offices. **Programs** separates Food Security, Industrial Development, Public Works and shared housing investment from basic institutional requirements.
- **Settlements** shows a compact roster. Select or search for a town to see its existing rank, local policies, charter and regional seat options. The seat preview identifies a real eligible capital route and its exact blockers.
- **Territory → Frontier** shows capacity and claim costs, with filters for the districts the player can review. Existing claims and claim requirements are unchanged.
- The Government gamebar opens Council. Its interactive detail contains actual program/seat state and links to the related pages and research catalogue. Choose one of the stage, districts or programs headline modes; the choice is stored per project and nation. The narrow screen tooltip is scrollable.

## Actual outcomes, not just permissions

Approved programs display their present reserve, workshop and public-works commitments. Operating, covered, fulfilled, blocked, missing, manually detached, waiting and paused work are distinguished from the mere fact of national authorization. The display derives from existing inventories, assignments, construction progress, orders and routes; it does not invent successful cargo, production or finished buildings.

Program configuration remains an explicit preview and approval. A change to relevant conditions invalidates the previous quote. Local delegation drafts keep user edits through live updates, explain lost authority and require a fresh review if another command changed the policy.

## Governance atlas

Open **Atlas → Layer → Governance** over any underlying world map style. The atlas displays owned chartered settlements, actual civic institutions and regional seats, with real operating or suspended states and eligible seat opportunities. Teal indicates operational status; coral indicates blocked or suspended authority; gold identifies an available seat and violet a chartered settlement.

Authorized supply links follow their persisted transport trails. Dashed links indicate a paused or blocked link, not invented or schematic geometry. Hover a visible marker for its actual status, click to locate it, or use the list to locate a civic site or inspect its precise supply route. Resource and economic layers remain available and the overlay can be turned off. The civic view does not disclose unknown rival government, create regional borders or reveal fictitious links.

## Verification

The implementation uses presentation-only projections and existing simulation commands. It introduces no new simulation tick, economy rules or save-format change. Focused Node tests check real seat and route status, government headline preference, program operating state, delegation draft safety, and opt-in atlas click precedence. Browser suites import actual campaign archives and exercise program preview, regional-seat activation, Government gamebar nested catalogue interaction, narrow layout and atlas route navigation. The focused delegation browser mounts the actual economy form and engine without requiring a globe.

Run npm test and the browser validation suites described in the workflow. The Government gamebar, regional seat and regional program runs capture previews as regression evidence.
