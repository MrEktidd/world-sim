import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord,found} from '../scripts/benchmark-food-labour.mjs';
import {startingSites,startingSiteSteps} from '../src/game-ui/starting-sites.js';

test('starting sites are legal, distinct, repeatable and advisory',()=>{
 const {world,edits:{simulation:state}}=landRecord;
 const before=structuredClone(state);
 const pending=startingSiteSteps(state,world);
 assert.equal(pending.next().done,false);
 pending.return();
 assert.equal(pending.next().done,true);
 assert.deepEqual(state,before);
 const sites=startingSites(state,world);
 assert.equal(sites.length,4);
 assert.equal(new Set(sites.map(site=>site.id)).size,4);
 assert.deepEqual(sites,startingSites(state,world));
 for(const site of sites)assert.ok(found(landRecord,site.id).playerId);
 assert.deepEqual(state,before);
 const empty=startingSites(state,{...world,geography:null});
 assert.ok(empty.every(site=>!site.value));
 assert.deepEqual(startingSites({...state,owners:Object.fromEntries(Array.from(world.cells.data.ids,id=>[id,'private']))},world),[]);
});

import {nearbyGrounds} from '../src/game-ui/nearby-grounds.js';
test('nearby surveys yield to cancellation, project real crews and leave the campaign unchanged',()=>{
 const state=found(landRecord,529),town=state.settlements[0],before=structuredClone(state);
 for(const id of ['food-gathering','wood-gathering','stone-gathering']){
  const survey=nearbyGrounds(state,landRecord.world,town,id);
  for(let i=0;i<24;i++)assert.equal(survey.next().done,false);
  let step;
  do{step=survey.next();}while(!step.done);
  assert.ok(step.value.length>0&&step.value.length<=3);
  for(const row of step.value)assert.ok(row.first>=1&&row.hours>0&&row.rate>=0&&row.workers>=3);
 }
 const cancelled=nearbyGrounds(state,landRecord.world,town,'food-gathering');
 cancelled.next();cancelled.return();
 assert.equal(cancelled.next().done,true);
 assert.deepEqual(state,before);
});
