import test from 'node:test';
import assert from 'node:assert/strict';
import {initialEconomy} from '../src/simulation/economy.js';
import {makeInventory,inventoryId,changeInventory,reserveInventory,depositParcel,withdrawParcel} from '../src/simulation/inventory.js';
import {starterFood} from '../src/resources/goods.js';
import {quantityTicks} from '../src/simulation/quantity.js';
import {advanceTransport,dispatchTransport,transportCommand,transportWorkers,validTransport,transportReport,transportCapacity,inboundTransport} from '../src/simulation/transport.js';

const a={id:'a',definitionId:'settlement',ownerId:'owner',position:[0,0],cohorts:{25:20}};
const b={id:'b',definitionId:'settlement',ownerId:'owner',position:[.1,0],cohorts:{25:5}};
const billets='pine-billets';
const world={radius:1000}, trail=(world,from,to)=>({points:[from,to],distanceM:12000,effortM:27000});
const config={type:'configure-route',originId:'a',destinationId:'b',resourceId:billets,workers:2,targetLoad:10};
const aid=inventoryId('a'),bid=inventoryId('b');
const setup=(goods={[billets]:12})=>({...initialEconomy(),day:0,random:1,playerId:'owner',settlements:[a,b],facilities:[],transportRoutes:[],
 inventories:{[aid]:{...makeInventory(a,'settlement'),goods},[bid]:makeInventory(b,'settlement')}});
const command=(state,input=config)=>transportCommand(state,input,world,n=>['r'+n,n+1],trail);
const depart=state=>dispatchTransport(state,world);
const tick=state=>advanceTransport({...state,day:state.day+1},world);

test('physical deliveries occupy transit, endure save/reopen, and include a return leg',()=>{
 let state=depart(command(setup()));
 assert.equal(state.inventories[aid].goods[billets],2);
 assert.equal(state.inventories[bid].goods[billets],undefined);
 assert.equal(state.transportRoutes[0].trip.cargo,10);
 assert.equal(transportReport(state,'r1').etaDays,2);
 state=JSON.parse(JSON.stringify(tick(state)));
 assert.ok(validTransport(state));
 assert.equal(transportReport(state,'r1').etaDays,1);
 state=tick(state);
 assert.equal(state.inventories[bid].goods[billets],10);
 assert.equal(state.transactions[0].amount,10);
 assert.equal(state.transportRoutes[0].trip.phase,'returning');
 state=tick(state);
 assert.equal(depart(state).inventories[aid].goods[billets],2);
 state=tick(state);
 assert.equal(depart(state).transportRoutes[0].trip.cargo,2);
});

test('full receiver retains cargo and retries without reloading or duplicating',()=>{
 let state=depart(command(setup()));
 state.inventories[bid]={...state.inventories[bid],capacity:{massKg:0}};
 state=tick(tick(state));
 assert.equal(state.transportRoutes[0].status,'blocked');
 assert.equal(transportReport(state,'r1').etaDays,null);
 assert.throws(()=>command(state,{type:'remove-route',id:'r1'}),/finish/);
 state=command(state,{type:'pause-route',id:'r1',paused:true});
 state.inventories[bid]={...state.inventories[bid],capacity:{}};
 state=tick(state);
 assert.equal(state.inventories[bid].goods[billets],10);
 state=tick(tick(state));
 assert.equal(depart(state).transportRoutes[0].status,'paused');
});

test('two routes cannot double-spend available stock or workforce',()=>{
 let state=command(command(setup()));
 state=depart(state);
 assert.equal(transportWorkers(state,'a'),4);
 assert.deepEqual(state.transportRoutes.map(r=>r.trip.cargo),[6,6]);
 assert.throws(()=>command(state,{...config,workers:17}),/unassigned/);
 assert.ok(validTransport(state));
});

test('food departure leaves one day at origin and delivery participates in meals',()=>{
 let state=setup({[starterFood]:1.5});
 state=depart(command(state,{...config,resourceId:starterFood,targetLoad:2}));
 assert.equal(state.transportRoutes[0].status,'food-reserve');
 state={...state,inventories:{...state.inventories,[aid]:changeInventory(state.inventories[aid],'deposit',starterFood,2.2)}};
 state=depart(state);
 assert.equal(state.transportRoutes[0].trip.cargo,2);
 state=tick(tick(state));
 assert.equal(state.foodDeliveries.b[starterFood],2);
});


test('a stocked 75 kg oak log reports insufficient carriers rather than missing stock',()=>{
 const id='oak-logs';
 let state=command(setup({[id]:1}),{...config,resourceId:id,targetLoad:1,workers:1});
 assert.equal(state.transportRoutes[0].status,'no-capacity');
 state=depart(state);
 assert.equal(state.inventories[aid].goods[id],1);
 assert.ok(validTransport(state));
 state=command(state,{type:'configure-route',id:'r1',workers:3});
 assert.equal(depart(state).transportRoutes[0].trip.cargo,1);
});

test('50 kg of stock is split between two equal 50 kg requests',()=>{
 let state=setup({[billets]:50});
 const request={...config,targetLoad:50};
 state=depart(command(command(state,request),request));
 assert.deepEqual(state.transportRoutes.map(route=>route.trip.cargo),[25,25]);
 assert.equal(state.inventories[aid].goods[billets],undefined);
});

test('scarce indivisible cargo goes to the longest-waiting route after reload',()=>{
 const id='oak-logs',request={...config,resourceId:id,targetLoad:1,workers:3};
 let state=depart(command(command(setup({[id]:1}),request),request));
 assert.deepEqual(state.transportRoutes.map(route=>route.trip?.cargo??0),[1,0]);
 for(let i=0;i<4;i++)state=tick(state);
 state=JSON.parse(JSON.stringify(state));
 assert.ok(validTransport(state));
 state={...state,inventories:{...state.inventories,[aid]:changeInventory(state.inventories[aid],'deposit',id,1)}};
 state=depart(state);
 assert.deepEqual(state.transportRoutes.map(route=>route.trip?.cargo??0),[0,1]);
});

test('unused shares from smaller requests go to routes that can use them',()=>{
 let state=setup({[billets]:25});
 state=depart(command(command(state,{...config,targetLoad:5}),{...config,targetLoad:50}));
 assert.deepEqual(state.transportRoutes.map(route=>route.trip.cargo),[5,20]);
});

test('destination targets include unreserved shelf stock and all shipments across origins',()=>{
 const c={...a,id:'c',position:[-.1,0]};
 let state=setup({[billets]:12});
 state.settlements=[a,b,c];
 const bStock=changeInventory(state.inventories[bid],'deposit',billets,7);
 state.inventories[bid]=reserveInventory(bStock,{id:'reservation:1',inventoryId:bid,
  resourceId:billets,amount:3,requester:{type:'project',id:'reserve'},purpose:'Building'});
 state.inventories[inventoryId(c.id)]={...makeInventory(c,'settlement'),goods:{[billets]:10}};
 state=command(state,{...config,targetLoad:8,stockTarget:14});
 state=depart(command(state,{...config,originId:c.id,targetLoad:8,stockTarget:14}));
 assert.deepEqual(state.transportRoutes.map(r=>r.trip.cargo),[8,2]);
 state=command(state,{...config,stockTarget:14});
 state=depart(state);
 assert.equal(state.transportRoutes.at(-1).status,'target-met');
});

test('minimums preserve feasible small batches and redistribute unusable partial shares',()=>{
 let state=command(setup({[billets]:10}),{...config,minLoad:8});
 state=depart(command(state,{...config,minLoad:2}));
 assert.deepEqual(state.transportRoutes.map(r=>r.trip.cargo),[8,2]);
 state=depart(command(command(setup({[billets]:10}),{...config,minLoad:8}),{...config,minLoad:8}));
 assert.deepEqual(state.transportRoutes.map(r=>r.trip?.cargo??0),[10,0]);
 assert.equal(state.transportRoutes[1].status,'below-minimum');
 assert.throws(()=>command(setup(),{...config,minLoad:11}),/Minimum/);
});

test('outbound recall travels only the elapsed leg, survives load, and does not deliver',()=>{
 let state=tick(depart(command(setup())));
 state=command(state,{type:'recall-route',id:'r1'});
 assert.equal(state.transportRoutes[0].trip.remainingHours,8);
 assert.equal(transportReport(state,'r1').recallDays,1);
 state=JSON.parse(JSON.stringify(state));
 assert.ok(validTransport(state));
 state=tick(state);
 assert.equal(state.inventories[aid].goods[billets],12);
 assert.equal(state.inventories[bid].goods[billets],undefined);
 assert.equal(state.transportRoutes[0].status,'paused');
 assert.equal(tick(state).inventories[aid].goods[billets],12);
 assert.equal(depart(state).transportRoutes[0].trip,null);
});

test('a recalled blocked delivery travels a full leg and waits for room at origin',()=>{
 let state=depart(command(setup()));
 state.inventories[bid]={...state.inventories[bid],capacity:{massKg:0}};
 state=tick(tick(state));
 state=command(state,{type:'recall-route',id:'r1'});
 assert.equal(state.transportRoutes[0].trip.remainingHours,9);
 state.inventories[aid]={...state.inventories[aid],capacity:{massKg:2}};
 state=tick(tick(state));
 assert.equal(state.transportRoutes[0].status,'recall-blocked');
 assert.equal(state.transportRoutes[0].trip.cargo,10);
 assert.ok(validTransport(JSON.parse(JSON.stringify(state))));
 state.inventories[aid]={...state.inventories[aid],capacity:{}};
 state=tick(state);
 assert.equal(state.inventories[aid].goods[billets],12);
 assert.equal(state.transportRoutes[0].status,'paused');
 assert.equal(tick(state).inventories[aid].goods[billets],12);
});

test('a configured minimum cannot exceed the stock target',()=>{
 assert.throws(()=>command(setup(),{...config,minLoad:8,stockTarget:7}),/destination stock target/);
});

test('same-destination competitors share one stock target and leave stock for other destinations',()=>{
 const c={...a,id:'c',position:[-.1,0]};
 let state=setup({[billets]:12});
 state.settlements=[a,b,c];
 state.inventories[inventoryId(c.id)]=makeInventory(c,'settlement');
 state=command(state,{...config,stockTarget:4});
 state=command(state,{...config,stockTarget:4});
 state=depart(command(state,{...config,destinationId:c.id}));
 assert.equal(state.transportRoutes.filter(r=>r.destinationId==='b').reduce((n,r)=>n+(r.trip?.cargo??0),0),4);
 assert.equal(state.transportRoutes[2].trip.cargo,8);
});

test('distinct minimum exceeds carrying capacity and a bigger crew can fix it',()=>{
 const id='oak-logs';
 let state=command(setup({[id]:5}),{...config,resourceId:id,targetLoad:2,minLoad:2,workers:3});
 assert.equal(transportCapacity(id,3),1);
 assert.equal(transportReport(state,'r1').capacity,1);
 assert.equal(depart(state).transportRoutes[0].status,'minimum-over-capacity');
 assert.ok(validTransport(state));
 state=command(state,{type:'configure-route',id:'r1',workers:6});
 assert.equal(depart(state).transportRoutes[0].trip.cargo,2);
});

test('construction reserve limits the matching origin and is shared by simultaneous routes',()=>{
 const protectedStock=new Map([['a',new Map([[billets,quantityTicks(billets,8)]])]]);
 const before=command(command(setup()));
 const after=dispatchTransport(before,world,protectedStock);
 assert.equal(after.inventories[aid].goods[billets],8);
 assert.deepEqual(after.transportRoutes.map(route=>route.trip.cargo),[2,2]);
 assert.deepEqual(after.inventories[aid].reservations,{});
 assert.equal(before.inventories[aid].goods[billets],12);
 assert.equal(protectedStock.get('a').get(billets),quantityTicks(billets,8));
});

test('a material reserve does not change food dispatch to the same destination',()=>{
 const starting=command(command(setup({[billets]:12,[starterFood]:4}),{...config,resourceId:starterFood,targetLoad:4}));
 const result=dispatchTransport(starting,world,new Map([['a',new Map([[billets,quantityTicks(billets,8)]])]]));
 assert.equal(result.inventories[aid].goods[billets],8);
 assert.equal(result.inventories[aid].goods[starterFood],1.667);
 assert.equal(result.transportRoutes[0].trip.cargo,2.333);
});

test('if a protected input is edible, the same stock cannot count as both food buffer and protected input',()=>{
 const starting=command(setup({[starterFood]:4}),{...config,resourceId:starterFood,targetLoad:4});
 const result=dispatchTransport(starting,world,new Map([['a',new Map([[starterFood,quantityTicks(starterFood,1)]])]]));
 assert.equal(result.inventories[aid].goods[starterFood],2.667);
 assert.equal(result.transportRoutes[0].trip.cargo,1.333);
});

test('dispatch distinguishes stock fully protected for construction from an empty origin',()=>{
 const protection=new Map([['a',new Map([[billets,quantityTicks(billets,12)]])]]);
 const state=dispatchTransport(command(setup()),world,protection);
 assert.equal(state.transportRoutes[0].status,'construction-reserve');
 assert.ok(validTransport(state));
 assert.equal(dispatchTransport(command(setup({})),world,protection).transportRoutes[0].status,'no-stock');
});

test('a travelling crew stays assigned until cargo is delivered and workers return',()=>{
 const id='oak-logs';
 let state=depart(command(setup({[id]:1}),{...config,resourceId:id,targetLoad:1,workers:3}));
 const reduce={type:'configure-route',id:'r1',workers:1};
 assert.throws(()=>command(state,reduce),/until they return/);
 assert.equal(transportWorkers(state,'a'),3);
 state=tick(tick(state));
 assert.equal(state.transportRoutes[0].trip.phase,'returning');
 assert.throws(()=>command(state,reduce),/until they return/);
 state=tick(tick(state));
 assert.equal(command(state,reduce).transportRoutes[0].workers,1);
});

test('a destination just below its target reports the exact shortfall when minimum is higher',()=>{
 let state=setup({[billets]:100});
 state.inventories[bid]=changeInventory(state.inventories[bid],'deposit',billets,90);
 state=depart(command(state,{...config,targetLoad:50,stockTarget:100,minLoad:25}));
 let route=transportReport(state,'r1');
 assert.equal(route.status,'target-below-minimum');
 assert.equal(route.waitingQuantity,10);
 assert.equal(route.trip,null);
 state=JSON.parse(JSON.stringify(state));
 assert.ok(validTransport(state));
 route=depart(command(state,{type:'configure-route',id:'r1',minLoad:10})).transportRoutes[0];
 assert.equal(route.trip.cargo,10);
 assert.equal(route.waitingQuantity,undefined);
});

test('priority ships first but every route respects the highest enabled origin reserve',()=>{
 let state=setup({[billets]:60});
 state=command(state,{...config,targetLoad:50,originReserve:40,priority:'low'});
 state=depart(command(state,{...config,targetLoad:50,originReserve:10,priority:'high'}));
 assert.equal(state.inventories[aid].goods[billets],40);
 assert.equal(state.transportRoutes[1].trip.cargo,20);
 assert.equal(state.transportRoutes[0].status,'origin-reserve');
 assert.ok(validTransport(JSON.parse(JSON.stringify(state))));
 state=command(state,{type:'pause-route',id:'r1',paused:true});
 state=tick(tick(tick(tick(state))));
 state=depart(state);
 assert.equal(state.inventories[aid].goods[billets],10);
 assert.equal(state.transportRoutes[1].trip.cargo,30);
});

test('origin reserve and priority reject invalid values before dispatch',()=>{
 assert.throws(()=>command(setup(),{...config,originReserve:-10}),/origin reserve/);
 assert.throws(()=>command(setup(),{...config,priority:'urgent'}),/priority/);
});

test('only unallocated axes can leave, and become available after unloading',()=>{
 const resourceId='hafted-stone-axe';
 let state=setup({[resourceId]:3});
 state.inventories[aid]=reserveInventory(state.inventories[aid],{
  id:'reservation:1',inventoryId:aid,resourceId,amount:2,purpose:'Crew equipment',requester:{type:'project',id:'equipment:forest'}
 });
 state=depart(command(state,{...config,resourceId,targetLoad:1}));
 assert.equal(state.inventories[aid].goods[resourceId],2);
 assert.equal(state.transportRoutes[0].trip.cargo,1);
 state=tick(state);
 assert.equal(state.inventories[bid].goods[resourceId],undefined);
 state=tick(state);
 assert.equal(state.inventories[bid].goods[resourceId],1);
 assert.equal(depart(tick(tick(state))).inventories[aid].goods[resourceId],2);
});

const axe='hafted-stone-axe';
const wornAxes=[{remaining:14000,count:1},{remaining:25000,count:1}];
const departWithWornAxes=()=>{
 let state=setup({});
 state.inventories[aid]=depositParcel(state.inventories[aid],axe,3,wornAxes);
 return depart(command(state,{...config,resourceId:axe,targetLoad:3}));
};
const reload=state=>JSON.parse(JSON.stringify(state));

test('worn equipment survives outbound travel, a full receiver, and reload with fresh units implicit',()=>{
 let state=departWithWornAxes();
 assert.deepEqual(state.transportRoutes[0].trip.condition,wornAxes);
 assert.equal(state.inventories[aid].goods[axe],undefined);
 state.inventories[bid]={...state.inventories[bid],capacity:{massKg:0}};
 state=reload(tick(tick(state)));
 assert.equal(state.transportRoutes[0].trip.phase,'blocked');
 assert.ok(validTransport(state));
 assert.deepEqual(state.transportRoutes[0].trip.condition,wornAxes);
 const invalid=reload(state);
 invalid.transportRoutes[0].trip.condition[0].count=4;
 assert.equal(validTransport(invalid),false);
 state.inventories[bid]={...state.inventories[bid],capacity:{}};
 state=tick(state);
 assert.equal(state.transportRoutes[0].trip.phase,'returning');
 assert.equal(state.transportRoutes[0].trip.condition,undefined);
 assert.equal(state.inventories[bid].goods[axe],3);
 assert.deepEqual(withdrawParcel(state.inventories[bid],axe,3).condition,wornAxes);
});

test('recalled equipment retains condition through both blocked legs without becoming a delivery',()=>{
 let state=departWithWornAxes();
 state.inventories[bid]={...state.inventories[bid],capacity:{massKg:0}};
 state=tick(tick(state));
 state=command(state,{type:'recall-route',id:'r1'});
 state.inventories[aid]={...state.inventories[aid],capacity:{massKg:0}};
 state=reload(tick(tick(state)));
 assert.equal(state.transportRoutes[0].trip.phase,'recall-blocked');
 assert.ok(validTransport(state));
 assert.deepEqual(state.transportRoutes[0].trip.condition,wornAxes);
 state.inventories[aid]={...state.inventories[aid],capacity:{}};
 state=tick(state);
 assert.equal(state.transportRoutes[0].trip,null);
 assert.equal(state.inventories[bid].goods[axe],undefined);
 assert.equal(state.inventories[aid].goods[axe],3);
 assert.deepEqual(withdrawParcel(state.inventories[aid],axe,3).condition,wornAxes);
});


test('inbound stock distinguishes blocked and loaded delivery from recall, return, and other cargo',()=>{
 let state=departWithWornAxes();
 const snapshot=(town='b',good=axe)=>inboundTransport(state,town,good);
 const empty={inTransit:0,blocked:0,nextArrivalDays:null,route:null};
 assert.deepEqual(snapshot('a'),empty);
 assert.deepEqual(snapshot('b',billets),empty);
 const route={routeId:'r1',originTownId:'a',phase:'outbound'};
 assert.deepEqual(snapshot(),{...empty,inTransit:3,nextArrivalDays:2,route});
 // A loaded shipment remains in motion when only future departures are paused.
 state=command(state,{type:'pause-route',id:'r1',paused:true});
 assert.deepEqual(snapshot(),{...empty,inTransit:3,nextArrivalDays:2,route});
 state.inventories[bid]={...state.inventories[bid],capacity:{massKg:0}};
 state=reload(tick(tick(state)));
 assert.deepEqual(snapshot(),{...empty,blocked:3,route:{...route,phase:'blocked'}});
 const recall=command(state,{type:'recall-route',id:'r1'});
 assert.deepEqual(inboundTransport(recall,'b',axe),empty);
 assert.deepEqual(inboundTransport(recall,'a',axe),empty);
 state.inventories[bid]={...state.inventories[bid],capacity:{}};
 state=tick(state);
 assert.equal(state.transportRoutes[0].trip.phase,'returning');
 assert.deepEqual(snapshot(),empty);
});
