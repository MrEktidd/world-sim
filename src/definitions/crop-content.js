// Game starting values, not an agronomy dataset. Durations include initial
// establishment for orchard crops. Keep content independent of runtime state.
const climate={
 barley:[0,.38,.38,.84,1,.83,.94,.66,.82,.66,.4,0,.47],
 cool:[0,.12,.2,.64,.88,1,.93,.72,.89,1,.55,0,.48],
 temperate:[0,.08,.17,.82,1,.91,.96,.91,.81,.54,.24,0,.46],
 warm:[0,.22,.54,1,.93,.57,.75,.96,.51,.25,.10,0,.61],
 wet:[0,.03,.24,.88,.55,.46,.51,1,.26,.17,.06,0,.9],
 dry:[0,.62,.91,1,.84,.39,.6,.64,.35,.20,.08,0,.28]
};
// Crop id, growth days, seed kg/ha, yield kg/ha, planting/harvest h/ha,
// climate, optional named planting stock. Grain doubles as its own seed.
const rows=[
 ['barley',90,4,65,38,62,'barley'],
 ['wheat',120,5,75,40,63,'temperate'],
 ['rice',145,5,84,55,77,'wet'],
 ['maize',115,3,82,42,68,'warm'],
 ['potatoes',105,10,120,46,73,'cool','Seed potatoes'],
 ['tomatoes',105,2,104,40,67,'warm','Tomato seeds'],
 ['flax',105,4,57,38,64,'cool','Flax seeds'],
 ['cotton',160,4,68,45,81,'warm','Cotton seeds'],
 ['blueberries',730,2,45,48,66,'cool','Blueberry planting stock'],
 ['strawberries',130,2,67,46,71,'temperate','Strawberry planting stock'],
 ['apples',1095,3,105,53,80,'temperate','Apple planting stock'],
 ['grapes',730,3,92,56,76,'warm','Grape planting stock'],
 ['dates',1460,4,118,56,85,'dry','Date palm planting stock'],
 ['olives',1095,4,89,55,76,'dry','Olive planting stock'],
 ['carrots',80,2,94,37,67,'cool','Carrot seeds']
];
export const cropContent=new Map(rows.map(([id,days,seedPerHa,yieldPerHa,plantHoursPerHa,harvestHoursPerHa,profile,seedName])=>[
 id,Object.freeze({id,days,seedPerHa,yieldPerHa,plantHoursPerHa,harvestHoursPerHa,
  seedName,seedGood:seedName?id+'-seed':id+'-crop',harvestGood:id+'-crop',
  seasonProfile:profile,biomeFactors:Object.freeze(climate[profile]),seedFraction:seedName ? .12 : 0})
]));
