import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCellData} from '../src/world/cell-data.js';
import {foundation} from '../src/simulation/foundation.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {domesticNeeds,issueDomesticGoods} from '../src/simulation/domestic.js';
import {inventoryId,availableQuantity} from '../src/simulation/inventory.js';
import {processingRecipes,recipeMaterials,recipeInputGoods} from '../src/definitions/production.js';
import {industryRecipes,industrialGoods} from '../src/definitions/industry.js';
import {domesticRules,domesticProductivity} from '../src/definitions/domestic.js';
import {registry} from '../src/resources/registry.js';
import {equipmentBySite} from '../src/definitions/equipment.js';
import {conditionMax} from '../src/definitions/tool-condition.js';
import {validInventoryQuantity} from '../src/simulation/quantity.js';
import {destination} from '../src/world/operating-region.js';

function fixture(knowledge=[]){
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'industry',seed:12},world);
 const run=(type,args={})=>state=command(state,{type,...args},world);
 run('found',{cell:0,nation:'North',capital:'Vale',color:'#79ac91'});
 if(knowledge.length)state={...state,nations:state.nations.map(n=>({...n,knowledge:[...new Set([...n.knowledge,...knowledge])]}))};
 const town=()=>state.settlements[0],store=inventoryId(town().id);
 return {run,world,store,town,get state(){return state;},
  deposit:(resourceId,amount)=>run('deposit-goods',{inventoryId:store,resourceId,amount}),
  tick:days=>state=advanceCampaign(state,days,world),
  load:()=>state=restore(JSON.parse(JSON.stringify(state)),world)};
}

test('industry recipes have measured inputs, bounded output mass and downstream uses',()=>{
 const mass=id=>registry.definitions.get(id).components.storage.massKg;
 const used=new Set(domesticRules.map(row=>row.good));
 for(const recipe of processingRecipes.values())for(const id of recipeInputGoods(recipe))used.add(id);
 for(const site of equipmentBySite.values())for(const id of site.keys())used.add(id);
 for(const {id} of industrialGoods){
  assert.ok(used.has(id)||registry.definitions.get(id).components.food,id);
  assert.ok(industryRecipes.some(recipe=>recipe.outputs[id]));
 }
 for(const recipe of industryRecipes){
  assert.ok(processingRecipes.get(recipe.id).knowledge);
  const input=recipeMaterials(recipe).reduce((sum,row)=>sum+Math.min(...[row,row.alternative].filter(Boolean)
   .flatMap(({amount,goods})=>goods.map(id=>{
    assert.ok(validInventoryQuantity(id,amount),id);
    return amount*mass(id);
   }))),0);
  const output=Object.entries(recipe.outputs).reduce((sum,[id,n])=>sum+n*mass(id),0);
  assert.ok(input>=output,recipe.id);
 }
 assert.equal(equipmentBySite.get('quarry').get('stone-pick').bonus,.22);
 assert.ok(conditionMax('stone-pick')>0);
});

test('issue is monthly, partial, logged and durable across saves and respects local stock and holds',()=>{
 const f=fixture(),resourceId='footwear';
 f.deposit(resourceId,9);
 f.run('reserve-goods',{resourceId,inventoryId:f.store,amount:2,requester:{type:'project',id:'trip'},purpose:'Journey'});
 f.run('set-economic-plan',{townId:f.town().id,resourceId,amount:3});
 f.tick(29);
 assert.equal(f.town().domestic,undefined);
 f.tick(1);
 assert.equal(f.state.inventories[f.store].goods.footwear,5);
 assert.equal(availableQuantity(f.state.inventories[f.store],resourceId),3);
 assert.equal(f.state.transactions.find(row=>row.reason==='consumption'&&row.resourceId===resourceId).amount,4);
 const before=f.state;
 assert.deepEqual(f.load(),before);
 assert.equal(issueDomesticGoods(f.state,f.world.radius),f.state);
 const coverage=domesticNeeds(f.state,f.town()).find(row=>row.id==='footwear');
 assert.equal(coverage.equipped,4);
 assert.equal(domesticProductivity(f.town(),'hunting'),1+.08*4/coverage.required);
 const expired=issueDomesticGoods({...f.state,day:30*(coverage.months+1)},f.world.radius);
 assert.equal(domesticProductivity(expired.settlements[0],'hunting'),1);
 const bad=structuredClone(before);
 bad.settlements[0].domestic.issued.footwear.lots[0].expires=-1;
 assert.throws(()=>restore(bad,f.world));
});

test('warmth follows both hemispheres and imports can supply remote camps',()=>{
 const f=fixture(),demand=(lat,day)=>domesticNeeds({...f.state,day},{...f.town(),position:[0,lat]}).find(row=>row.id==='warmth').required;
 assert.ok(demand(50,0)>0);
 assert.equal(demand(-50,0),0);
 assert.ok(demand(-50,180)>0);
 assert.equal(demand(50,180),0);
 assert.equal(demand(0,0),0);
 assert.ok(demand(60,90)>0);
});

test('saw a log, carve housewares and supply households with real workshop output',()=>{
 const f=fixture();
 f.run('place-entity',{definitionId:'woodworking-shelter',position:destination(f.town().position,150,0,f.world.radius)});
 const id=f.state.facilities.at(-1).id;
 f.run('queue-construction',{id});
 f.run('assign-workers',{holderId:id,workers:1});
 f.tick(3);
 f.run('set-facility-recipe',{id,recipeId:'saw-pine'});
 f.tick(2);
 f.run('set-facility-recipe',{id,recipeId:'carve-housewares'});
 f.tick(2);
 assert.equal(f.state.inventories[f.store].goods.housewares,4);
 f.run('set-facility-recipe',{id,recipeId:null});
 f.tick(23);
 assert.equal(f.town().domestic.issued.household.lots[0].amount,4);
 assert.ok(domesticProductivity(f.town(),'fishing')>1);
});

test('every tradeable good has a finite positive barter value and finishing leather adds value',async()=>{
 const {worth}=await import('../src/simulation/exchange.js');

 for(const {id,components} of registry.definitions.values())if(components.storage)assert.ok(Number.isFinite(worth(id))&&worth(id)>0,id);
 for(const id of ['cut-footwear','sew-tunics','stitch-blankets']){
  const recipe=processingRecipes.get(id);
  const value=rows=>Object.entries(rows).reduce((sum,[good,n])=>sum+worth(good)*n,0);
  assert.ok(value(recipe.outputs)>value(recipe.inputs),id);
 }
});

test('locally tanned hides become working clothes and footwear, then issue to households',()=>{
 const f=fixture(['granaries','food-preservation']);
 // Pre-industrial raw materials only; known research is this fixture's premise.
 f.deposit('pine-logs',6);
 f.deposit('stone',10);
 f.deposit('pine-billets',4);
 f.deposit('bison-hide',1);
 const build=(definitionId,bearing)=>{
  f.run('place-entity',{definitionId,position:destination(f.town().position,150,bearing,f.world.radius)});
  const id=f.state.facilities.at(-1).id;
  f.run('queue-construction',{id});f.run('assign-workers',{holderId:id,workers:2});
  return id;
 };
 const shed=build('drying-shed',0),shop=build('woodworking-shelter',Math.PI/2);
 f.tick(5);
 for(const [id,recipeId,target] of [[shed,'tan-heavy-hides',16],[shop,'cut-footwear',6],[shop,'sew-tunics',6]]){
  f.run('production-order',{id,action:'add',mode:'quantity',recipeId,target,priority:1});
 }
 f.tick(24);
 const stock=f.state.inventories[f.store].goods;
 assert.equal(stock['bison-hide']??0,0);
 assert.equal(stock.leather,6);
 assert.equal(stock.footwear,6);
 assert.equal(stock.tunics,6);
 assert.equal(f.town().domestic,undefined);
 f.tick(1);
 const rows=domesticNeeds(f.state,f.town());
 for(const id of ['footwear','clothing']){
  const row=rows.find(rule=>rule.id===id);
  assert.equal(row.equipped,6);
  assert.ok(f.state.transactions.some(event=>event.reason==='consumption'&&event.resourceId===row.good&&event.amount===6));
 }
 assert.ok(domesticProductivity(f.town(),'hunting')>1);
 assert.ok(domesticProductivity(f.town(),'food-gathering')>1);
 const saved=f.state;
 assert.deepEqual(f.load(),saved);
});
