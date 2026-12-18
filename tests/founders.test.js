import {foundingCampShelter} from '../src/definitions/housing.js';
import {synchronizePopulationDynamics} from '../src/simulation/population.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCellData} from '../src/world/cell-data.js';
import {foundation} from '../src/simulation/foundation.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {aggregateCohorts,cohortTotal,eligibleWorkers} from '../src/simulation/demographics.js';
import {foundingPartyPlan} from '../src/simulation/founders.js';
import {workforceSummary} from '../src/simulation/economy.js';

function setup(){
 const coords=[[-.08,-.08],[.08,-.08],[.08,.08],[-.08,.08],[-.08,-.08]];
 const world=foundation(buildCellData({features:[{properties:{id:34,type:'land',height:25,neighbors:[99]},
  geometry:{type:'Polygon',coordinates:[coords]}},{properties:{id:99,type:'land',height:25,neighbors:[34]},geometry:{type:'Polygon',coordinates:[coords.map(([x,y])=>[x+.16,y])]}}]}),1180);
 let state=command(null,{type:'initialize',seed:37,id:'founders'},world);
 state=command(state,{type:'found',nation:'River League',color:'#456789',capital:'Haven',cell:34},world);
 state=command(state,{type:'place-entity',definitionId:'settlement',position:[.02,0],name:'Ridge'},world);
 const [origin,destination]=state.settlements;
 const send=(candidate=state,options={})=>command(candidate,{type:'send-founders',originId:origin.id,
  destinationId:destination.id,population:12,foodDays:7,...options},world);
 return {state,world,origin,destination,send};
}
const apples=(state,town)=>state.inventories['inventory:'+town.id].goods['dried-apples']??0;
test('founders transfer real cohorts and provisions with no new resources',()=>{
 const {state,world,origin,destination,send}=setup();
 const preview=foundingPartyPlan(state,origin,12);
 assert.equal(foundingPartyPlan(state,origin,cohortTotal(origin.cohorts)),null);
 assert.equal(foundingPartyPlan(state,origin,2.5),null);
 const next=send(),[source,outpost]=next.settlements;
 assert.deepEqual(preview.party,outpost.cohorts);
 assert.deepEqual(preview.remaining,source.cohorts);
 assert.equal(preview.workersMoving,eligibleWorkers(outpost.cohorts,state.laborPolicy));
 assert.equal(preview.workersRemaining,eligibleWorkers(source.cohorts,state.laborPolicy));
 assert.equal(preview.residentsRemaining,cohortTotal(source.cohorts));
 assert.equal(cohortTotal(outpost.cohorts),12);
 assert.equal(cohortTotal(source.cohorts),cohortTotal(origin.cohorts)-12);
 assert.deepEqual(aggregateCohorts(next.settlements),origin.cohorts);
 assert.equal(apples(next,origin)+apples(next,destination),apples(state,origin));
 assert.ok(apples(next,destination)>0);
 assert.equal(outpost.housing,foundingCampShelter);
 assert.ok(outpost.housing<12,'An outpost does not receive permanent shelter for its entire founding party');
 assert.throws(()=>send(next),/empty owned outpost/);
 assert.deepEqual(restore(next,world),next);
});
test('failed provisions leave the source population and stock unchanged',()=>{
 const {state,world,origin,send}=setup();
 const drained=command(state,{type:'withdraw-goods',inventoryId:'inventory:'+origin.id,
  resourceId:'dried-apples',amount:apples(state,origin)},world);
 const before=structuredClone(drained);
 assert.throws(()=>send(drained),/not enough unreserved food/);
 assert.deepEqual(drained,before);
});
test('existing route crews and shipments use the same workforce and persist through campaign restore',()=>{
 const {world,origin,destination,send}=setup();
 let state=send();
 const unassigned=workforceSummary(state,state.settlements[0]).unassigned;
 state=command(state,{type:'configure-route',originId:origin.id,destinationId:destination.id,
  resourceId:'dried-apples',workers:unassigned,targetLoad:10},world);
 assert.equal(workforceSummary(state,state.settlements[0]).unassigned,0);
 assert.throws(()=>command(state,{type:'correct-entity',id:destination.id,position:[.0201,0]},world),/supply routes/);
 state=advanceCampaign(state,1,world);
 assert.equal(state.transportRoutes[0].trip.phase,'outbound');
 // Move all adults out of working age while preserving the surviving population.
 const town=state.settlements[0];
 const retired={...town,cohorts:{70:cohortTotal(town.cohorts)}};
 state=synchronizePopulationDynamics(state,{...state,settlements:[retired,state.settlements[1]]});
 state=restore(JSON.parse(JSON.stringify(state)),world);
 assert.equal(state.transportRoutes[0].trip.cargo,10);
 assert.equal(workforceSummary(state,state.settlements[0]).overcommitted,unassigned);
 state=advanceCampaign(state,1,world);
 assert.equal(state.transportRoutes[0].trip.phase,'returning');
 assert.equal(state.meals[destination.id].delivered['dried-apples'],10);
 state=advanceCampaign(state,1,world);
 assert.equal(state.transportRoutes[0].workers,0);
 assert.equal(workforceSummary(state,state.settlements[0]).assigned,0);
});
