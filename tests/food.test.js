import test from 'node:test';
import assert from 'node:assert/strict';
import {registry} from '../src/resources/registry.js';
import {recoveredFraction,stockKey} from '../src/resources/stocks.js';
import {ResourceQuery} from '../src/resources/query.js';
import {splitResourceRules} from '../src/resource-rules.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {settlementFood} from '../src/simulation/food.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function setup({radius=6371,coast=false}={}){
 const cells=buildCellData({features:[0,1].map(id=>{
  const west=id*.2,east=west+.2;
  return {properties:{id,type:coast&&id===1?'ocean':'land',neighbors:[1-id]},
   geometry:{type:'Polygon',coordinates:[[[west,0],[east,0],[east,.2],[west,.2],[west,0]]]}};
 })});
 const world=foundation(cells,radius);
 const run=(state,input)=>command(state,input,world);
 const initial=run(null,{type:'initialize',id:'meals',seed:53});
 const state=run(initial,{type:'found',cell:0,nation:'Banks',capital:'Haven',color:'#79ac91',
  ...(coast?{position:[.193,.1]}:{})});
 const town=state.settlements[0],store=inventoryId(town.id);
 const deposit=(current,id,amount,inventory=store)=>run(current,{type:'deposit-goods',inventoryId:inventory,resourceId:id,amount});
 const clear=current=>run(current,{type:'withdraw-goods',inventoryId:store,resourceId:'dried-apples',amount:300});
 const population=(current,n)=>run(current,{type:'update-demographics',settlementId:town.id,cohorts:n?{30:n}:{}});
 return {world,state,town,store,run,deposit,clear,population};
}

test('3,600 starter rations feed 120 residents for exactly 30 days',()=>{
 const {world,state,town,store}=setup();
 assert.equal(state.inventories[store].goods['dried-apples'],300);
 assert.equal(state.inventories[store].goods.food,undefined);
 assert.equal(settlementFood(state,town,world.radius).days,30);
 const fed=advanceCampaign(state,30,world);
 assert.equal(fed.meals[town.id].met,120);
 assert.equal(fed.meals[town.id].shortageDays,0);
 assert.equal(fed.inventories[store].goods['dried-apples'],undefined);
 const after=advanceCampaign(fed,1,world);
 assert.equal(after.meals[town.id].shortfall,120);
 assert.equal(after.meals[town.id].shortageDays,1);
 assert.deepEqual(advanceCampaign(restore(JSON.parse(JSON.stringify(after)),world),2,world),advanceCampaign(state,33,world));
});

test('rations preserve partial meals, the remainder of a serving, and legacy provisions',()=>{
 const {world,state,town,store,deposit,clear,population}=setup();
 const ready=deposit(population(clear(state),1),'apples-crop',.5);
 const first=advanceCampaign(ready,1,world);
 assert.deepEqual(first.meals[town.id].eaten,{'apples-crop':.334});
 assert.equal(first.meals[town.id].credit,2);
 assert.equal(settlementFood(first,first.settlements[0],world.radius).rations,.5);
 const noResidents=advanceCampaign(population(first,0),1,world);
 assert.equal(noResidents.meals[town.id].credit,2);
 assert.equal(noResidents.inventories[store].goods['apples-crop'],.166);
 assert.equal(settlementFood(noResidents,noResidents.settlements[0],world.radius).days,null);
 const second=advanceCampaign(population(restore(JSON.parse(JSON.stringify(noResidents)),world),1),1,world);
 assert.equal(second.meals[town.id].met,.5);
 assert.equal(second.meals[town.id].shortfall,.5);
 assert.deepEqual(second.meals[town.id].eaten,{'apples-crop':.166});
 const old=restore({...deposit(clear(state),'food',120),version:7},world);
 assert.equal(advanceCampaign(old,1,world).meals[town.id].met,120);
 assert.deepEqual(registry.definitions.get('bread').components.food,{hunger:8,groups:['grains']});
 assert.equal(registry.definitions.get('wheat-crop').components.food,undefined);
});

test('older campaigns retain the fish recovery accrued at the previous rate',()=>{
 const {world,state,town}=setup();
 const key=stockKey(...town.position,world.radius);
 const old={...state,version:7,day:60,stocks:{[key]:{trout:.2}},stockRecovery:{[key]:{trout:0}}};
 const migrated=restore(old,world);
 assert.equal(migrated.stocks[key].trout,recoveredFraction('trout',.2,0,60,240));
 assert.equal(migrated.stockRecovery[key].trout,60);
 assert.equal(old.stocks[key].trout,.2);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(migrated)),world),migrated);
});

test('meals use local unreserved stock and recognize only completed deliveries',()=>{
 const {world,state,town,store,run,deposit,clear}=setup();
 let ready=run(clear(state),{type:'place-entity',definitionId:'settlement',
  position:destination(town.position,700,0,world.radius),name:'Upstream'});
 const other=ready.settlements[1];
 ready=run(ready,{type:'update-demographics',settlementId:other.id,cohorts:{30:1}});
 ready=deposit(ready,'bread',25,inventoryId(other.id));
 const place=(current,at)=>run(current,{type:'place-entity',definitionId:'food-gathering',position:at,
  settlementId:town.id,associationMode:'manual',resourceTargets:['apples'],region:{type:'circle',radiusM:60}});
 ready=place(ready,destination(town.position,240,0,world.radius));
 ready=place(ready,destination(town.position,11500,Math.PI/4,world.radius));
 const [near,far]=ready.facilities;
 for(const site of [near,far])ready=run(ready,{type:'assign-workers',holderId:site.id,workers:1});
 ready=deposit(deposit(ready,'apples-crop',3,inventoryId(near.id)),'apples-crop',50,inventoryId(far.id));
 ready=deposit(deposit(ready,'wheat-crop',20),'dried-apples',10);
 ready=run(ready,{type:'reserve-goods',inventoryId:store,resourceId:'dried-apples',amount:10,
  purpose:'Winter supplies',requester:{type:'project',id:'winter'}});
 assert.equal(settlementFood(ready,town,world.radius).rations,0);
 const fed=advanceCampaign(ready,1,world);
 assert.deepEqual(fed.meals[town.id].delivered,{'apples-crop':3});
 assert.deepEqual(fed.meals[town.id].eaten,{'apples-crop':3});
 assert.equal(fed.meals[town.id].shortfall,111);
 assert.equal(fed.meals[other.id].met,1);
 assert.equal(fed.inventories[store].goods['dried-apples'],10);
 assert.equal(fed.inventories[store].goods['wheat-crop'],20);
 assert.ok(fed.worksiteActivity[far.id].trip);
 assert.ok(fed.inventories[inventoryId(far.id)].goods['apples-crop']>0);
});

test('a fishing-rich coast replenishes the starting stock sooner than a food-poor coast',t=>{
 function play(abundance){
  const {world,state,town,run}=setup({coast:true});
  const width=1800,data=new Uint8Array(width*4);
  for(let x=0;x<width;x++)data.set(x===901?[19,0,0,0]:[30,6,1,0],x*4);
  const surface={width,height:1,data,planet:{radiusKm:world.radius,seed:'first-settlement-coast'}};
  world.cells.placementSurface=surface;
  const rules=splitResourceRules();
  Object.assign(rules.ecosystem,{guarantee:true,isolation:0,abundance,species:{tuna:1,mackerel:1,sardines:1}});
  const query=new ResourceQuery(surface,{rules});
  world.geography={resources(current){
   query.setStocks(current.stocks,current.stockRecovery,current.day);
   return query;
  }};
  let ready={...state,nations:state.nations.map(n=>({...n,knowledge:[...n.knowledge,'fishing']}))};
  for(const position of [[.211,.075],[.211,.1],[.211,.125],[.235,.088],[.235,.112]]){
   ready=run(ready,{type:'place-entity',definitionId:'fishing',position,
    resourceTargets:['tuna','mackerel','sardines'],region:{type:'circle',radiusM:1150}});
   ready=run(ready,{type:'assign-workers',holderId:ready.facilities.at(-1).id,workers:12});
  }
  const after10=advanceCampaign(ready,10,world);
  const after60=advanceCampaign(after10,50,world);
  const after120=advanceCampaign(after60,60,world);
  const after180=advanceCampaign(after120,60,world);
  const reserves=current=>settlementFood(current,current.settlements[0],world.radius).rations;
  return {initial:reserves(state),early:reserves(after10),middle:reserves(after120),final:reserves(after180),
   shortfall:after180.meals[town.id].shortfall,earlyShortfall:after10.meals[town.id].shortfall};
 }
 const rich=play(200),poor=play(3);
 t.diagnostic(JSON.stringify({rich,poor}));
 assert.equal(rich.initial,3600);
 assert.equal(poor.initial,3600);
 assert.equal(poor.earlyShortfall,0);
 assert.ok(rich.early>poor.early,JSON.stringify({rich,poor}));
 // Rich ground initially rebuilds the starter pantry; repeatedly fishing
 // the same five fixed grounds is no longer guaranteed to feed town forever.
 assert.ok(rich.early>=rich.initial,JSON.stringify({rich,poor}));
 assert.ok(rich.shortfall<poor.shortfall);
});

test('hunger effects start after three shortages and scale with the missing share',()=>{
 const {world,state,town,deposit,clear,population}=setup();
 let next=population(clear(state),12);
 next=advanceCampaign(next,2,world);
 assert.equal(settlementFood(next,town,world.radius).workLoss,0);
 next=advanceCampaign(deposit(next,'dried-apples',.5),1,world);
 assert.equal(settlementFood(next,town,world.radius).workLoss,.175);
 next=advanceCampaign(deposit(next,'dried-apples',1),1,world);
 assert.equal(settlementFood(next,town,world.radius).workLoss,0);
});
