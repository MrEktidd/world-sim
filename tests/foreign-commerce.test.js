import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {advance} from '../src/simulation/clock.js';
const atDay=(state,day)=>advance(state,day-state.day);
import {tradeableStock,validateDeal} from '../src/simulation/exchange.js';
import {council,civicDay,commercialObligations,exchangeTravel} from '../src/simulation/council.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {settlementMarket,complementaryTrade} from '../src/simulation/market-summary.js';

function start(){
 const width=24,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:144},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row<5?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args)=>state=command(state??null,{type,...args},world);
 const tick=days=>state=advanceCampaign(state,days,world);
 act('initialize',{id:'economic-campaign',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:2});

 const actors=state.nations.slice(1),towns=actors.map(n=>state.settlements.find(t=>t.id===n.capitalId));
 for(const t of towns){
  for(const resourceId of ['tools','stone'])act('deposit-goods',{inventoryId:inventoryId(t.id),resourceId,amount:80,ownerId:t.ownerId,reason:'initialization'});
  act('deposit-goods',{inventoryId:inventoryId(t.id),resourceId:'dried-apples',amount:1000,ownerId:t.ownerId,reason:'initialization'});
 }
 state={...state,settlements:state.settlements.map(t=>towns.some(x=>x.id===t.id)?{...t,economicPlan:{specialization:'generalist',foodDays:0,goods:t.id===towns[0].id?{tools:200}:{stone:200}}}:t)};
 return {world,towns,actors,state};
}
test('rivals autonomously exchange physical goods and bind real workers with saveable trade',()=>{
 const f=start(),{world,towns,actors}=f;
 let state=atDay(f.state,30);
 const before=state;
 state=civicDay(state,world,command);
 const m=state.council.missions.find(m=>m.actorId);
 assert.ok(m,'autonomous complementary deal should dispatch');
 assert.ok(m.due>state.day);
 assert.equal(state.council.duty[m.originId],2);
 assert.equal(state.council.trades,0);
 for(const p of m.cargo)assert.equal(state.inventories[inventoryId(p.from)].goods[p.id],before.inventories[inventoryId(p.from)].goods[p.id]-p.amount);
 assert.equal(commercialObligations(state).length,2);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 const beforeArrival=state;
 state=civicDay(atDay(state,m.due),world,command);
 assert.equal(state.council.foreignHistory.length,1);
 assert.equal(state.council.duty[m.originId]??0,0);
 for(const p of m.cargo)assert.equal(state.inventories[inventoryId(p.to)].goods[p.id],beforeArrival.inventories[inventoryId(p.to)].goods[p.id]+p.amount);
 assert.equal(state.council.trades,0);
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(state)),world));
});

test('rival embargo pauses recurring departures; player cannot recall foreign cargo',()=>{
 const f=start(),{world}=f;
 let state=civicDay(atDay(f.state,30),world,command);
 const m=state.council.missions.find(m=>m.actorId);
 assert.ok(m);
 const blocked={...state,council:{...state.council,missions:state.council.missions.map(row=>row===m?{...row,blocked:true}:row)}};
 assert.throws(()=>command(blocked,{type:'council',action:'recall',key:state.council.missions.indexOf(m)},world),/own caravan/);
 const pair=JSON.stringify([m.actorId,m.key].sort());
 state={...state,council:{...state.council,foreignRelations:{...state.council.foreignRelations,[pair]:{...state.council.foreignRelations[pair],embargo:true}}}};
 state=civicDay(atDay(state,m.due),world,command);
 assert.equal(state.council.foreignHistory.length,1,'cargo already departed completes despite embargo');
 assert.equal(commercialObligations(state).length,0);
 const due=state.council.foreignContracts[0].due;
 state=civicDay(atDay(state,due),world,command);
 assert.ok(!state.council.missions.some(row=>row.actorId));
 assert.match(state.council.foreignContracts[0].lastSkip,/suspended/);
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(state)),world));
});

test('war recalls both physical rival lots to original owners and records no completed barter',async()=>{
 const {militaryCommand}=await import('../src/simulation/military.js');
 const f=start(),{world}=f;
 let state=civicDay(atDay(f.state,30),world,command);
 const m=state.council.missions.find(m=>m.actorId);
 const before=state;
 state=militaryCommand(state,{action:'declare-war',otherId:m.key},world,command,m.actorId);
 state=civicDay(atDay(state,m.due),world,command);
 const returning=state.council.missions.find(row=>row.actorId);
 assert.ok(returning.returning);
 assert.deepEqual(returning.cargo,m.cargo);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 state=civicDay(atDay(state,returning.due),world,command);
 assert.equal(state.council.foreignHistory?.length??0,0);
 assert.equal(state.council.duty[m.originId]??0,0);
 for(const p of m.cargo)assert.equal(state.inventories[inventoryId(p.from)].goods[p.id],before.inventories[inventoryId(p.from)].goods[p.id]+p.amount);
});

test('foreign delivery is atomic when blocked; automatic recall returns remaining lots safely',async()=>{
 const {depositCapacityTicks}=await import('../src/simulation/inventory.js');
 const f=start(),{world}=f;
 let state=civicDay(atDay(f.state,30),world,command);
 const m=state.council.missions.find(m=>m.actorId);
 const outgoing=m.cargo[0],incoming=m.cargo[1],sender=inventoryId(m.originId),receiver=inventoryId(outgoing.to);
 const fill=depositCapacityTicks(state.inventories[receiver],'stone',100000);
 if(fill)state=command(state,{type:'deposit-goods',inventoryId:receiver,ownerId:m.key,resourceId:'stone',amount:fill,reason:'initialization'},world);
 const before=state;
 state=civicDay(atDay(state,m.due),world,command);
 const blocked=state.council.missions.find(row=>row.actorId);
 assert.ok(blocked?.blocked);
 assert.equal(state.inventories[sender].goods[incoming.id],before.inventories[sender].goods[incoming.id]);
 assert.equal(state.inventories[receiver].goods[outgoing.id],before.inventories[receiver].goods[outgoing.id]);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 state=civicDay(atDay(state,m.due+7),world,command);
 const returning=state.council.missions.find(row=>row.actorId);
 assert.ok(returning.returning);
 // The original storage may also be full after a failed delivery. Free exact
 // space by removing the fixture's extra stone before return.
 if(fill)state=command(state,{type:'withdraw-goods',inventoryId:receiver,ownerId:m.key,resourceId:'stone',amount:fill},world);
 const preReturn=state;
 state=civicDay(atDay(state,returning.due),world,command);
 assert.ok(!state.council.missions.some(row=>row.actorId));
 assert.equal(state.council.foreignHistory?.length??0,0);
 for(const p of returning.cargo)assert.equal(state.inventories[inventoryId(p.from)].goods[p.id],preReturn.inventories[inventoryId(p.from)].goods[p.id]+p.amount);
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(state)),world));
});

test('blocked rival recall prioritizes a legal local stockpile and releases crew without lost cargo',async()=>{
 const {depositCapacityTicks,inventoryUsage}=await import('../src/simulation/inventory.js');
 const {localInventories,localDepositPlan,inventoryTotals}=await import('../src/simulation/economy.js');
 const {quantityTicks}=await import('../src/simulation/quantity.js');
 const {develop}=await import('../src/simulation/rivals.js');
 const {world,state:initial}=start();
 let state=civicDay(atDay(initial,30),world,command);
 const m=state.council.missions.find(m=>m.actorId);
 assert.ok(m);
 // Fill both original depots using legitimate stock commands. The
 // initial attempted exchange and subsequent recall must both block.
 for(const p of m.cargo){
  const id=inventoryId(p.from),ownerId=state.inventories[id].ownerId;
  for(const resourceId of ['stone','dried-apples']){
   const amount=depositCapacityTicks(state.inventories[id],resourceId,100000)/quantityTicks(resourceId,1);
   if(amount)state=command(state,{type:'deposit-goods',inventoryId:id,ownerId,resourceId,amount,reason:'initialization'},world);
  }
 }
 state=civicDay(atDay(state,m.due),world,command);
 assert.ok(state.council.missions.find(row=>row.contractId===m.contractId)?.blocked);
 state=civicDay(atDay(state,m.due+7),world,command);
 const returning=state.council.missions.find(row=>row.contractId===m.contractId);
 assert.ok(returning?.returning);
 state=civicDay(atDay(state,returning.due),world,command);
 assert.ok(state.council.missions.find(row=>row.contractId===m.contractId)?.blocked);
 const blocked=returning.cargo.filter(p=>localDepositPlan(localInventories(state,p.from,world.radius),p.id,quantityTicks(p.id,p.amount)).outstanding);
 assert.ok(blocked.length>0);
 for(const p of blocked){
  const ownerId=state.inventories[inventoryId(p.from)].ownerId;
  state=develop(state,world,state.nations.find(n=>n.id===ownerId),command);
  const local=localInventories(state,p.from,world.radius);
  const depot=local.find(i=>i.profile==='stockpile');
  assert.ok(depot,'rival must place an accessible real basic stockpile');
  assert.equal(depot.ownerId,ownerId);
  assert.equal(inventoryUsage(depot).overcapacity,false);
  assert.equal(localDepositPlan(local,p.id,quantityTicks(p.id,p.amount)).outstanding,0);
 }
 const before=returning.cargo.map(p=>({p,stock:inventoryTotals(localInventories(state,p.from,world.radius))[p.id]?.stored??0}));
 const current=state.council.missions.find(row=>row.contractId===m.contractId);
 state=civicDay(atDay(state,current.due),world,command);
 assert.ok(!state.council.missions.some(row=>row.contractId===m.contractId));
 assert.equal(state.council.foreignHistory?.length??0,0);
 assert.equal(state.council.duty[m.originId]??0,0);
 for(const {p,stock} of before)assert.equal(quantityTicks(p.id,inventoryTotals(localInventories(state,p.from,world.radius))[p.id]?.stored??0),quantityTicks(p.id,stock)+quantityTicks(p.id,p.amount));
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(state)),world));
});

test('known partner suggests ordinary complementary goods but only explicit acceptance dispatches',()=>{
 const f=start(),{world}=f;
 const home=f.state.settlements[0],other=f.towns[1];
 let state={...atDay(f.state,28),settlements:f.state.settlements.map(t=>t.id===home.id?{...t,economicPlan:{specialization:'generalist',foodDays:0,goods:{tools:200}}}:t),
  council:{...council(f.state),relations:{[other.ownerId]:{standing:0,access:false,pact:false}}}};
 state=civicDay(state,world,command);
 const invite=state.council.invitations.find(row=>row.key===other.ownerId);
 assert.ok(invite,'ordinary proposal expected');
 assert.equal(invite.need,undefined);
 assert.equal(state.council.missions.length,0);
 const stock=state.inventories[inventoryId(home.id)].goods[invite.give];
 state=command(state,{type:'council',action:'exchange',...invite,invitationDay:invite.day},world);
 assert.ok(state.council.missions.some(row=>!row.actorId&&row.key===other.ownerId));
 assert.equal(state.inventories[inventoryId(home.id)].goods[invite.give],stock-invite.q);
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(state)),world));
});

test('preferred partners and good-specific export restrictions respect player consent and in-flight cargo',()=>{
 const f=start(),{world}=f,home=f.state.settlements[0],other=f.towns[1],key=other.ownerId;
 let state={...atDay(f.state,28),settlements:f.state.settlements.map(t=>t.id===home.id?{...t,economicPlan:{specialization:'generalist',foodDays:0,goods:{tools:200}}}:t),
  council:{...council(f.state),relations:{[key]:{standing:0,access:false,pact:false}}}};
 state=civicDay(state,world,command);
 const invite=state.council.invitations.find(row=>row.key===key);
 assert.ok(invite);
 const act=input=>state=command(state,{type:'council',key,...input},world);
 act({action:'prefer-partner',preferred:true});
 assert.equal(state.council.relations[key].preferred,true);
 act({action:'restrict-export',resourceId:invite.give,restricted:true});
 const before=state;
 assert.throws(()=>act({action:'exchange',...invite,invitationDay:invite.day}),/restricted/);
 assert.equal(state,before);
 assert.equal(state.council.missions.length,0);
 act({action:'restrict-export',resourceId:invite.give,restricted:false});
 act({action:'exchange',...invite,invitationDay:invite.day});
 const cargo=structuredClone(state.council.missions[0].cargo);
 act({action:'restrict-export',resourceId:invite.give,restricted:true});
 assert.deepEqual(state.council.missions[0].cargo,cargo);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 state=civicDay(atDay(state,state.council.missions[0].due),world,command);
 assert.equal(state.council.trades,1,'existing in-flight delivery settles normally');
});
