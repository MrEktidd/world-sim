# 0.3.6 · The First Harvest

## Design

- Research Cultivation through a single, pausable research slot in Research → Research overview. It can be started immediately after founding if Gathering is known. At completion, claim 4 kg of starter barley once at the capital. Subsequent crops require saved seed.
- Start with one crop. Preview a farm's cultivated area, land suitability, yield, seed requirement and trail. Weather, seasons, irrigation and extra crops are out of scope. A plot works up to one hectare and cannot overlap another farm.
- Sow unreserved barley from the supporting settlement. Workers spend labour planting, then barley grows for 90 days without staffing. Workers come back to harvest. Manual replanting gives the player control over seed and labour.
- Harvest into field storage; move it over existing trails with existing hauling labour. If storage fills, the cut-but-not-collected portion stays on the farm as standing crop, not in national stock. The Hearth can cook delivered grain into porridge or a player can ship grain or porridge onward.
- Keep Cultivation status, days to maturity, remaining work and bottlenecks visible. Do not require the player to sit through a daily prompt. Existing food sources remain viable.

## Architecture and acceptance

Crop parameters and plot suitability are separate from wild reserves. Farm cycles persist in simulation state. A farm shares its crew hours with terrain-aware delivery; the simulation does not scan map cells every day. A seed debit, a field-output credit and a transfer are separate ledger events. Canceling a cycle forfeits what was planted; it never refunds the seed or duplicates stored barley.

Test chosen research, pause and resume, one-time starter stock, and seed conservation, unstaffed growth, harvest and hauling, blocked storage, cooking/food, replanting, mid-cycle save/reopen and old saves. Run the same pipeline in a newly founded browser campaign. Keep the Windows prototype branch separate.

## 0.3.62 · Keeping Seed

Farms are generic worksites, not barley-specific buildings. Register a crop in
`src/definitions/cultivation.js` using existing inventory good IDs for seed and
harvest, a knowledge prerequisite, plot limits, biome/elevation suitability,
growth days, and per-hectare seed, yield and labour. Set processing recipes
separately if the harvest is not edible. The Farm inspector offers the crops
the nation knows, and the Catalogue derives each cultivation recipe from the
same definition. The starter grant and initial crop are content choices, not
simulation rules. Barley was the only playable crop in 0.3.62.

Each farm defaults to a local stock floor equal to one sowing. Town targets add
the fields' floors by good. This is not a second inventory: reserves only
protect existing unreserved goods in town storage, not cargo or field stock.
Seed is still available to sow. Use **Release seed reserve** on a farm to let
other uses draw on that share of the town target. The change does not cancel
inventory reservations or refund planted seed.

**Repeat sowing** is optional. A fallow field with a crew and usable land trail
can sow once its supporting town has seed. A repeat order never purchases or
teleports seed, assigns staff, or shortens growth. Competing fields share the
same physical stock; otherwise-ready fields take turns getting first claim.
Clearing an active crop turns repeat off. Existing crop cycles survive save
migration; old farms without settings default to manual sowing.

### First-year balance playtest
- On a fishing coast, start with local fish and use Cultivation as a supplement.
  On a fertile inland start, start with local gathering and try to grow a
  reliable food surplus. Keep the same population and starting food days.
- At days 15, 90, 180 and 365 record short meals, stored food runway, free
  workers and which action you used to address the first warning.
- Try a second settlement after the first is stable. Note whether its different
  resources make the cost of staffing and shipping worthwhile. This is a
  gameplay review, separate from automated conservation and browser tests.

## 0.3.63 · Seeds of the World

All 15 existing plant resources have cultivation definitions. Grain can be
saved directly as seed. The other crops have separate planting stock, gathered
as a co-product from wild plants and recovered from farm harvests. Farm
harvests check room for both outputs; the seed yield is conserved across
partial harvests and reloads. Orchard crops use longer first-harvest times;
these are game balance values, not a seasonal or irrigation model.

Use **Crop** in the Farm inspector. The badge shows national stock, including
reserved amounts, but a crop is disabled if no unreserved planting stock is
available anywhere in the nation. Hover, focus, or use a row's help button
for exact quantities and up to eight nearest storage locations. Distances
are straight-line indications, not delivery route lengths. Stock in fields
or in other towns cannot be sown locally until it arrives in the supporting
settlement's storage. Cargo in transit does not count as stored.


## 0.3.87 · Field Systems and food distribution

Cultivation still starts at one hectare. Field Systems expands eligible plots to eight hectares, with seed, planting and harvest labour scaling with area. Crop-specific climate factors and elevation still determine usable yield. The field ledger and trails cap delivery of a large harvest. Seed stays protected unless you explicitly release the reserve. Granaries provide dedicated room for grain, seeds and preserved food. Drying Sheds reduce the weight of apples and fish for shipping. Grain Kitchens process bulk batches of barley, wheat, maize or rice using fuel and a staffed crew. [National food planning and validation](connected-nation.md)
