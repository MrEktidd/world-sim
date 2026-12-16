import test from 'node:test';
import assert from 'node:assert/strict';
import {splitResourceRules,changedResourceFields,validResourceGeneration} from '../src/resource-rules.js';
import {RESOURCES,generateField} from '../src/resource-model.js';
import {ResourceQuery,stockKey} from '../src/resources/query.js';
import {geoPoint,makeRiver} from '../src/river-model.js';
import {indexLakes} from '../src/world/hydrology.js';

function settings(){
 const rules=splitResourceRules();
 rules.ecosystem.guarantee=true;
 return {resources:3,rules};
}
function surface(type=1,radiusKm=6371){
 return {width:1,height:1,data:Uint8Array.of(24,6,type,0),planet:{seed:'headwaters',radiusKm}};
}
const byId=id=>RESOURCES.find(r=>r.id===id);
test('stage profiles and selected rerolls affect only relevant fields',()=>{
 const before=settings(),after=structuredClone(before);
 after.rules.ecosystem.profile.world.richness=0;
 after.rules.ecosystem.profile.layout++;
 assert(validResourceGeneration(after));
 const changed=changedResourceFields(RESOURCES,before,after);
 assert.ok(changed.length&&changed.every(r=>r.kind==='wild'));
 const reroll=structuredClone(before);
 reroll.rules.offsets.copper=5;
 assert.deepEqual(changedResourceFields(RESOURCES,before,reroll).map(r=>r.id),['copper']);
 const s=surface();
 assert.deepEqual(generateField(s,byId('copper'),80,40,null,before),generateField(s,byId('copper'),80,40,null,after));
});

test('subpixel river and lake habitat appears in points and physical catchments',()=>{
 const s=surface(),generation=settings();
 const start=geoPoint(-1,46),end=geoPoint(1,46);
 s.riverModel=[makeRiver('headwater',[start,end],{discharge:40})];
 const center={lon:0,lat:46},q=new ResourceQuery(s,generation);
 assert(q.point(center).some(r=>r.id==='trout'&&r.habitat==='river'));
 assert(!q.point({lon:0,lat:46.1}).some(r=>r.id==='trout'));
 assert(!q.point(center).some(r=>r.id==='cod'));
 assert(!generateField(s,byId('trout'),48,24,null,generation).some(Boolean));
 const catchment=q.within(center,15,{aquatic:true});
 assert.deepEqual(catchment,q.within(center,15,{aquatic:true}));
 assert(catchment.some(r=>r.habitats.includes('river')&&r.extractable>0));
 const lake={lon:0,lat:46.08,major:.01,minor:.006,angle:0,level:.3,phase:0};
 const lakeWorld={...s,hydrology:indexLakes([lake])};
 assert(new ResourceQuery(lakeWorld,generation).within(center,15,{aquatic:true}).some(r=>r.habitats.includes('lake')));
 const ocean=new ResourceQuery(surface(0),generation);
 assert(ocean.point(center).some(r=>r.id==='cod'&&r.habitat==='ocean'));
 assert(!ocean.point(center).some(r=>r.id==='trout'));
});

test('stocks alter current quantities and physical catchments scale consistently',()=>{
 const s=surface(),g=settings(),site={lon:0,lat:32};
 const original=new ResourceQuery(s,g).point(site).find(r=>r.id==='oak');
 const altered=new ResourceQuery(s,g,{[stockKey(site.lon,site.lat)]:{oak:.25}}).point(site).find(r=>r.id==='oak');
 assert.equal(altered.current,original.current*.25);
 assert.equal(altered.potential,original.potential);
 const quantity=radius=>new ResourceQuery(surface(1,radius),g).within(site,10).find(r=>r.id==='oak').areaKm2;
 assert(Math.abs(quantity(3000)-quantity(9000))<.001);
});

test('coastal preferences distinguish shelf species from pelagic species',()=>{
 const g=settings();
 const shore={...surface(0),width:4,data:Uint8Array.of(0,0,0,0,0,0,0,0,25,6,1,0,0,0,0,0)};
 const query=new ResourceQuery(shore,g);
 const coastal=query.point({lon:-.1,lat:23}).find(r=>r.id==='oysters');
 assert.equal(coastal?.habitat,'coast');
 assert(coastal.suitability>.12);
 assert(!query.point({lon:-45,lat:23}).some(r=>r.id==='oysters'));
 assert(query.point({lon:-45,lat:23}).some(r=>r.id==='tuna'&&r.habitat==='ocean'));
});

test('depletion preserves capacity and overlapping placements see the same stock tile',()=>{
 const site={lon:0,lat:32};
 for(const radius of [1500,6371,12000]){
  const s=surface(1,radius),g=settings(),base=new ResourceQuery(s,g);
  const tile=base.stockAt(site);
  assert(tile.areaKm2>.008&&tile.areaKm2<.011);
  const center={lon:tile.lon,lat:tile.lat};
  const depleted=new ResourceQuery(s,g,{[tile.id]:{oak:0}});
  const expected=base.within(center,.008).find(r=>r.id==='oak');
  const actual=depleted.within(center,.008).find(r=>r.id==='oak');
  assert.equal(actual.quantity,0);
  assert.equal(actual.extractable,0);
  assert.equal(actual.carryingCapacity,expected.carryingCapacity);
  assert.equal(actual.suitability,expected.suitability);
  const overlapping=depleted.within({lon:center.lon+tile.width/10,lat:center.lat},.008).find(r=>r.id==='oak');
  assert.deepEqual(overlapping.stockKeys,[tile.id]);
  assert.equal(overlapping.quantity,0);
 }
});

test('workplace catchments intersect a river bank even outside its centerline',()=>{
 const s=surface();
 s.riverModel=[makeRiver('wide',[geoPoint(-.4,46),geoPoint(.4,46)],{discharge:1000})];
 const result=new ResourceQuery(s,settings()).within({lon:0,lat:46.0008},.012,{aquatic:true});
 assert(result.some(r=>r.id==='trout'&&r.areaKm2>0));
 assert(result.every(r=>r.areaKm2<=Math.PI*.012**2*1.02));
});

test('broad and territorial surveys account for a stock tile between survey samples',()=>{
 const q=new ResourceQuery(surface(),settings()),site={lon:0,lat:32};
 const tile=q.stockAt(site);
 const center={lon:tile.lon,lat:tile.lat};
 const sample={...center,lat:center.lat+.01,areaKm2:4,habitat:'land'};
 const before=q.overArea([sample],{contains:()=>true}).find(r=>r.id==='oak');
 const baseline=q.within(center,10).find(r=>r.id==='oak');
 q.stocks={[tile.id]:{oak:0}};
 const after=q.overArea([sample],{contains:()=>true}).find(r=>r.id==='oak');
 const adjusted=q.within(center,10).find(r=>r.id==='oak');
 assert(after.quantity<before.quantity);
 assert(adjusted.quantity<baseline.quantity);
 assert.equal(after.carryingCapacity,before.carryingCapacity);
 assert.equal(adjusted.carryingCapacity,baseline.carryingCapacity);
});

test('changing one geological override preserves unrelated cached samplers',()=>{
 const g=settings(),q=new ResourceQuery(surface(),g);
 const find=id=>q.entries.find(entry=>entry.resource.id===id);
 const oak=find('oak'),copper=find('copper'),next=structuredClone(g);
 next.rules.offsets.copper=1;
 q.setGeneration(next);
 assert.equal(find('oak'),oak);
 assert.notEqual(find('copper'),copper);
});

test('localized mineral surveys can find deposits between overlay texels',()=>{
 const s=surface(),g=settings();
 const copper=byId('copper');
 const field=generateField(s,copper,8,4,null,g);
 const query=new ResourceQuery(s,g);
 const onlyCopper=new Set(['copper']);
 let site;
 for(let lat=-75;lat<=75&&!site;lat+=3){
  for(let lon=-180;lon<180;lon+=3){
   const column=Math.floor((lon+180)*8/360),row=Math.floor((90-lat)*4/180);
   if(field[row*8+column])continue;
   if(query.point({lon,lat},{ids:onlyCopper})[0]?.current>.01){site={lon,lat};break;}
  }
 }
 assert(site,'a deposit is present inside an empty overlay texel');
 assert(query.within(site,.01).some(r=>r.id==='copper'&&r.geologicalReserve>0&&r.extractable===0));
});
