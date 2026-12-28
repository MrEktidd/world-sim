import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EconomicMapOverlay,selectEconomicMarkers} from '../src/game-ui/economic-map-overlay.js';
import {createEconomicMapModel,createGovernanceAtlasModel} from '../src/game-ui/economic-map-data.js';

const town=(id,ownerId)=>({id,ownerId,position:[0,0],name:id});
const a=town('a','self'),b=town('b','known'),c=town('c','hidden');
const mission=(owner='known',to='b')=>({action:'trade',originId:'a',key:owner,due:45,departureDay:35,
 cargo:[{from:'a',to,id:'stone',amount:5},{from:to,to:'a',id:'tools',amount:2}]});
const state=()=>({day:40,playerId:'self',settlements:[a,b,c],
 nations:[{id:'self',name:'Our people',capitalId:'a'},{id:'known',name:'Known rival',capitalId:'b'},{id:'hidden',name:'Unknown rival',capitalId:'c'}],
 economicHistory:{daily:{40:{'["self","a","stone","production"]':9,'["hidden","c","stone","production"]':95}}},
 council:{relations:{known:{}},missions:[mission(),mission('hidden','c')],
  tradeHistory:[{day:36,key:'known',from:'a',to:'b',give:'stone',q:5,get:'tools',k:2},{day:35,key:'hidden',from:'a',to:'c',give:'stone',q:90,get:'tools',k:20}],
  foreignHistory:[{day:35,actorId:'hidden',key:'known',from:'c',to:'b',give:'stone',q:90,get:'tools',k:20}]}});
test('economic atlas shows selected units and actual deliveries only between known settlements',()=>{
 const model=createEconomicMapModel(state());
 assert.deepEqual([...model.towns.keys()],['a','b']);
 assert.deepEqual([...model.values('production','stone',[])],[['a',9]]);
 assert.deepEqual([...model.values('imports','stone',[])],[['b',5]]);
 assert.deepEqual([...model.values('exports','tools',[])],[['b',2]]);
 assert.deepEqual([...model.values('activity','stone',[])],[['a',1],['b',1]]);
 assert.equal(model.routes.length,1);
 assert.equal(model.routes[0].progress,.5);
 assert.equal(model.routes[0].points,null);
});
test('legacy and blocked caravans do not pretend to know travel fraction',()=>{
 const s=state();
 delete s.council.missions[0].departureDay;
 s.council.missions[0].blocked=true;
 const model=createEconomicMapModel(s);
 assert.equal(model.routes[0].progress,null);
 assert.equal(model.routes[0].days,null);
 assert.equal(model.routes[0].phase,'Waiting to unload');
});

test('economic map overlapping markers prioritize real positive amounts over empty towns',()=>{
 const point=(id,x,value)=>({town:{id},p:{x,y:1},value});
 const rows=[point('empty',1,0),point('small',2,3),point('large',3,9),point('separate',27,5)];
 assert.deepEqual(selectEconomicMarkers(rows).map(row=>row.town.id),['large','separate']);
 assert.deepEqual(selectEconomicMarkers(rows,1).map(row=>row.town.id),['large']);
});

import {prepared} from './fixtures/regional-seat-campaign.mjs';

test('governance atlas reflects real commissioned seats, local civic buildings and authorized routes',()=>{
 const f=prepared({rivals:1}),plan=f.seat();
 let model=createGovernanceAtlasModel(f.state);
 assert.equal(model.markers.find(row=>row.id===f.ridge.id)?.status,'available');
 assert.equal(model.markers.find(row=>row.id===f.office)?.status,'operational');
 assert.equal(model.routes.length,0,'ordinary routes must not be drawn as approved seat or program links');
 f.commission(plan);
 model=createGovernanceAtlasModel(f.state);
 const seat=model.markers.find(row=>row.id===f.ridge.id);
 assert.equal(seat.status,'operational');assert.match(seat.detail,/\+4 districts/);
 assert.equal(model.routes.length,1);assert.equal(model.routes[0].id,plan.route.id);
 assert.deepEqual(model.routes[0].points,plan.route.trail.points);
 assert.ok(model.markers.every(row=>row.id!==f.state.nations[1].capitalId));
 f.act({type:'pause-route',id:plan.route.id,paused:true});
 model=createGovernanceAtlasModel(f.state);
 assert.equal(model.markers.find(row=>row.id===f.ridge.id).status,'blocked');
 assert.match(model.markers.find(row=>row.id===f.ridge.id).detail,/Resume the capital supply route/);
 assert.equal(model.routes[0].status,'blocked');
});

test('governance atlas marker clicks are opt-in and fall through outside real visible markers',()=>{
 const picked=[],position=[5,6],overlay={active:true,layer:{value:'governance'},
  readout:[{p:{x:10,y:12},position}],focus:point=>picked.push(point)};
 const pick=(x,y)=>EconomicMapOverlay.prototype.pick.call(overlay,x,y);
 assert.equal(pick(10,12),true);assert.deepEqual(picked,[position]);
 assert.equal(pick(100,12),false);
 overlay.layer.value='production';assert.equal(pick(10,12),false);
 overlay.layer.value='governance';overlay.active=false;assert.equal(pick(10,12),false);
 assert.equal(picked.length,1);
});

test('globe dispatch prioritizes placement, measuring and inspector state over civic marker picking',()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 const pointerup=main.slice(main.indexOf("canvas.addEventListener('pointerup'"),main.indexOf("canvas.addEventListener('pointercancel'"));
 assert.match(pointerup,/if\(geography\.current\)geography\.click\(p\);\s*else if\(measure\.active\)measure\.add\(p\);\s*else if\(entityInspector\.pinned\|\|cells\.active\|\|!economicOverlay\.pick\(e\.offsetX,e\.offsetY\)\)inspectAtlas\(e,p\);/);
});

test('goods markers open only the player settlement and preserve the selected good',()=>{
 const opened=[];
 const view={active:true,layer:{value:'production'},good:{value:'stone'},lastSource:state(),
  readout:[{town:a,p:{x:20,y:20}},{town:b,p:{x:50,y:20}}],
  inspectSupply:(...args)=>opened.push(args)};
 const pick=x=>EconomicMapOverlay.prototype.pick.call(view,x,20);
 assert.equal(pick(20),true);
 assert.equal(pick(50),false);
 assert.equal(pick(100),false);
 view.layer.value='activity';
 assert.equal(pick(20),false);
 assert.deepEqual(opened,[['stone','a']]);
});
