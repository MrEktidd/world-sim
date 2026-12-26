import test from 'node:test';
import assert from 'node:assert/strict';
import {commerceSnapshot,normalizeCommerceDisplay} from '../src/game-ui/gamebar-commerce.js';

const fixture=()=>({day:100,playerId:'p',nations:[{id:'p',name:'Player'},{id:'a',name:'Amber'},{id:'b',name:'Birch'},{id:'hidden',name:'Secret'}],
 settlements:[{id:'pt',ownerId:'p'},{id:'at',ownerId:'a'},{id:'bt',ownerId:'b'},{id:'ht',ownerId:'hidden'}],
 council:{relations:{a:{tradePact:true},b:{tradePact:false,embargo:true}},
 contracts:[{key:'a',paused:false},{key:'b',paused:false},{key:'a',paused:true}],
 missions:[{action:'trade',key:'a',cargo:[{from:'pt',to:'at',id:'pine-logs',amount:3},{from:'at',to:'pt',id:'stone',amount:4}]},
  {action:'trade',key:'b',returning:true,cargo:[{from:'pt',to:'bt',id:'pine-logs',amount:5}]},
  {action:'trade',key:'a',blocked:true,cargo:[{from:'pt',to:'at',id:'pine-logs',amount:1}]},
  {action:'trade',key:'a',actorId:'b',cargo:[{from:'at',to:'bt',id:'stone',amount:10}]},
  {action:'trade',key:'hidden',cargo:[{from:'pt',to:'ht',id:'stone',amount:8}]}],
 tradeHistory:[{key:'a',day:99,give:'pine-logs',q:6,get:'stone',k:3},
  {key:'a',day:3,give:'pine-logs',q:999,get:'stone',k:999},
  {key:'b',day:80,give:'stone',q:2,get:'pine-logs',k:9},
  {key:'a',day:80,actorId:'b',give:'stone',q:10,get:'pine-logs',k:10}]}});

test('Commerce snapshot is a player-only physical exchange ledger with watch filtering',()=>{
 const s=fixture(),all=commerceSnapshot(s);
 assert.deepEqual(all.totals,{agreements:1,caravans:1,partners:2,completed:2,suspended:2,disrupted:2});
 assert.deepEqual(all.partners.map(p=>p.id),['a','b']);
 const pine=all.goods.find(g=>g.id==='pine-logs'),stone=all.goods.find(g=>g.id==='stone');
 assert.deepEqual(pine,{id:'pine-logs',imports:9,exports:6,inbound:0,outbound:4});
 assert.deepEqual(stone,{id:'stone',imports:3,exports:2,inbound:4,outbound:0});
 const only=commerceSnapshot(s,['a','hidden']);
 assert.deepEqual(only.selected.map(p=>p.id),['a']);
 assert.equal(only.totals.completed,1);
 assert.equal(only.goods.find(g=>g.id==='pine-logs').imports,0);
 assert.equal(commerceSnapshot(s,[]).totals.partners,0);
});
test('Commerce preferences normalize bad fields, duplicates and explicit empty watchlists',()=>{
 assert.deepEqual(normalizeCommerceDisplay({headline:'bogus',fields:['bogus','completed','completed'],watch:['a','a',null],goods:false}),
  {headline:'caravans',fields:['completed'],watch:['a'],goods:false});
 assert.deepEqual(normalizeCommerceDisplay({fields:[],watch:[]}).fields,['caravans']);
 assert.deepEqual(normalizeCommerceDisplay({watch:[]}).watch,[]);
 assert.equal(normalizeCommerceDisplay().watch,null);
});

test('Commerce fixture displays two earned contacts and actual completed and in-flight trade',async()=>{
 const {commerceFixture}=await import('./commerce-gamebar-fixture.mjs');
 const {report}=commerceFixture();
 assert.equal(report.totals.agreements,2);
 assert.equal(report.totals.partners,2);
 assert.ok(report.totals.completed>=4);
 assert.equal(report.goods.find(g=>g.id==='housewares').outbound,4);
});

test('restrictions and war immediately suspend agreements and commercial obligations before dispatch retry',async()=>{
 const {commercialObligations}=await import('../src/simulation/council.js');
 const {contractSuspension}=await import('../src/simulation/exchange.js');
 const deal={key:'a',from:'pt',to:'at',give:'pine-logs',q:3,get:'stone',k:4,interval:30,due:125,paused:false};
 const base=fixture(),state={...base,council:{...base.council,contracts:[deal]}};
 assert.equal(contractSuspension(state,deal),null);
 assert.equal(commercialObligations(state).length,2);
 assert.equal(commerceSnapshot(state).totals.agreements,1);
 const restricted={...state,council:{...state.council,relations:{...state.council.relations,a:{tradePact:true,exportBlocked:['pine-logs']}}}};
 assert.equal(contractSuspension(restricted,deal),'Export restricted');
 assert.equal(commercialObligations(restricted).length,0);
 assert.equal(commerceSnapshot(restricted).totals.agreements,0);
 assert.equal(commerceSnapshot(restricted).totals.suspended,1);
 const wartime={...state,military:{wars:[{key:JSON.stringify(['a','p']),status:'war'}]}};
 assert.equal(contractSuspension(wartime,deal),'At war');
 assert.equal(commercialObligations(wartime).length,0);
 assert.equal(commerceSnapshot(wartime).totals.agreements,0);
 assert.equal(commerceSnapshot(wartime).totals.suspended,1);
 const retry={...state,council:{...state.council,contracts:[{...deal,lastSkip:'Insufficient stock'}]}};
 assert.equal(commercialObligations(retry).length,2,'Transient shortage must not switch off managed production');
 assert.equal(commerceSnapshot(retry).totals.suspended,1);
});
