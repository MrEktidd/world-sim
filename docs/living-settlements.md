# The Living Settlement (0.3.7)

Population advances on the existing campaign calendar. Public age cohorts are
whole-year integer counts used by eligibility, demand and age charts. The saved
population module subdivides each age into months so birthdays do not occur
all at once. Founding parties move those exact subdivisions alongside their
whole-year totals. People are never stored as individual simulation entities.

- **Every day:** Record the fraction of local meal demand actually unmet and
  accumulate or recover food pressure. A meal does not depend on food in a
  worksite, on the road, or reserved for another use.
- **At each month boundary:** Apply data-defined age-specific mortality and
  fertility, then advance surviving age groups. Sample deterministic rounding
  independently of map/command identity generation. Keep a ten-game-year
  rolling census per inhabited settlement, with actual births, age crossings,
  natural deaths, and deaths associated with prolonged food shortages.
- **After a workforce decline:** Leave existing assignments alone when they
  still fit. Cut idle non-food routes and non-food workplaces before food work;
  show the latest reductions and do not refill them automatically. Surviving
  committed carriers can finish their trip after aging out. If there are too
  few survivors to carry the load, report and record actual cargo loss rather
  than teleporting it to a settlement.
- **Archive migration:** Version 13 preserves version 12's existing whole
  age cohorts and seeds only their birthday offsets. It does not invent past
  births, deaths, or hunger history. Current archives validate that exact
  month cohorts and their whole-year projections agree.

Rates are scenario balance inputs in `src/definitions/population.js`, not
claimed reconstructions of a particular historical society. No individual
households, physical relocation, buildable shelters, dietary diversity,
disease, or nutrition tech are introduced here. Hunger is already visible
because it has consequences; later systems should be introduced through a
technology and an actionable example, not hidden penalties.
