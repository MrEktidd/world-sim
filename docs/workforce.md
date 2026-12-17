# Workforce accounting

A facility has one crew in `state.assignments`. A supply route owns its crew on the route record and draws workers from its origin. `workforceSummary` combines the settlement assignment and transport indexes. Free workers equal eligible workers minus assignments, floored at zero. Committed workers are the active subset of route crews. If eligibility falls below that subset, the difference is reported locally. National totals sum these local results.

`workforceReport` projects local jobs into `labourCategories` using each geographic definition’s `labourCategory` for the inspector. Worksite hauling shares crew hours and never adds a logistics job. Construction uses the planned site's id until completion. The existing completion rule caps staffing at operating capacity, releasing excess workers or the entire crew for an unstaffed building. Empty categories stay hidden.

Use `command` for assignment changes. A transfer validates both endpoints against the current snapshot and publishes only the final state. `reconcileLabour` moves the proportional share of hours already spent, including through idle routes. Only an idle route can be resized manually. `reconcilePopulationStaffing` preserves trips while people survive and applies food protection before retention. Equal retention preserves the previous deterministic ordering. A missing retention field means normal. Route dispatch still reads its own priority.

## Research in 0.3.8

Give the project a real workplace id, owner, settlement and staffing limits recognized by `workplace` and the economic index. Register its definition under `research` and include it in ordinary job reconciliation. Assign researchers with the same commands as builders. Persist effort on the project and read headcount from its assignment.

At the daily work step, use `labourForDay`, `budgetFor` and `spend` from extraction with that workplace and settlement. Accrue only the hours actually spent and pass the updated ledger through the remaining daily work. Release the assignment on completion or cancellation through the same reconciliation path. A paused project must explicitly retain or release its crew. No separate labour balance is needed. The current research timer is unchanged in 0.3.73.
