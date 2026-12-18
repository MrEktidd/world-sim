# Workforce accounting

A facility has one crew in `state.assignments`. A supply route owns its crew on the route record and draws workers from its origin. `workforceSummary` combines the settlement assignment and transport indexes. Free workers equal eligible workers minus assignments, floored at zero. Committed workers are the active subset of route crews. If eligibility falls below that subset, the difference is reported locally. National totals sum these local results.

`workforceReport` projects local jobs into `labourCategories` using each geographic definition’s `labourCategory` for the inspector. Worksite hauling shares crew hours and never adds a logistics job. Construction uses the planned site's id until completion. The existing completion rule caps staffing at operating capacity, releasing excess workers or the entire crew for an unstaffed building. Empty categories stay hidden.

Use `command` for assignment changes. A transfer validates both endpoints against the current snapshot and publishes only the final state. `reconcileLabour` moves the proportional share of hours already spent, including through idle routes. Only an idle route can be resized manually. `reconcilePopulationStaffing` preserves trips while people survive and applies food protection before retention. Equal retention preserves the previous deterministic ordering. A missing retention field means normal. Route dispatch still reads its own priority.

## Research in 0.3.8

The economic index exposes an active project as a settlement job with the id returned by `researchId(owner)`. The jobs index combines physical facilities and projects. The physical bySettlement list excludes research so a project cannot appear as a building or provide storage. A project accepts up to eight workers. Use the ordinary assignment, transfer and retention commands. The same food safeguards and staffing cuts apply to researchers.

Starting or resuming assigns one free worker when available. Switching releases the old crew and starts unstaffed. Pause, cancellation and completion also release the crew through `reconcileLabour`. Spent hours follow transfers and the unassigned pool. All accumulated RP and XP stay with the technology. [Daily ordering and save format](research.md)
