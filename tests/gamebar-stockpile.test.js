import test from 'node:test';
import assert from 'node:assert/strict';
import {registry} from '../src/resources/registry.js';
import {goods} from '../src/definitions/dawn.js';
import {stockpileKindCount,stockpileRates,stockpileSnapshot,trackedStockpileIds,normalizedStockpileWatch} from '../src/game-ui/gamebar-stockpile.js';
const state = ({day=8,goods:stored={'dried-apples':10,'stone':2},daily={}}={}) => ({
 id:'campaign',playerId:'our-nation',day,
 inventories:{
  our:{id:'our',ownerId:'our-nation',goods:stored,reservations:{}},
  their:{id:'their',ownerId:'rival',goods:{'dried-apples':1000,'gold-ore':500},reservations:{}}
 },
 economicHistory:{daily}
});
const key=(owner,id,category)=>JSON.stringify([owner,'capital',id,category]);
test('national stockpile counts unlike stock types, not a sum or rival inventory',()=>{
 const s=state();
 assert.equal(stockpileKindCount(s),2);
 const snapshot=stockpileSnapshot(s);
 assert.equal(snapshot.entries.get('dried-apples').stored,10);
 assert.equal(snapshot.entries.get('gold-ore').stored,0);
 assert.deepEqual([...trackedStockpileIds(snapshot,null)].sort(),['dried-apples','stone']);
});
test('observed rates average recent completed days, exclude imports, losses and rivals, include consumption',()=>{
 const s=state({daily:{
  1:{[key('our-nation','stone','production')]:1000},
  2:{[key('our-nation','stone','production')]:7},
  8:{[key('our-nation','stone','production')]:7,[key('our-nation','stone','consumption')]:7,[key('our-nation','stone','distributed-in')]:100,
   [key('our-nation','stone','loss')]:50,[key('rival','stone','production')]:1000}
 }});
 const snapshot=stockpileSnapshot(s);
 assert.equal(snapshot.span,7);
 assert.equal(snapshot.entries.get('stone').production,2);
 assert.equal(snapshot.entries.get('stone').consumption,1);
 assert.equal(stockpileRates(state({day:0})).span,0);
 assert.equal(stockpileSnapshot(state({day:0})).entries.get('stone').production,null);
});
test('automatic watch includes active depleted goods; custom selection tracks explicit zeroes and can be empty',()=>{
 const s=state({daily:{8:{[key('our-nation','gold-ore','consumption')]:7}}});
 const snapshot=stockpileSnapshot(s);
 const automatic=trackedStockpileIds(snapshot,null);
 assert.ok(automatic.has('gold-ore'));
 const custom=normalizedStockpileWatch({ids:['gold-ore','copper-ore','unknown','timber']});
 assert.deepEqual([...trackedStockpileIds(snapshot,custom)].sort(),['copper-ore','gold-ore']);
 assert.equal(trackedStockpileIds(snapshot,normalizedStockpileWatch({ids:[]})).size,0);
 assert.equal(normalizedStockpileWatch({ids:null}),null);
});
test('full registry storage load has stable nonlegacy catalog entries and correct totals',()=>{
 const stored=Object.fromEntries([...registry.definitions.values()].filter(r=>r.kind!=='legacy'&&Object.hasOwn(goods,r.id)&&r.components.storage).map(r=>[r.id,1]));
 const snapshot=stockpileSnapshot(state({goods:stored}));
 assert.equal(snapshot.entries.size,Object.keys(stored).length);
 assert.equal(snapshot.owned,Object.keys(stored).length);
 assert.equal(trackedStockpileIds(snapshot,null).size,snapshot.owned);
 assert.ok([...snapshot.entries.values()].every(row=>row.stored===1));
});
