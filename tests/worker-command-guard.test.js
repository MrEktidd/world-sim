import test from 'node:test';
import assert from 'node:assert/strict';
import {command,advanceCampaign} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {researchId} from '../src/simulation/economy.js';
import {captureCommandTarget as capture,validateCommandTarget as validate} from '../src/simulation/worker-command-guard.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'guard',seed:17},world);
 state=command(state,{type:'found',cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'},world);
 return {world,state};
}
const apply=(state,input,world,expected)=>{validate(state,input,expected);return command(state,input,world);};
const stale=(state,input,expected)=>assert.throws(()=>validate(state,input,expected),/target changed/);

test('actual research commands cannot cancel, replace or staff a different active project',()=>{
 const {world,state}=fixture();
 const start={type:'start-research',id:'cultivation',workers:1};
 stale(state,start,undefined);
 const a=apply(state,start,world,capture(state,start));
 const cancel={type:'cancel-research'},switchTo={type:'start-research',id:'fishing',workers:1};
 const staff={type:'assign-workers',holderId:researchId(a.playerId),workers:2};
 const expected=capture(a,cancel),expectedStaff=capture(a,staff);
 // Pure progress is not a changed project: player can act on a live project.
 const day=advanceCampaign(a,1,world);
 assert.doesNotThrow(()=>validate(day,cancel,expected));
 const b=apply(day,switchTo,world,capture(day,switchTo));
 stale(b,cancel,expected);stale(b,staff,expectedStaff);
 assert.equal(b.research[b.playerId].project.id,'fishing');
 const c=apply(b,cancel,world,capture(b,cancel));
 assert.equal(c.research[c.playerId].project,null);
 stale(c,start,capture(a,start)); // replacement prompt must not target a different/empty slot
});

test('actual workshop splice cannot cancel a different order after numeric shift',()=>{
 const {world,state}=fixture();
 const town=state.settlements[0];
 let s=command(state,{type:'place-entity',definitionId:'woodworking-shelter',position:destination(town.position,150,0,world.radius)},world);
 const id=s.facilities.at(-1).id;
 s=command(s,{type:'queue-construction',id},world);
 s=command(s,{type:'assign-workers',holderId:id,workers:2},world);
 s=advanceCampaign(s,2,world);
 const add=target=>({type:'production-order',id,action:'add',recipeId:'saw-oak',mode:'quantity',target});
 s=command(s,add(6),world);s=command(s,add(12),world);s=command(s,add(18),world);
 const cancel={type:'production-order',id,action:'cancel',index:1};
 const up={type:'production-order',id,action:'up',index:1};
 const reorder=apply(s,up,world,capture(s,up));
 stale(reorder,cancel,capture(s,cancel));
 const first={...cancel,index:0},removed=apply(s,first,world,capture(s,first));
 stale(removed,cancel,capture(s,cancel));
 const last=apply(removed,{...cancel,index:0},world,capture(removed,{...cancel,index:0}));
 assert.deepEqual(last.facilities.find(site=>site.id===id).orders.map(row=>row.target),[18]);
});

test('agreement terms and mission identity protect indexed actions without freezing next review times',()=>{
 const {state}=fixture(),a={key:'neighbor',from:'a',to:'b',give:'stone',get:'tools',q:3,k:2,interval:30,due:31},
  b={...a,give:'tools',get:'stone'};
 const mission={action:'trade',key:'neighbor',blocked:true,departureDay:3,due:10,cargo:[{id:'stone',amount:3,from:'a',to:'b'}]};
 const s={...state,council:{contracts:[a,b],missions:[mission]}};
 const cancel={type:'council',action:'cancel-exchange',key:'neighbor',index:0},recall={type:'council',action:'recall',key:0};
 const c=capture(s,cancel),r=capture(s,recall);
 stale({...s,council:{...s.council,contracts:[b]}},cancel,c);
 stale({...s,council:{...s.council,missions:[{...mission,departureDay:5}]}},recall,r);
 const later={...s,council:{contracts:[{...a,due:61},b],missions:[{...mission,due:11}]}};
 assert.doesNotThrow(()=>validate(later,cancel,c));assert.doesNotThrow(()=>validate(later,recall,r));
 stale(s,cancel,null);stale(s,recall,null);
});

test('relative equipment, destructive field stocks and council toggles cannot silently change intent',()=>{
 const {state}=fixture(),id='test-site',site={id,definitionId:'wood-gathering',ownerId:state.playerId,settlementId:state.settlements[0].id,position:[0,0]},
  good='hafted-stone-axe',inv='inventory:'+id,ref={inventoryId:inv,reservationId:'x'};
 const s={...state,facilities:[site],equipment:{[id]:[ref]},inventories:{...state.inventories,[inv]:{goods:{stone:1},reservations:{x:{resourceId:good,amount:1}}}}};
 const equip={type:'set-equipment',id,good,units:2},abandon={type:'abandon-worksite',id};
 const changed={...s,inventories:{...s.inventories,[inv]:{goods:{stone:2},reservations:{x:{resourceId:good,amount:2}}}}};
 stale(changed,equip,capture(s,equip));stale(changed,abandon,capture(s,abandon));
 const toggle={type:'council',action:'policy',key:'reserves'};
 stale({...s,council:{policies:{reserves:true}}},toggle,capture(s,toggle));
 const absolute={type:'set-map-view',view:{}};
 assert.equal(capture(s,absolute),null);assert.doesNotThrow(()=>validate(s,absolute,undefined));
});

test('unique productive orders survive ordinary progress but not terms, duplicate ambiguity or counter rollback',()=>{
 const {state}=fixture(),id='test-workshop';
 const order=(target,produced=0)=>({recipeId:'saw-oak',mode:'quantity',target,produced,paused:false,priority:1,reserves:{}});
 const snapshot=orders=>({...state,facilities:[{id,definitionId:'woodworking-shelter',ownerId:state.playerId,settlementId:state.settlements[0].id,orders}]});
 const input={type:'production-order',id,action:'cancel',index:1};
 const old=snapshot([order(6),order(12),order(18)]),intent=capture(old,input);
 assert.doesNotThrow(()=>validate(snapshot([order(6,6),order(12,6),order(18)]),input,intent));
 stale(snapshot([order(12),order(6),order(18)]),input,intent);
 stale(snapshot([order(6),order(18)]),input,intent);
 stale(snapshot([order(6),{...order(12),paused:true},order(18)]),input,intent);
 stale(old,input,capture(snapshot([order(6),order(12,6),order(18)]),input));
 const duplicates=snapshot([order(12),order(12,6),order(18)]);
 const ambiguous=capture(duplicates,input);
 stale(snapshot([order(12,6),order(12),order(18)]),input,ambiguous);
 stale(snapshot([order(12),order(12,12),order(18)]),input,ambiguous);
});

test('clearing a planted crop survives growth of that same cycle but cannot clear a replacement',()=>{
 const {state}=fixture(),id='farm',input={type:'cancel-farm',id};
 const snapshot=(startedDay,work,remaining)=>({...state,farmCycles:{[id]:{cropId:'wheat',startedDay,work,remaining}}});
 const first=snapshot(2,0,20),expected=capture(first,input);
 assert.doesNotThrow(()=>validate(snapshot(2,8,10),input,expected));
 stale(snapshot(3,0,20),input,expected);
});

test('domestic recall follows the same shipment through travel and unloading, never a later dispatch',()=>{
 const {state}=fixture(),id='supply-route';
 const route={id,originId:'a',destinationId:'b',resourceId:'stone',workers:2,lastDispatchDay:2,
  trip:{phase:'outbound',remainingHours:24,cargo:10}};
 const snapshot=(overrides={})=>({...state,transportRoutes:[{...route,...overrides}]});
 const recall={type:'recall-route',id},expected=capture(snapshot(),recall);
 assert.doesNotThrow(()=>validate(snapshot({trip:{...route.trip,remainingHours:8}}),recall,expected));
 assert.doesNotThrow(()=>validate(snapshot({trip:{...route.trip,phase:'blocked',remainingHours:0}}),recall,expected));
 stale(snapshot({lastDispatchDay:3}),recall,expected);
 stale(snapshot({trip:{...route.trip,phase:'returning'}}),recall,expected);
 stale(snapshot({trip:null}),recall,expected);
 const legacy=snapshot({lastDispatchDay:null}),old=capture(legacy,recall);
 assert.doesNotThrow(()=>validate(legacy,recall,old));
 stale(snapshot({lastDispatchDay:null,trip:{...route.trip,remainingHours:8}}),recall,old);
 const equip={type:'equip-route-frames',id,equipped:true},idle=snapshot({trip:null}),equipTarget=capture(idle,equip);
 assert.doesNotThrow(()=>validate(idle,equip,equipTarget));
 stale(snapshot(),equip,equipTarget);
 stale(snapshot({trip:null,workers:3}),equip,equipTarget);
 stale(snapshot({trip:null,frameHold:'reservation:new'}),equip,equipTarget);
});
