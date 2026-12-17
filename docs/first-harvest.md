# 0.3.6 · The First Harvest

## Design

- Activate Cultivation through a one-time action in Construction & Development after the first three days. The capital receives 4 kg of barley once; no recurring free seed and no research tree.
- Start with one crop. Preview a farm's cultivated area, land suitability, yield, seed requirement and trail. Weather, seasons, irrigation and extra crops are out of scope. A plot works up to one hectare and cannot overlap another farm.
- Sow unreserved barley from the supporting settlement. Workers spend labour planting, then barley grows for 18 days without staffing. Workers come back to harvest. Manual replanting gives the player control over seed and labour.
- Harvest into field storage; move it over existing trails with existing hauling labour. If storage fills, the cut-but-not-collected portion stays on the farm as standing crop, not in national stock. The Hearth can cook delivered grain into porridge or a player can ship grain or porridge onward.
- Keep Cultivation status, days to maturity, remaining work and bottlenecks visible. Do not require the player to sit through a daily prompt. Existing food sources remain viable.

## Architecture and acceptance

Crop parameters and plot suitability are separate from wild reserves. Farm cycles persist in simulation state. A farm shares its crew hours with terrain-aware delivery; the simulation does not scan map cells every day. A seed debit, a field-output credit and a transfer are separate ledger events. Canceling a cycle forfeits what was planted; it never refunds the seed or duplicates stored barley.

Test unlock and seed conservation, unstaffed growth, harvest and hauling, blocked storage, cooking/food, replanting, mid-cycle save/reopen and old saves. Run the same pipeline in a newly founded browser campaign. Keep the Windows prototype branch separate.
