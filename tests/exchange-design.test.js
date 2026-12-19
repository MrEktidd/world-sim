import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {assessNation} from '../src/simulation/economic-assessment.js';
import {distributionPlans} from '../src/simulation/distribution-plans.js';
import {localDecision,responsibilities} from '../src/simulation/administration.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const width=24,height=6,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args={})=>state=command(state??null,{type,...args},world);
 act('initialize',{id:'exchange-aid',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:0});
 const home=state.settlements[0];
 const settle=(name,meters,bearing,population=12)=>{
  act('place-entity',{definitionId:'settlement',name,position:destination(home.position,meters,bearing,world.radius)});
  const town=state.settlements.at(-1);
  act('send-founders',{originId:home.id,destinationId:town.id,population,foodDays:0});
  return town;
 };
 const put=(town,resourceId,amount)=>act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount,ownerId:town.ownerId,reason:'initialization'});
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const know=(...ids)=>state={...state,nations:state.nations.map(nation=>({...nation,knowledge:[...new Set([...nation.knowledge,...ids])]}))};
 const live=town=>state.settlements.find(row=>row.id===town.id);
 return {act,home,settle,put,tick,know,live,world,get state(){return state;}};
}

const policy=(roles,carriers,keepFree=0)=>({roles,carriers,keepFree,priority:'food'});

test('nominal inbound reserves cannot hide a meal shortage before arrival',()=>{
 const f=fixture(),ridge=f.settle('Ridge',45000,Math.PI/2,12);
 f.act('set-economic-plan',{townId:ridge.id,foodDays:7});
 f.act('configure-route',{originId:f.home.id,destinationId:ridge.id,resourceId:'dried-apples',
  workers:5,priority:'high',targetLoad:72,minLoad:0,stockTarget:72,originReserve:0});
 f.tick();
 const report=assessNation(f.state,f.world).byId.get(ridge.id).food;
 assert.ok(report.incoming>=report.target,'the committed load would otherwise cover the reserve target');
 assert.equal(report.forecast.firstShortage,1);
 assert.ok(distributionPlans(f.state,f.world,{townId:ridge.id}).some(plan=>plan.kind==='food'&&plan.shortage===1));
});

test('delegated routes require authority at both ends and respect the smaller carrier cap',()=>{
 const f=fixture(),ridge=f.settle('Ridge',4000,Math.PI/2);
 f.know('record-keeping','charters');
 f.act('set-economic-plan',{townId:ridge.id,foodDays:90});
 const decide=()=>localDecision(f.state,f.world,f.live(ridge),f.live(ridge).administration);
 f.act('set-administration',{townId:ridge.id,policy:policy(['supply'],6)});
 assert.equal(decide(),null,'the shipping town has not granted authority');
 f.act('set-administration',{townId:f.home.id,policy:policy(['supply'],0)});
 assert.equal(decide(),null,'a shipping cap of zero grants no carriers');
 const unassigned=workforceSummary(f.state,f.live(f.home)).unassigned;
 f.act('set-administration',{townId:f.home.id,policy:policy(['supply'],2,unassigned)});
 assert.equal(decide(),null,'protected free workers cannot be assigned to a route');
 f.act('set-administration',{townId:f.home.id,policy:policy(['supply'],1,unassigned-2)});
 const one=decide();
 assert.equal(one?.type,'configure-route');
 assert.equal(one.workers,1,'a large request shrinks to fit the shipping permission');
 const proposed=distributionPlans(f.state,f.world,{townId:ridge.id}).find(row=>row.cargo);
 assert.equal(proposed.days,1);
 assert.equal(proposed.firstDeliveryDay,2,'a fresh route dispatches after the next meal');
 assert.equal(proposed.missedMeals,true);
 f.act('set-administration',{townId:f.home.id,policy:policy(['supply'],6,unassigned-2)});
 const two=decide();
 assert.equal(two.workers,2,'the protected worker reserve reduces the allowed staffing');
 f.act('set-administration',{townId:ridge.id,policy:policy(['supply'],1)});
 assert.equal(decide().workers,1,'the receiving permission is also a ceiling');
});

test('old equipment delegation remains readable but cannot opt new sites into equipment',()=>{
 const f=fixture();
 f.know('record-keeping','charters','axes');
 assert.ok(!responsibilities.some(([role])=>role==='equipment'));
 assert.throws(()=>f.act('set-administration',{townId:f.home.id,policy:policy(['equipment'],0)}),/valid limits/);
 const saved=structuredClone(f.state);
 saved.settlements[0].administration=policy(['equipment'],0);
 const restored=restore(saved,f.world),town=restored.settlements[0];
 const site={id:'equipped-by-choice',definitionId:'wood-gathering',settlementId:town.id,ownerId:town.ownerId,lifecycle:'established'};
 const staffed={...restored,facilities:[...restored.facilities,site],assignments:{...restored.assignments,[site.id]:{workers:2}}};
 assert.equal(localDecision(staffed,f.world,town,town.administration),null);
 assert.equal(localDecision(staffed,f.world,town,town.administration,{rivalEquipment:true})?.type,'set-equipment-target',
  'rival decisions keep the old equipment behavior');

});
