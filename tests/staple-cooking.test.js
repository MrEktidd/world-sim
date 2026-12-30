import test from 'node:test';
import assert from 'node:assert/strict';
import {cropContent} from '../src/definitions/crop-content.js';
import {processingRecipes,recipeInputGoods} from '../src/definitions/production.js';
import {perishability,shelfLives} from '../src/definitions/perishability.js';
import {inheritedKnowledge} from '../src/definitions/technologies.js';
import {registry} from '../src/resources/registry.js';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {crops} from '../src/definitions/cultivation.js';
import {withRemainingResearch} from './research-fixture.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {facilityReport} from '../src/simulation/production.js';
import {farmSeedStatus} from '../src/simulation/seed-reserves.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const edible=id=>registry.definitions.get(id)?.components.food;
const cookable=['wheat','maize','rice','potatoes'];
function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'staples',seed:37},world);
 const run=(type,payload)=>state=command(state,{type,...payload},world);
 run('found',{cell:0,nation:'Vale',capital:'Hearthside',color:'#6f8faf'});
 const town=state.settlements[0],bin=inventoryId(town.id);
 const count=id=>state.inventories[bin].goods[id]??0;
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const deposit=(resourceId,amount)=>run('deposit-goods',{inventoryId:bin,resourceId,amount});
 const withdraw=(resourceId,amount)=>run('withdraw-goods',{inventoryId:bin,resourceId,amount});
 const point=(meters,bearing=0)=>destination(town.position,meters,bearing,world.radius);
 run('place-entity',{definitionId:'communal-hearth',position:point(150,1)});
 const hearth=state.facilities.at(-1).id;
 run('queue-construction',{id:hearth});
 run('assign-workers',{holderId:hearth,workers:2});tick();
 const site=()=>state.facilities.find(row=>row.id===hearth);
 assert.equal(site().lifecycle,'established');
 return {world,run,town,bin,hearth,site,count,tick,deposit,withdraw,point,
  select:id=>run('set-facility-recipe',{id:hearth,recipeId:id}),
  unlockCultivation(){
   run('start-research',{id:'cultivation'});state=withRemainingResearch(state,'cultivation',8);
   tick();run('claim-research-supplies',{id:'cultivation'});
  },
  roundTrip(){const saved=JSON.parse(JSON.stringify(state));state=restore(saved,world);assert.deepEqual(state,saved);},
  get state(){return state;}
 };
}

test('every food crop has inherited preparation or is edible as harvested',()=>{
 const basic=[...processingRecipes.values()].filter(recipe=>recipe.site==='communal-hearth'&&
  inheritedKnowledge.has(recipe.knowledge)&&Object.keys(recipe.outputs).some(edible));
 for(const crop of cropContent.values()){
  if(['flax','cotton'].includes(crop.id)){assert.equal(edible(crop.harvestGood),undefined);continue;}
  assert.ok(edible(crop.harvestGood)||basic.some(recipe=>recipeInputGoods(recipe).includes(crop.harvestGood)),crop.id);
 }
 for(const id of ['barley',...cookable])assert.equal(edible(id+'-crop'),undefined,id);
 for(const id of ['wheat','maize','rice']){
  const small=processingRecipes.get('cook-'+id),bulk=processingRecipes.get('cook-bulk-'+id);
  assert.equal(small.outputs['cooked-grain'],4);
  assert.ok(bulk.outputs['cooked-grain']>small.outputs['cooked-grain']);
  assert.ok(bulk.outputs['cooked-grain']/bulk.hours>small.outputs['cooked-grain']/small.hours);
  assert.ok(bulk.outputs['cooked-grain']/bulk.ingredients[0].amount>small.outputs['cooked-grain']/small.ingredients[0].amount);
  assert.equal(bulk.knowledge,'grain-processing');
 }
 assert.equal(processingRecipes.get('make-barley-porridge').outputs['barley-porridge'],6);
 assert.deepEqual(edible('cooked-potatoes').groups,['vegetables']);
 assert.equal(perishability.get('cooked-potatoes'),shelfLives.prepared);
 assert.equal(perishability.get('potatoes-crop'),shelfLives.produce);
 assert.match(resolveItemIcon(registry.definitions.get('cooked-potatoes')).src,/cooked-potatoes\.png$/);
 assert.notEqual(resolveItemIcon(registry.definitions.get('cooked-potatoes')).src,
  resolveItemIcon(registry.definitions.get('potatoes-crop')).src);
});

for(const id of cookable)test('inherited hearth cooks and feeds '+id+' with real inputs',()=>{
 const f=fixture(),recipe=processingRecipes.get('cook-'+id);
 const raw=id+'-crop',output=Object.keys(recipe.outputs)[0],amount=recipe.inputs[raw];
 assert.ok(!f.state.nations[0].knowledge.includes('grain-processing'));
 assert.ok(!f.state.nations[0].knowledge.includes('cultivation'));
 f.deposit(raw,amount);f.select(recipe.id);
 const fuel=f.count('pine-billets');
 assert.ok(fuel>=1);
 // No free cooking: pause the crew, then provide work but remove the fuel.
 f.run('assign-workers',{holderId:f.hearth,workers:0});f.tick();
 assert.equal(f.count(raw),amount);assert.equal(f.count(output),0);
 f.run('assign-workers',{holderId:f.hearth,workers:2});
 f.withdraw('pine-billets',fuel);f.tick();
 assert.equal(f.count(raw),amount);assert.equal(f.count(output),0);
 f.deposit('pine-billets',1);f.tick();
 assert.equal(f.count(raw),0);assert.equal(f.count('pine-billets'),0);
 assert.equal(f.count(output),recipe.outputs[output]);
 f.roundTrip();
 // A finished batch is physical food, consumed at the next meal.
 f.run('update-demographics',{settlementId:f.town.id,cohorts:{30:10}});
 f.withdraw('dried-apples',f.count('dried-apples'));f.tick();
 assert.ok(f.state.meals[f.town.id].eaten[output]>0);
 assert.equal(f.state.meals[f.town.id].shortfall,0);
});

test('maize preparation consumes only grain above the active farm seed floor',()=>{
 const f=fixture();f.unlockCultivation();
 const crop=crops.get('maize');
 f.run('place-entity',{definitionId:'farm',position:f.point(440),region:{type:'circle',radiusM:55}});
 const field=f.state.facilities.at(-1).id;
 f.deposit(crop.seedGood,6);
 f.run('configure-farm',{id:field,cropId:crop.id});
 const seed=()=>farmSeedStatus(f.state,f.town,f.world.radius,crop);
 const target=seed().target;
 assert.equal(target,3);assert.equal(seed().protected,target);
 f.select('cook-maize');
 assert.equal(facilityReport(f.state,f.site(),f.world.radius).status,'Inputs held back for seed');
 f.tick();assert.equal(f.count('maize-crop'),6);assert.equal(f.count('cooked-grain'),0);
 f.deposit(crop.seedGood,1);f.tick();
 assert.equal(f.count('maize-crop'),target);
 assert.equal(f.count('cooked-grain'),4);
 assert.equal(seed().protected,target);
 f.roundTrip();
});
