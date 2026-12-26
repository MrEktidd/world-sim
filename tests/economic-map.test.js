import test from 'node:test';
import assert from 'node:assert/strict';
import {selectEconomicMarkers} from '../src/game-ui/economic-map-overlay.js';
import {createEconomicMapModel} from '../src/game-ui/economic-map-data.js';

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
