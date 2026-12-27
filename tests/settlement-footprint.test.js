import assert from 'node:assert/strict';
import test from 'node:test';
import {drawSettlementFootprint,settlementFootprintOpacity,settlementFootprintTier,settlementFootprintLayout} from '../src/game-ui/settlement-footprint.js';
import {PoliticsOverlay} from '../src/politics-overlay.js';
import {WorldEntities} from '../src/world-entities.js';

const town={id:'wb-9f466f12-bee5-417c-8e23-9f298d824b33',name:'Acre',position:[0,0],housing:120,population:120,cohorts:{20:120}};
function fakeContext(){
 const calls={rect:0,clearRect:0},context={calls,globalAlpha:1};
 for(const name of ['setTransform','clearRect','beginPath','moveTo','lineTo','closePath','arc','fill','stroke','strokeText','fillText','save','restore','translate','scale','rect'])
  context[name]=()=>{calls[name]=(calls[name]??0)+1;};
 context.measureText=()=>({width:50});
 return context;
}

test('the decorative housing mark scales with completed capacity, not occupancy, within a bounded tier count',()=>{
 assert.equal(settlementFootprintTier(0),0);
 assert.equal(settlementFootprintTier(Infinity),0);
 assert.equal(settlementFootprintTier(8),1);
 assert.equal(settlementFootprintTier(20),2);
 assert.equal(settlementFootprintTier(120),5);
 assert.equal(settlementFootprintTier(132),6);
 assert.equal(settlementFootprintTier(99_999_999),14);
 assert.equal(settlementFootprintOpacity(49),0);
 assert.equal(settlementFootprintOpacity(15),1);
 assert.ok(settlementFootprintOpacity(32)>0&&settlementFootprintOpacity(32)<1);
 const context=fakeContext(),anchor={x:400,y:300};
 drawSettlementFootprint(context,town,anchor,0);
 drawSettlementFootprint(context,{...town,imported:true},anchor,1);
 assert.equal(context.calls.rect,0);
 drawSettlementFootprint(context,{...town,population:3},anchor,1);
 assert.equal(context.calls.rect,5);
 assert.equal(context.calls.save,context.calls.restore);
});

test('completing housing at unchanged population updates only the visual epoch, and one tier is stable within its band',()=>{
 const directory=new WorldEntities(null);
 directory.update(null,{settlements:[town]});
 const original=directory.housingVisualRevision,census=directory.censusRevision;
 assert.equal(directory.updateCampaignCensus([{...town,housing:132}]),false);
 assert.equal(directory.censusRevision,census);
 assert.equal(directory.housingVisualRevision,original+1);
 assert.equal(directory.burgs.get(town.id).housing,132);
 directory.updateCampaignCensus([{...town,housing:140}]);
 assert.equal(directory.housingVisualRevision,original+1);
});

test('near map refreshes the drawing on new housing without opening a second map hit target',t=>{
 const dpr=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
 globalThis.devicePixelRatio=1;
 t.after(()=>{if(dpr)Object.defineProperty(globalThis,'devicePixelRatio',dpr);else delete globalThis.devicePixelRatio;});
 const context=fakeContext(),canvas={getContext:()=>context,clientWidth:1000,clientHeight:640};
 const overlay=new PoliticsOverlay(canvas);
 const view={yaw:0,pitch:0,distance:1.0005};
 overlay.setSettlements([town]);
 const draw=(scale,housingRevision,settlements=true)=>overlay.draw(view,false,true,true,{scale,housingRevision,settlements});
 draw(10,1);
 assert.equal(context.calls.rect,5);
 assert.equal(overlay.markerHit(500,320).record,town);
 assert.equal(overlay.hit(489,335),null);
 draw(10,1);
 assert.equal(context.calls.clearRect,1);
 const expanded={...town,housing:132};
 overlay.burgs[0]=expanded;
 draw(10,2);
 assert.equal(context.calls.rect,11);
 assert.equal(context.calls.clearRect,2);
 draw(70,2);
 draw(70,3);
 assert.equal(context.calls.rect,11);
 assert.equal(context.calls.clearRect,3,'far map does not invalidate on a housing change');
 draw(10,4,false);
 assert.equal(context.calls.rect,11);
 assert.equal(overlay.markerHit(500,320),null);
});

test('rank silhouettes differ with equal completed housing, deterministic and bounded',()=>{
 const ranks=['Encampment','Village','Town','City'];
 const patterns=ranks.map(rank=>settlementFootprintLayout({...town,housing:320,rank}));
 assert.ok(patterns.every(pattern=>pattern.length===14));
 assert.equal(new Set(patterns.map(JSON.stringify)).size,4);
 assert.deepEqual(settlementFootprintLayout({...town,housing:320,rank:'Town'}),patterns[2]);
 assert.equal(settlementFootprintLayout({...town,housing:20,rank:'City'}).length,2);
});

test('nearby authored towns cull overlapping ornaments without hiding the independent marker',t=>{
 const dpr=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
 globalThis.devicePixelRatio=1;
 t.after(()=>{if(dpr)Object.defineProperty(globalThis,'devicePixelRatio',dpr);else delete globalThis.devicePixelRatio;});
 const context=fakeContext(),canvas={getContext:()=>context,clientWidth:1000,clientHeight:640};
 const overlay=new PoliticsOverlay(canvas);
 const first={...town,edit:{position:town.position},rank:'City'};
 const second={...first,id:'wb-neighbor',name:'Near',position:[.001,0],edit:{position:[.001,0]}};
 overlay.setSettlements([first,second]);
 overlay.draw({yaw:0,pitch:0,distance:1.0005},false,true,true,{scale:10,housingRevision:1,settlements:true});
 assert.equal(context.calls.rect,5,'only one roof cluster fits');
 assert.ok(overlay.hits.some(hit=>hit.record===second&&hit.marker),'authored neighbor marker remains');
 const hits=overlay.hits.map(({record,box,marker})=>({id:record.id,box,marker}));
 overlay.draw({yaw:0,pitch:0,distance:1.0005},false,true,true,{scale:10,housingRevision:1,settlements:true,footprints:false});
 assert.deepEqual(overlay.hits.map(({record,box,marker})=>({id:record.id,box,marker})),hits,'decoration cannot change any marker or label placement');
});
