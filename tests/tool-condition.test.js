import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conditionMax} from '../src/definitions/tool-condition.js';
import {availableQuantity,changeInventory,depositParcel,makeInventory,reserveInventory,settleReservation,splitCondition,
 validCondition,validInventory,wearReservation,withdrawParcel} from '../src/simulation/inventory.js';

const id='hafted-stone-axe',max=conditionMax(id);
const holder={id:'hut',ownerId:'nation'};
const requester={type:'entity',id:'site'};
const reservationId='reservation:1';
const make=()=>makeInventory(holder,'settlement');
const bins=(...entries)=>entries.map(([remaining,count])=>({remaining,count}));
const reserve=(inventory,amount)=>reserveInventory(inventory,{id:reservationId,resourceId:id,amount,
 inventoryId:inventory.id,purpose:'Log cutting',requester});

test('The oldest equipment moves first; splitting and merging parcels preserve wear',()=>{
 const source=depositParcel(make(),id,5,bins([7,2],[19,1]));
 const {inventory,condition}=withdrawParcel(source,id,1);
 assert.deepEqual(condition,bins([7,1]));
 assert.deepEqual(inventory.conditions[id],bins([7,1],[19,1]));
 const destination=depositParcel(depositParcel(make(),id,3,bins([7,1],[11,1])),id,1,condition);
 assert.deepEqual(destination.conditions[id],bins([7,2],[11,1]));
 assert.equal(withdrawParcel(inventory,id,4).inventory.conditions,undefined);
 assert.deepEqual(changeInventory(source,'withdraw',id,2).conditions[id],bins([19,1]));
 assert.deepEqual(source.conditions[id],bins([7,2],[19,1]));
});

test('Reserved condition stays independent and partial release and consume keep distinct wear',()=>{
 const source=depositParcel(make(),id,5,bins([7,2],[19,1]));
 const held=reserve(source,3);
 assert.deepEqual(held.reservations[reservationId].condition,bins([7,2],[19,1]));
 assert.equal(held.conditions,undefined);
 assert.equal(availableQuantity(held,id),2);
 const released=settleReservation(held,reservationId,requester,'release',1);
 assert.deepEqual(released.conditions[id],bins([7,1]));
 assert.deepEqual(released.reservations[reservationId].condition,bins([7,1],[19,1]));
 const consumed=settleReservation(released,reservationId,requester,'consume',1);
 assert.deepEqual(consumed.reservations[reservationId].condition,bins([19,1]));
 assert.equal(consumed.goods[id],4);
 const canceled=settleReservation(consumed,reservationId,requester,'cancel');
 assert.deepEqual(canceled.conditions[id],bins([7,1],[19,1]));
 assert.ok(validInventory(canceled));
});

test('Wear removes broken equipment from stock and reservation without touching free tools',()=>{
 let held=reserve(depositParcel(make(),id,5,bins([11,2],[25,1])),4);
 assert.throws(()=>wearReservation(held,reservationId,1,{type:'entity',id:'wrong'}),/requester/);
 const first=wearReservation(held,reservationId,11,requester);
 assert.equal(first.broken,2);
 held=first.inventory;
 assert.equal(held.goods[id],3);
 assert.equal(availableQuantity(held,id),1);
 assert.deepEqual(held.reservations[reservationId].condition,bins([14,1],[max-11,1]));
 assert.equal(held.conditions,undefined);
 const last=wearReservation(held,reservationId,max,requester);
 assert.equal(last.broken,2);
 assert.equal(last.inventory.goods[id],1);
 assert.equal(last.inventory.reservations[reservationId],undefined);
 assert.ok(validInventory(last.inventory));
});

test('Saved inventory accepts old pristine stock and rejects ambiguous or excess condition',()=>{
 const pristine=reserve(changeInventory(make(),'deposit',id,4),2);
 assert.ok(validInventory(JSON.parse(JSON.stringify(pristine))));
 for(const invalid of [null,[],bins([max,1]),bins([0,1]),bins([1,0]),bins([1,1.5]),bins([1,3]),
  bins([2,1],[1,1]),bins([1,1],[1,1])]){
  assert.equal(validCondition(id,invalid,2),false);
  assert.equal(validInventory({...pristine,conditions:{[id]:invalid}}),false);
  assert.equal(validInventory({...pristine,reservations:{[reservationId]:{
   ...pristine.reservations[reservationId],condition:invalid}}}),false);
 }
 assert.equal(validCondition('stone',bins([3,1]),2),false);
 assert.deepEqual(splitCondition(id,bins([1,2]),3,4),{taken:bins([1,2]),remaining:undefined});
 const worn=wearReservation(pristine,reservationId,1,requester).inventory;
 assert.ok(validInventory(JSON.parse(JSON.stringify(worn))));
});
