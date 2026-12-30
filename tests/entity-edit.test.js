import assert from 'node:assert/strict';
import test from 'node:test';
import {withRemainingResearch} from './research-fixture.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({properties:{id,type:'land',neighbors:[1-id]},geometry:{
  type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]
 }}))}),1180);
 let state=command(null,{type:'initialize',id:'entity-edit',seed:13},world);
 const run=(type,input={})=>state=command(state,{type,...input},world);
 run('found',{cell:0,nation:'Vale',capital:'Haven',color:'#446688'});
 const capital=state.settlements[0],store=inventoryId(capital.id);
 const point=(meters,bearing=0)=>destination(capital.position,meters,bearing,world.radius);
 const place=(definitionId,position,input={})=>{
  run('place-entity',{definitionId,position,...input});return state.facilities.at(-1).id;
 };
 return {world,run,capital,store,point,place,tick:(days=1)=>state=advanceCampaign(state,days,world),
  get state(){return state;},
  unlockCultivation(){run('start-research',{id:'cultivation'});state=withRemainingResearch(state,'cultivation',8);
   state=advanceCampaign(state,1,world);run('claim-research-supplies',{id:'cultivation'});},
  roundTrip(){assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),world),state);}
 };
}
function unchangedOutside(before,after,changed){
 for(const [key,value] of Object.entries(before))if(!changed.includes(key))assert.equal(after[key],value,key+' reference changed');
}

test('rename is owner-only metadata; no placement or economic side effects',()=>{
 const f=fixture();
 const id=f.place('food-gathering',f.point(220),{region:{type:'circle',radiusM:90},resourceTargets:['blueberries']});
 f.run('assign-workers',{holderId:id,workers:2});f.tick();
 const prior=f.state,site=prior.facilities.find(row=>row.id===id);
 const after=f.run('rename-entity',{id,name:'  Autumn grove  '});
 unchangedOutside(prior,after,['facilities','events']);
 assert.deepEqual(after.facilities.find(row=>row.id===id),{...site,name:'Autumn grove'});
 assert.equal(after.events.at(-1).previousName,site.name);
 f.roundTrip();
 assert.equal(f.run('rename-entity',{id,name:'Autumn grove'}),after);
 assert.throws(()=>f.run('rename-entity',{id,name:'  '}),/1–60 characters/);
 assert.throws(()=>f.run('rename-entity',{id,name:'x'.repeat(61)}),/1–60 characters/);
 assert.throws(()=>command({...after,playerId:'another-nation'}, {type:'rename-entity',id,name:'Spoof',ownerId:site.ownerId},f.world),/Only your own/);
 const old=f.state;
 f.run('rename-entity',{id:f.capital.id,name:'New Harbour'});
 unchangedOutside(old,f.state,['events','settlements']);
 assert.equal(f.state.nations[0].capitalId,f.capital.id);
 assert.equal(f.state.settlements[0].name,'New Harbour');
 f.roundTrip();
});

test('rename leaves funded production and active crop cycles intact',()=>{
 const f=fixture();
 const workshop=f.place('woodworking-shelter',f.point(150,1));
 f.run('queue-construction',{id:workshop});f.run('assign-workers',{holderId:workshop,workers:2});f.tick(3);
 f.run('deposit-goods',{inventoryId:f.store,resourceId:'oak-logs',amount:1});
 f.run('set-facility-recipe',{id:workshop,recipeId:'saw-oak'});f.tick();
 const before=f.state,paid=before.facilities.find(row=>row.id===workshop);
 assert.ok(paid.batch,'Expected a funded in-progress two-day batch');
 f.run('rename-entity',{id:workshop,name:'Saw mill'});
 unchangedOutside(before,f.state,['events','facilities']);
 assert.equal(f.state.facilities.find(row=>row.id===workshop).batch,paid.batch);
 f.roundTrip();
 f.unlockCultivation();
 const farm=f.place('farm',f.point(500),{region:{type:'circle',radiusM:55}});
 f.run('sow-farm',{id:farm});
 const cultivating=f.state;
 assert.ok(cultivating.farmCycles[farm]);
 f.run('rename-entity',{id:farm,name:'Harvest field'});
 unchangedOutside(cultivating,f.state,['events','facilities']);
 assert.throws(()=>f.run('edit-worksite',{id:farm,region:{type:'circle',radiusM:45}}),/active crop/);
 f.roundTrip();
});

test('direct target changes validate existing region, retain identity and field goods',()=>{
 const f=fixture();
 const id=f.place('food-gathering',f.point(220),{region:{type:'circle',radiusM:90},resourceTargets:['blueberries']});
 f.run('deposit-goods',{inventoryId:inventoryId(id),resourceId:'blueberries-crop',amount:3});
 const before=f.state,site=before.facilities.find(row=>row.id===id);
 assert.throws(()=>f.run('edit-worksite',{id,resourceTargets:['oak']}),/eligible/);
 assert.throws(()=>f.run('edit-worksite',{id,resourceTargets:['apples','apples']}),/eligible/);
 const next=f.run('edit-worksite',{id,resourceTargets:['apples'],associationMode:site.associationMode,settlementId:site.settlementId,supportId:site.supportId??null});
 assert.deepEqual(next.facilities.find(row=>row.id===id),{...site,resourceTargets:['apples']});
 assert.equal(next.inventories[inventoryId(id)].goods['blueberries-crop'],3);
 assert.deepEqual(next.assignments,before.assignments);
 assert.equal(next.random,before.random);
 f.roundTrip();
});
