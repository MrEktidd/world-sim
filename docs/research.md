# The Pursuit of Knowledge

## Playing

Select Research after founding. The overview shows current staffing, recent discoveries, practical progress and category totals. Totals exclude planned entries. Use the tree or list to select any technology, including future plans. Drag the background to pan, use the zoom buttons, or follow prerequisite and successor links. A check mark means the nation already knows a prerequisite.

Each nation supports one project. Choose the supporting settlement before starting. A researcher normally produces eight RP per full workday. Increase or reduce staffing in the inspector or use the settlement Workforce tab to transfer staff and choose retention. A paused project keeps its progress. Cancelling clears the slot. Switching clears staffing. Idle projects and spare hours generate no banked credit. Estimated dates assume the current staffing and productivity continue. XP estimates extrapolate the last day of activity, so an intermittent harvest can leave no estimate.

Researching Cultivation permits a farm and a single claim of four kilograms of starter barley at the capital. The player must still place, sow and staff the farm. Field notes needs seven XP from productive planting or harvest work. Seasonal rounds can be gained with 120 RP or 320 gathering XP. Each path finishes independently.

## Daily order and integrity

1. Extraction and farming aggregate productive hours by owner and source while performing work. Hauling, storage blocks, idle crews, growing crops and zero-hour work contribute no hours. The log also supports output quantities, successful production activities and explicit milestone events.
2. Transport arrivals, repeat sowing, meals and facility work run in the existing order. Research takes the remaining individual crew and settlement budgets using the same daily ledger. Only the hours needed to finish are spent.
3. Evaluate the active project and technologies reached by today's evidence against the same pre-award knowledge. A prerequisite completed today permits progress tomorrow. Material requirements check unreserved capital stock and infrastructure requirements check established facilities. These checks do not consume supplies.
4. Combine weighted daily evidence across sites before applying the soft cap. For weighted evidence A and scale S, XP equals S × ln(1 + A / S). Splitting a workforce across sites provides no advantage. Cap both paths at their own cost. RP wins a same-day tie for Chronicle wording. Record one completion, award at most one supply claim and release any matching crew, including a paused project's slot.
5. Month-end population reconciliation, dispatch and food outlook follow. Unlocks are visible immediately to subsequent commands. Production and research modifiers apply on the next workday. Bonuses add to base productivity and are derived from unique known IDs, so loading a save cannot compound them.

Simulation version 15 keeps each nation's project, per-technology progress, previous daily rates and unclaimed rewards under research. Crews live only in assignments. Restoring a pre-15 timer gives eight RP per elapsed day and keeps pause state, with no automatic staffing or replayed awards. Existing fishing sites keep their inherited operating requirement.

## Content and extension

Edit `src/definitions/technologies.js`. The graph compiler builds reverse dependencies, topological order, recipe requirements and an event index. Categories drive both navigation and overview counts. Nodes can include icon and era metadata. Supply rp, xp or both. Conditions default to all. Use any or atLeast with minimum for alternatives. A practical path requires a positive scale and weighted sources such as hours:farm. Sources are additive. Milestone producers must emit only on the transition. The current playable content uses productive hours.

Place unlocks generate geographic requirements. Recipes name site families whose operating knowledge comes from the registry. Plans describe future connections only. Productivity targets are restricted to implemented handlers. Add validation, a simulation consumer, inspector text and tests before adding new effect types. Policies, institution mechanics and report gates have no handlers in this release.

Run npm test and the browser cultivation suite described in [testing](testing.md). The research tests include a 10,000-node chain. The world and logistics benchmarks exercise large settlement and workforce indexes. The full graph is rendered when visible, so very large content packs may need viewport virtualization.
