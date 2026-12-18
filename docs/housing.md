# The First Homes

Open a settlement and choose **Housing**, or follow the shelter row in Settlement Outlook. A dwelling is not a map object: the settlement owns one completed shelter count and at most one active building project. A close-zoom roof cluster shows the settlement's growth. The cluster is decorative, not the location of individual homes, a pathing obstacle or a claim boundary.

## Build room for more people

The inherited Primitive shelter plan adds **12 places**. It needs **2 whole timber logs** (any species or mix) and **24 builder-hours**, with up to four builders. Start the plan, assign local workers, and make sure the town can reach the timber in its own storage network. A shipment is not available until unloaded. Queued housing competes for the same materials and labour as other local construction; it does not duplicate either.

The Housing tab separates **residents covered**, **free places or residents without shelter**, and **places pending**. A project still waiting for materials does not add places, and half a build does not house anyone. The completed batch adds its capacity once and releases its builders for other work.

## Capital and outposts

Starting shelter in a new capital is set during campaign creation. A new founding party brings basic camp shelter for up to eight people (or uses any higher capacity already established there). Going over that is permitted. The founding form uses the same age-cohort split as the actual move to show eligible workers moving, free workers and shelter left behind, and shelter at the destination. These people and shelter checks are separate from the trail, actual provisions, and destination storage checks. Existing settlements keep previously established capacity when reopened.

An outpost must use its own builders and delivered stock. Starting with a small pioneer crew is one option; sending more people gives you more workers at once but can make finishing shelter more pressing. You don't need to keep everyone in the capital constantly assigned.

## Consequences and scope

Sustained crowding can modestly reduce expected births. It does not evict residents, add deaths, or lower work speed, and resolving the shortage removes the housing effect. Food hardship is tracked separately. This is a simple aggregate rule, not simulated households or a hard population cap.

Later updates can introduce better housing or district siting when location changes a decision. This release does not model individual dwellings, maintenance, weather exposure, rents, or migration.

## Choosing where to build first

Run `node scripts/playtest-housing.mjs` to replay matched 60-day trials, or add `--json` for shipment dates, staffing and population details. Each arm starts with the same people and food access. The two-log cases can put up the same shelter at home or send the logs to the outpost on a real route. In the fixture home finishes on day 3, and the supplied outpost finishes on day 6 and commits 10 carrier-days before the crews return.

| Starting situation | Uncovered resident-days, build at home | Uncovered resident-days, build at outpost |
| --- | ---: | ---: |
| Only outpost crowded | 840 | 180 |
| Only home crowded | 20 | 632 |
| Both crowded, bigger gap at outpost | 856 | 660 |
| Both crowded, close call | 895 | 900 |
| Only one log available | 1,320 | 1,320 |

A resident without shelter for ten days contributes ten uncovered resident-days. The one-log trials consume no logs and add no beds. Assigned builders can still be tied up while waiting; do not assign a crew early unless you are comfortable holding that labour. A newborn can add a few uncovered days, as in the close-call pair. These short trials show the tradeoff of where the same batch goes, not the long-term demographic effect or an optimal strategy for every settlement.
