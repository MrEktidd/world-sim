import assert from 'node:assert/strict';
import test from 'node:test';
import {equipmentBySite} from '../src/definitions/equipment.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {equipmentFactor,equipmentReport} from '../src/simulation/equipment.js';
import {availableQuantity,depositParcel,inventoryId} from '../src/simulation/inventory.js';
import {conditionMax,conditionTicksPerHour} from '../src/definitions/tool-condition.js';
import {stockKey} from '../src/resources/stocks.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const good='hafted-stone-axe';
const rule=equipmentBySite.get('wood-gathering').get(good);

function fixture({productive=false,rivals=0}={}){
 const cells=rivals?12:2;
 const data=buildCellData({features:Array.from({length:cells},(_,id)=>({
  properties:{id,type:'land',neighbors:[id-1,id+1].filter(n=>n>=0&&n<cells)},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))});
 const world=foundation(data,1180);
 world.geography={resources:()=>({radius:world.radius,point({lon,lat},{ids}){
  return productive&&ids.has('oak')?[{id:'oak',density:9000,habitat:'land',stockKey:stockKey(lon,lat,world.radius,100)}]:[];
 }})};
 let state=command(null,{type:'initialize',id:'equipment-targets',seed:83,stockResolutionM:100},world);
 const run=(type,extra={})=>state=command(state,{type,...extra},world);
 run('found',{cell:0,nation:'Banks',capital:'Haven',color:'#79ac91',rivals});
 // Keep the test local to equipment and transport instead of replaying research.
 state={...state,nations:state.nations.map(nation=>({...nation,knowledge:[...nation.knowledge,'wedges','axes']}))};
 const town=state.settlements[0],point=(from,dist,bearing=90)=>destination(from.position,dist,bearing,world.radius);
 const forest=(support,dist=220)=>{
  run('place-entity',{definitionId:'wood-gathering',settlementId:support.id,
   position:point(support,dist),region:{type:'circle',radiusM:160},resourceTargets:['oak']});
  const site=state.facilities.at(-1);
  run('assign-workers',{holderId:site.id,workers:6});
  return site;
 };
 return {run,town,forest,point,world,actAs(owner,action){
  const playerId=state.playerId;state={...state,playerId:owner};
  try{return action();}finally{state={...state,playerId};}
 },
  advance:(days=1)=>state=advanceCampaign(state,days,world),
  reload:()=>state=restore(JSON.parse(JSON.stringify(state)),world),
  deposit:(town,amount)=>run('deposit-goods',{resourceId:good,inventoryId:inventoryId(town.id),amount}),
  depositWorn:(town,remaining)=>{
   const id=inventoryId(town.id),inventory=depositParcel(state.inventories[id],good,1,[{remaining,count:1}]);
   state={...state,inventories:{...state.inventories,[id]:inventory}};
  },
  free:town=>availableQuantity(state.inventories[inventoryId(town.id)],good),
  report:(site,options)=>equipmentReport(state,site,rule,world.radius,options),
  target:(site,units)=>run('set-equipment-target',{id:site.id,good,units}),
  equip:(site,units)=>run('set-equipment',{id:site.id,good,units}),
  get state(){return state;}
 };
}

test('opt-in target respects local spares, crew changes, and the disabled policy',()=>{
 const f=fixture(),site=f.forest(f.town);
 assert.equal(f.report(site).target,null);
 f.deposit(f.town,5);
 f.advance();
 assert.equal(f.report(site).units,0,'Never equip a crew that has not opted in');
 f.target(site,4);
 assert.equal(f.report(site).units,4);
 assert.equal(f.free(f.town),1);
 f.run('assign-workers',{holderId:site.id,workers:2});
 assert.equal(f.report(site).target,4);
 assert.equal(f.report(site).units,2);
 assert.equal(f.free(f.town),3);
 f.run('assign-workers',{holderId:site.id,workers:6});
 f.advance();
 assert.equal(f.report(site).units,4);
 f.target(site,3);
 assert.equal(f.report(site).units,3,'Turning the target down releases physical axes');
 assert.equal(f.free(f.town),2);
 f.target(site,null);
 assert.equal(f.report(site).units,3,'Stopping automation does not unequip the crew');
 f.equip(site,1);
 f.advance();
 assert.equal(f.report(site).units,1);
 assert.equal(f.free(f.town),4);
 f.reload();
 assert.equal(f.report(site).target,null);
});

test('two opted-in crews share newly available axes without touching other holds',()=>{
 const f=fixture(),a=f.forest(f.town),b=f.forest(f.town,500);
 f.target(a,3);f.target(b,3);
 f.deposit(f.town,3);
 f.run('reserve-goods',{inventoryId:inventoryId(f.town.id),resourceId:good,amount:1,
  requester:{type:'project',id:'other-project'},purpose:'Held for another job'});
 f.advance();
 assert.equal(f.report(a).units,1);
 assert.equal(f.report(b).units,1);
 assert.equal(f.free(f.town),0);
 assert.equal(f.state.inventories[inventoryId(f.town.id)].goods[good],3);
 f.reload();
 assert.equal(f.report(b).target,3);
 assert.throws(()=>f.target(a,100),/valid local equipment target/);
 const corrupt=structuredClone(f.state);
 corrupt.equipmentTargets[a.id][good]=100;
 assert.throws(()=>restore(corrupt,f.world));
 // Removing a site clears its automatic target as well as its stock hold.
 f.run('assign-workers',{holderId:a.id,workers:0});
 f.run('remove-entity',{id:a.id});
 assert.equal(f.state.equipmentTargets[a.id],undefined);
 f.reload();
});

test('remote spares fill a target only after physically unloading and survive reload',()=>{
 const f=fixture(),origin=f.town;
 f.run('place-entity',{definitionId:'settlement',position:f.point(origin,7000),name:'Upland'});
 const outpost=f.state.settlements[1];
 f.run('send-founders',{originId:origin.id,destinationId:outpost.id,population:22,foodDays:7});
 const remote=f.forest(outpost);
 f.deposit(origin,2);
 f.target(remote,2);
 assert.equal(equipmentFactor(f.state,remote,6),1);
 f.run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:good,targetLoad:2,workers:1});
 f.advance();
 assert.equal(f.state.transportRoutes[0].trip.cargo,2);
 assert.equal(f.report(remote).units,0);
 f.reload();
 f.advance();
 assert.equal(f.report(remote).units,2);
 assert.equal(f.free(outpost),0);
 assert.equal(f.state.inventories[inventoryId(outpost.id)].goods[good],2);
 assert.equal(f.free(origin),0);
 assert.equal(equipmentFactor(f.state,remote,6),1.06);
 f.reload();
 assert.equal(f.report(remote).target,2);
 f.run('assign-workers',{holderId:remote.id,workers:0});
 f.run('associate-entity',{id:remote.id,associationMode:'manual',settlementId:origin.id});
 assert.equal(f.state.equipmentTargets[remote.id],undefined,'Changing supporting town clears opt-in');
 assert.equal(f.free(outpost),2,'Returning axes never ships them to a new town');
});

test('actual cutting wears held axes and return, reload, and re-equip cannot make them new',()=>{
 const f=fixture({productive:true}),site=f.forest(f.town);
 const max=conditionMax(good);
 f.deposit(f.town,1);
 f.depositWorn(f.town,42000);
 f.equip(site,2);
 const browse=f.report(site).condition;
 assert.deepEqual(browse,[{remaining:max,count:1},{remaining:42000,count:1}]);
 f.advance();
 const used=f.state.worksiteActivity[site.id].calculation.extractionHours;
 assert.ok(used>0);
 const wear=Math.round(used/6*conditionTicksPerHour);
 const after=f.report(site).condition;
 assert.deepEqual(after,[{remaining:max-wear,count:1},{remaining:42000-wear,count:1}]);
 f.equip(site,0);
 assert.deepEqual(f.state.inventories[inventoryId(f.town.id)].conditions[good],[...after].reverse());
 f.reload();
 f.equip(site,2);
 assert.deepEqual(f.report(site).condition,after);
});

test('a hauling-only shift does not wear tools',()=>{
 const f=fixture(),site=f.forest(f.town,3000);
 f.deposit(f.town,1);
 f.equip(site,1);
 f.run('deposit-goods',{inventoryId:inventoryId(site.id),resourceId:'oak-logs',amount:1});
 f.advance();
 const {extractionHours,haulingHours}=f.state.worksiteActivity[site.id].calculation;
 assert.equal(extractionHours,0);
 assert.ok(haulingHours>0);
 assert.deepEqual(f.report(site).condition,[{remaining:conditionMax(good),count:1}]);
});

test('an outpost exhausts a physically shipped axe and replaces it only after a new delivery',()=>{
 const f=fixture({productive:true}),origin=f.town;
 f.run('place-entity',{definitionId:'settlement',position:f.point(origin,7000),name:'Upland'});
 const outpost=f.state.settlements[1];
 f.run('send-founders',{originId:origin.id,destinationId:outpost.id,population:22,foodDays:7});
 const remote=f.forest(outpost);
 f.depositWorn(origin,20);
 f.target(remote,1);
 f.run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:good,targetLoad:1,workers:1});
 f.advance();
 assert.equal(f.report(remote).units,0);
 assert.deepEqual(f.state.transportRoutes[0].trip.condition,[{remaining:20,count:1}]);
 f.reload();
 f.advance();
 assert.deepEqual(f.report(remote).condition,[{remaining:20,count:1}]);
 f.advance();
 assert.equal(f.report(remote).units,0);
 assert.equal(f.report(remote).target,1);
 assert.equal(f.state.inventories[inventoryId(outpost.id)].goods[good],undefined);
 let losses=()=>f.state.transactions.filter(row=>row.resourceId===good&&row.reason==='loss');
 assert.equal(losses().length,1);
 assert.equal(losses()[0].amount,1);
 f.reload();
 f.advance();
 assert.equal(equipmentFactor(f.state,remote,6),1);
 assert.ok(f.state.worksiteActivity[remote.id].calculation.extractionHours>0,'Base work continues with no axes');
 f.deposit(origin,1);
 for(let i=0;i<4&&f.report(remote).units===0;i++)f.advance();
 assert.deepEqual(f.report(remote).condition,[{remaining:conditionMax(good),count:1}]);
 assert.equal(f.free(origin),0);
 assert.equal(f.free(outpost),0);
 assert.equal(losses().length,1);
 f.reload();
});


test('one loose spare does not cover both crews with nearly spent tools',()=>{
 const f=fixture(),a=f.forest(f.town),b=f.forest(f.town,500);
 const edge=conditionMax(good)/5;
 for(let i=0;i<4;i++)f.depositWorn(f.town,edge);
 f.depositWorn(f.town,edge+1);
 f.equip(a,2);
 f.equip(b,3);
 f.deposit(f.town,2);
 f.run('reserve-goods',{inventoryId:inventoryId(f.town.id),resourceId:good,amount:1,
  requester:{type:'project',id:'reserved-spare'},purpose:'Reserved, not available'});
 const report=site=>f.report(site,{replacement:true}).replacement;
 const emptyInbound={inTransit:0,blocked:0,nextArrivalDays:null,route:null};
 const short={thresholdPercent:20,nearBreak:2,sharedNearBreak:4,localFree:1,shortfall:3,inbound:emptyInbound};
 assert.equal(f.report(a).replacement,undefined,'Do not calculate the readout in the simulation path');
 assert.deepEqual(report(a),short);
 assert.deepEqual(report(b),short,'Each crew is looking at the same spare pool');
 f.reload();
 assert.deepEqual(report(a),short);
 f.deposit(f.town,3);
 assert.deepEqual(report(a),{...short,localFree:4,shortfall:0,inbound:null});
});

test('an unfilled equipment target can see a still-travelling shipment after the tool breaks',()=>{
 const f=fixture({productive:true}),origin=f.town;
 f.run('place-entity',{definitionId:'settlement',position:f.point(origin,7000),name:'Upland'});
 const outpost=f.state.settlements[1];
 f.run('send-founders',{originId:origin.id,destinationId:outpost.id,population:22,foodDays:7});
 const site=f.forest(outpost);
 f.depositWorn(outpost,20);
 f.target(site,1);
 f.deposit(origin,1);
 f.run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:good,targetLoad:1,workers:1});
 const view=()=>f.report(site,{replacement:true});
 assert.equal(view().replacement.shortfall,1);
 assert.equal(view().replacement.inbound.inTransit,0,'A planned route has no physical cargo');
 f.advance();
 assert.equal(view().units,0);
 assert.equal(view().replacement.shortfall,0,'No tools still worn because the old tool broke');
 assert.equal(view().replacement.localFree,0);
 assert.equal(view().replacement.inbound.inTransit,1);
 assert.equal(view().replacement.inbound.nextArrivalDays,1);
 f.reload();
 f.advance();
 assert.equal(view().units,1);
 assert.equal(view().replacement.inbound,null,'Replacement has physically arrived and been allocated');
});

test('AI equipment targets and later replenishment preserve owner-local reservations through reload',()=>{
 const f=fixture({rivals:1}),foreign=f.state.settlements.find(t=>t.ownerId!==f.state.playerId);
 assert.ok(foreign);
 const site=f.actAs(foreign.ownerId,()=>f.forest(foreign));
 assert.throws(()=>f.target(site,3),/compatible worksite/,'Player cannot equip an AI crew directly');
 f.actAs(foreign.ownerId,()=>f.target(site,3));
 assert.equal(f.report(site).target,3);
 f.reload(); // Foreign target with no local axes is still a valid save.
 f.deposit(f.town,2);
 f.advance();
 assert.equal(f.report(site).units,0,'The rival cannot borrow player axes');
 f.actAs(foreign.ownerId,()=>f.deposit(foreign,2));
 f.advance();
 assert.equal(f.report(site).units,2);
 assert.equal(f.free(f.town),2);
 assert.equal(f.free(foreign),0);
 f.reload();
 f.run('place-entity',{definitionId:'stockpile',position:f.point(f.town,600)});
 assert.equal(f.report(site).target,3,'Unrelated player geography cannot clear a rival target');
 f.actAs(foreign.ownerId,()=>f.run('assign-workers',{holderId:site.id,workers:0}));
 assert.equal(f.report(site).units,0);
 assert.equal(f.free(foreign),2);
 f.reload();
});
