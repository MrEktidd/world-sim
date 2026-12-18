import assert from 'node:assert/strict';
import test from 'node:test';
import {equipmentBySite} from '../src/definitions/equipment.js';
import {conditionMax} from '../src/definitions/tool-condition.js';
import {starterFood} from '../src/resources/goods.js';
import {stockKey} from '../src/resources/stocks.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {localInventories} from '../src/simulation/economy.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {equipmentReport} from '../src/simulation/equipment.js';
import {foundation} from '../src/simulation/foundation.js';
import {availableQuantity} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const axe='hafted-stone-axe',maxCondition=conditionMax(axe);
const rule=equipmentBySite.get('wood-gathering').get(axe);

test('A two-town axe supply line recovers from a missed replacement and equips the next spare',t=>{
 const data=buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))});
 const world=foundation(data,1180);
 world.geography={resources:()=>({radius:world.radius,point({lon,lat},{ids}){
  return ids.has('oak')?[{id:'oak',density:9000,habitat:'land',stockKey:stockKey(lon,lat,world.radius,100)}]:[];
 }})};
 let state=command(null,{type:'initialize',id:'first-tool-replacement',seed:83,stockResolutionM:100},world);
 const run=(type,args)=>{state=command(state,{type,...args},world);};
 run('configure-scenario',{scenario:{...state.scenario,foodDays:365}});
 run('found',{cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
 // Provision a controlled economy with the tool technology already learned.
 // Research and starting balance are tested separately; do not seed any axes or wear.
 const [nation]=state.nations;
 state={...state,nations:[{...nation,knowledge:[...nation.knowledge,'wedges','axes']}]};
 const origin=state.settlements[0];
 const point=(town,distance,bearing=0)=>destination(town.position,distance,bearing,world.radius);
 run('place-entity',{definitionId:'settlement',position:point(origin,7000,Math.PI/2),name:'Upland'});
 const outpost=state.settlements[1];
 run('send-founders',{originId:origin.id,destinationId:outpost.id,population:22,foodDays:7});

 const place=(definitionId,town,distance,args={})=>{
  run('place-entity',{definitionId,settlementId:town.id,position:point(town,distance),...args});
  return state.facilities.at(-1).id;
 };
 const crew=(id,workers)=>run('assign-workers',{holderId:id,workers});
 const site=id=>state.facilities.find(row=>row.id===id);
 const forest=(town,workers)=>{
  const id=place('wood-gathering',town,250,{region:{type:'circle',radiusM:160},resourceTargets:['oak']});
  crew(id,workers);
  return id;
 };
 const build=(definitionId,distance)=>{
  const id=place(definitionId,origin,distance);
  run('queue-construction',{id});
  crew(id,2);
  return id;
 };
 const select=(id,recipeId)=>run('set-facility-recipe',{id,recipeId});
 const free=(town,good)=>localInventories(state,town.id,world.radius).reduce((n,i)=>n+availableQuantity(i,good),0);
 const history=(category,town)=>economicSeries(state.economicHistory,'annual',{resourceId:axe,settlementId:town?.id})
  .flatMap(entry=>entry.rows).filter(row=>row.category===category).reduce((n,row)=>n+row.amount,0);
 const physical=()=>Object.values(state.inventories).reduce((n,i)=>n+(i.goods[axe]??0),0)+
  state.transportRoutes.filter(r=>r.resourceId===axe).reduce((n,r)=>n+(r.trip?.cargo??0),0);
 const conserved=()=>assert.equal(physical(),history('production')-history('loss'),'An axe must be on a shelf, held, shipped or broken exactly once');
 const tick=()=>{
  state=advanceCampaign(state,1,world);
  for(const town of [origin,outpost])assert.equal(state.meals[town.id]?.shortfall,0,`${town.name} went hungry on day ${state.day}`);
  conserved();
 };
 const waitFor=(label,ready,limit=240)=>{
  const end=state.day+limit;
  while(!ready()&&state.day<end)tick();
  assert.ok(ready(),label+' by day '+end);
  return state.day;
 };
 const reload=()=>{
  const saved=JSON.parse(JSON.stringify(state));
  state=restore(saved,world);
  assert.deepEqual(state,saved,'Save/load preserves inventories, reservations and shipment state');
  conserved();
 };
 for(let i=0;i<12;i++)place('stockpile',outpost,80+i*31);
 const originForest=forest(origin,6);
 const remote=forest(outpost,6);
 const report=()=>equipmentReport(state,site(remote),rule,world.radius);
 const shelter=build('woodworking-shelter',130),maker=build('toolmaker',175);
 run('set-equipment-target',{id:remote,good:axe,units:1});
 run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:starterFood,targetLoad:40,
  stockTarget:40,workers:2});
 run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:axe,targetLoad:1,workers:1});
 const route=()=>state.transportRoutes.find(r=>r.resourceId===axe);
 const pause=paused=>run('pause-route',{id:route().id,paused});
 const make=()=>{
  select(maker,'haft-stone');
  const expected=history('production')+1;
  const day=waitFor('The workshop made its next axe',()=>history('production')===expected,12);
  select(maker,null);
  return day;
 };
 waitFor('Both workshops are built and the local log has arrived',()=>
  site(shelter).lifecycle==='established'&&site(maker).lifecycle==='established'&&free(origin,'oak-logs')>0,12);
 crew(originForest,0);
 select(shelter,'split-oak');
 waitFor('The shelter split a harvested oak log into billets',()=>free(origin,'oak-billets')>0,4);
 select(shelter,null);

 const firstMade=make();
 assert.equal(route().trip?.cargo,1);
 assert.equal(report().units,0,'Axes on the trail do not cover workers');
 const firstEquipped=waitFor('The delivered axe auto-equips',()=>report().units===1,12);
 assert.deepEqual(report().condition,[{remaining:maxCondition,count:1}]);
 pause(true);
 const firstLost=waitFor('The first axe wears out from normal cutting',()=>history('loss')===1);
 assert.equal(report().units,0);
 assert.equal(report().target,1);
 const secondMade=make();
 assert.equal(free(origin,axe),1);
 assert.equal(report().units,0);
 assert.equal(route().trip,null);
 assert.ok(state.worksiteActivity[remote].calculation.extractionHours>0,'The crew still works without an axe');
 pause(false);
 waitFor('The replacement departs physically',()=>route().trip?.cargo===1,12);
 assert.equal(report().units,0);
 assert.equal(free(origin,axe),0);
 reload();
 const firstReplacement=waitFor('The reopened supply trip delivers the first replacement',()=>report().units===1,12);
 assert.deepEqual(report().condition,[{remaining:maxCondition,count:1}]);
 tick();
 assert.ok(report().condition[0].remaining<maxCondition);
 reload();

 const thirdMade=make();
 const thirdDelivered=waitFor('The third axe reaches the outpost before the next break',()=>free(outpost,axe)===1,12);
 assert.equal(report().units,1);
 assert.ok(report().condition[0].remaining<maxCondition,'A spare does not reset the worn tool');
 const secondReplacement=waitFor('The wearing axe breaks and the new local spare takes its place',()=>history('loss')===2);
 assert.equal(report().units,1);
 assert.deepEqual(report().condition,[{remaining:maxCondition,count:1}]);
 assert.equal(free(outpost,axe),0);
 assert.equal(free(origin,axe),0);
 assert.equal(history('production',origin),3);
 assert.equal(history('distributed-in',outpost),3);
 assert.equal(history('loss',outpost),2);
 assert.equal(physical(),1);
 reload();
 t.diagnostic(JSON.stringify({firstMade,firstEquipped,firstLost,secondMade,firstReplacement,thirdMade,thirdDelivered,secondReplacement}));
});
