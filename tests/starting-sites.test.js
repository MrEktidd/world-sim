import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord,found} from '../scripts/benchmark-food-labour.mjs';
import {startingSites} from '../src/game-ui/starting-sites.js';

test('starting sites are legal, distinct, repeatable and advisory',()=>{
 const {world,edits:{simulation:state}}=landRecord;
 const before=structuredClone(state);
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
