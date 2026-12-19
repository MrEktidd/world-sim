# Alpha 0.3.88 — The Age of Exchange

Use **Trade → Barter** to choose a sending and receiving settlement, review a quote, and negotiate the quantities. The quote considers local production and demand, available surplus, reserves, standing and marketplaces. A trade pact enables recurring exchanges. Embargoes stop new exchanges and suspend recurring departures. Cargo already on the trail finishes or returns through the normal caravan process. Negotiated cargo can unload into compatible receiving stores and each completed exchange enters the trade history.

Use **Logistics → Supply routes** to queue works on a land corridor or fit pack frames from the origin depot. A crew must be home to change its pack frames. Regular dispatches can establish a track. Road projects use local builders and materials. Improvements apply when the next cargo departs. The active crew overlay draws corridor widths by road quality.

Perishable goods carry dated quantity cohorts. Granaries, provision stores and food cellars slow the aging of eligible goods while stored there. Moving a batch never resets its age. Carried batches age at the ambient rate. Lost food is posted to the economic ledger. Farm inspections show latitude- and crop-dependent sowing and harvest windows. Established crops stay standing until their harvest window opens. A mature crop’s next harvest window is distinct from its growth timer. Forecasts count usable rations, not food that will expire before it can be served. The 30-day outlook assumes ambient aging for arriving goods; compatible stores may keep them longer. It does not count future harvests, batches or uncommitted cargo. Supply options flag meal gaps before later confirmed deliveries.

**Nation → National economy** exposes local delegation after Town charters. Set authorized responsibilities, priorities, protected free workers and carrier limits. Automated supply needs authority at both ends, uses the lower per-route carrier limit, and protects the shipping town’s configured free workers. Ending delegation stops new orders. Existing crews, routes and equipment targets remain available for direct management. Equipment targets are set directly and keep refilling from available local stock without an administration permission.

Quarries, pottery kilns, loom houses, marketplaces, food cellars and pack frames use the existing research, construction and production registries. Rival ambitions influence research, industry, road work and the number of secondary settlements they can support.

## Review status

Save format 20 accepts format 19 and older supported campaigns. Old food receives age cohorts when the simulation resumes. The focused economy, council, transport and offline-shell tests passed. The complete logic and browser runs still need final confirmation. The benchmark script exercises 250 settlements, 2,500 facilities and 1,000 routes with aging and corridor records enabled. Comparable baseline and release timings still need an isolated run.

New negotiated caravans load from settlement depots. Road improvements apply to matching domestic corridors. Season rules use crop profiles and latitude bands. Reserved perishables defer spoilage while their holds are outstanding. The legacy fixed barters remain available for previous workflows and saves.
