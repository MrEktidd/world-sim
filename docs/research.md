# The Pursuit of Knowledge

## Playing

Select Research after founding. It fills the map workspace temporarily; leaving it restores the map docks. The active project stays above the tree while you browse. On wide screens the selected technology sits in the right-hand dossier, with its rewards, requirements and actions. Narrow screens stack the dossier and diagram. Hover or focus a node for costs, blockers, estimated research time and ways to gain practical XP. Search includes the names of what technologies unlock.

Use Tree or List, and drag empty diagram space to pan. Fit frames smaller branches; it stops shrinking once the cards would become hard to read. Locate centers the selected card. Filters hide non-matching cards without moving them. Path isolates a technology, its prerequisites and direct successors across categories. Dashed connectors indicate alternative prerequisites; the dossier states how many must be met. A check mark means the prerequisite is already known.

Each nation supports one project. Choose a supporting settlement and one to eight researchers before starting or switching. Knowledge belongs to the nation, but the crew uses that settlement’s workforce. The planner shows the projected campaign date and free workers left, and links to the settlement’s Workforce panel when short. It never reassigns other jobs automatically. A researcher normally produces eight RP per full workday. Increase or reduce staffing in the inspector or use the settlement Workforce tab to transfer staff and choose retention. Pause, switch or cancel without losing invested RP or XP. Pausing frees the crew; resuming tries to restore that crew size using only available workers. When switching, choose whether the new project should carry the current crew or start unstaffed. Idle projects and spare hours generate no banked credit. Estimated dates assume the listed staffing and productivity continue. XP estimates extrapolate the last day of activity, so an intermittent harvest can leave no estimate.

Researching Cultivation permits a farm and a single claim of four kilograms of starter barley at the capital. The player must still place, sow and staff the farm. Field notes needs 360 XP from productive planting or harvest work. Seasonal rounds can be gained with 1,800 RP or 3,000 gathering XP. Each path finishes independently.

## Daily order and integrity

1. Extraction and farming aggregate productive hours by owner and source while performing work. Hauling, storage blocks, idle crews, growing crops and zero-hour work contribute no hours. The log also supports output quantities, successful production activities and explicit milestone events.
2. Transport arrivals, repeat sowing, meals and facility work run in the existing order. Research takes the remaining individual crew and settlement budgets using the same daily ledger. Only the hours needed to finish are spent.
3. Evaluate the active project and technologies reached by today's evidence against the same pre-award knowledge. A prerequisite completed today permits progress tomorrow. Material requirements check unreserved capital stock and infrastructure requirements check established facilities. These checks do not consume supplies.
4. Combine weighted daily evidence across sites before applying the soft cap. For weighted evidence A and scale S, XP equals S × ln(1 + A / S). Splitting a workforce across sites provides no advantage. Cap both paths at their own cost. RP wins a same-day tie for Chronicle wording. Record one completion, award at most one supply claim and release any matching crew, including a paused project's slot.
5. Month-end population reconciliation, dispatch and food outlook follow. Unlocks are visible immediately to subsequent commands. Production and research modifiers apply on the next workday. Bonuses add to base productivity and are derived from unique known IDs, so loading a save cannot compound them.

Simulation version 15 keeps each nation's project, per-technology progress, previous daily rates and unclaimed rewards under research. Crews live only in assignments. Restoring a pre-15 timer gives eight RP per elapsed day and keeps pause state, with no automatic staffing or replayed awards. Existing fishing sites keep their inherited operating requirement.

## Content and extension

Edit `src/definitions/technologies.js`. The graph compiler builds reverse dependencies, topological order, recipe requirements and an event index. Categories drive navigation and diagram filters. Nodes can include icon and era metadata. Supply rp, xp or both. Conditions default to all. Use any or atLeast with minimum for alternatives. A practical path requires a positive scale and weighted sources such as hours:farm. Sources are additive. Milestone producers must emit only on the transition. The current playable content uses productive hours.

Place unlocks generate geographic requirements. Recipes name site families whose operating knowledge comes from the registry. Plans describe future connections only. Productivity targets are restricted to implemented handlers. Add validation, a simulation consumer, inspector text and tests before adding new effect types. Policies and institution mechanics have no handlers in this release.

Run `npm run benchmark:research -- --verify` for the first-year pacing matrix (0, 2, 3, 5 and 8 researchers across three starts, and a dedicated Seasonal Rounds rush). At full productivity, Fishing Methods takes 60–100 days with 3–5 workers, and Cultivation takes 190–317 days before planting. These times depend on staffing, not on a minimum calendar delay.

Use `npm run benchmark:food -- --knowledge none` for a baseline without optional productivity technologies, or `--knowledge all` to include them from the start. Both freeze discoveries during the benchmark, and fishing cases retain placement access.

Run npm test and the browser cultivation suite described in [testing](testing.md). The research tests include a 10,000-node chain. The world and logistics benchmarks exercise large settlement and workforce indexes. Large diagrams mount only nodes and connectors near the viewport. The list remains available for linear browsing and keyboard access.

## Capability unlocks

A learned technology can grant a registered capability by ID. A page lists the capabilities it requires, and the same availability result controls the rail, submenus, direct navigation and search. Unimplemented preview pages do not appear in campaign navigation. The report renderer checks the capability independently. Capabilities derive from national knowledge; they are not separate save flags. Several technologies can grant the same capability without overwriting one another. Future simulation commands for new features should check the same capability, rather than rely on page visibility.

Record Keeping is a deliberate RP project. It unlocks **Population → Settlement trends** and exposes up to twelve months of existing records, even those collected before research finished. A settlement missing a monthly record is not counted as having zero people. The report distinguishes natural and hunger deaths; its births-minus-deaths figure excludes population transfers.
