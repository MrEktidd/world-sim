import test from 'node:test';
import assert from 'node:assert/strict';
import {governmentDetail,governmentHeadlineSummary,governmentHeadlineKey,normalizeGovernmentHeadline,loadGovernmentHeadline,saveGovernmentHeadline} from '../src/game-ui/gamebar-government.js';
import {prepared,world} from './fixtures/regional-seat-campaign.mjs';

test('government preference is validated, persisted and isolated by nation and project',()=>{
 const prior=globalThis.localStorage,stored=new Map();
 globalThis.localStorage={getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)};
 try{
  assert.equal(normalizeGovernmentHeadline('bogus'),'stage');
  assert.equal(loadGovernmentHeadline('a','nation'),'stage');
  saveGovernmentHeadline('a','nation','districts');
  assert.deepEqual(JSON.parse(stored.get(governmentHeadlineKey('a','nation'))),{headline:'districts'});
  assert.equal(loadGovernmentHeadline('a','nation'),'districts');
  assert.equal(loadGovernmentHeadline('b','nation'),'stage');
  assert.equal(loadGovernmentHeadline('a','another'),'stage');
  stored.set(governmentHeadlineKey('c','nation'),JSON.stringify({headline:'programs'}));
  assert.equal(loadGovernmentHeadline('c','nation'),'programs');
 }finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});

test('government capacity and seats use real territorial authority and verified live state',()=>{
 const f=prepared(),context=()=>({state:f.state,world,nation:f.state.nations.find(n=>n.id===f.state.playerId)});
 assert.equal(governmentHeadlineSummary(context(),'stage').value,'Commonwealth');
 const plan=f.seat();
 assert.ok(plan.ready);
 f.commission(plan);
 const summary=governmentHeadlineSummary(context(),'districts');
 assert.match(summary.value,/\/ 17$/);
 const rows=governmentDetail(context()).rows;
 assert.match(rows.find(row=>row[2]==='seats')[1].text,/1 operational · 1\/3 seats/);
 assert.equal(governmentHeadlineSummary(context(),'programs').value,'0/3 programs');
 assert.equal(rows.filter(row=>row[2]?.startsWith('program:')).length,3);
 f.act({type:'assign-workers',holderId:f.office,workers:0});
 assert.match(governmentHeadlineSummary(context(),'districts').value,/\/ 13$/);
 assert.match(governmentDetail(context()).rows.find(row=>row[2]==='seats')[1].text,/0 operational · 1\/3 seats/);
});
