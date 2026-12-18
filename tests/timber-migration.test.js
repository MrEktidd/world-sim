import assert from 'node:assert/strict';
import test from 'node:test';
import {migrateTimber} from '../src/simulation/timber-migration.js';

test('legacy stock and cargo convert kilograms without losing or duplicating balances',()=>{
 const formerKey=JSON.stringify(['nation','town','wood','production']);
 const nextKey=JSON.stringify(['nation','town','pine-billets','production']);
 const unrelatedKey=JSON.stringify(['wood','town','stone','production']);
 const previous={
  scenario:{id:'early-tribe',wood:60},
  facilities:[],
  inventories:{
   'inventory:town':{goods:{wood:7.125,stone:40},reservations:{
    'reservation:1':{resourceId:'wood',amount:1.25,requester:{type:'entity',id:'entity'}}
   }}
  },
  transactions:[{resourceId:'wood',amount:7.125,text:'wood history'}],
  transportRoutes:[{id:'route',resourceId:'wood',targetLoad:8,minLoad:.25,stockTarget:15,
   originReserve:.5,lastDelivery:{day:5,amount:8},trip:{phase:'outbound',cargo:4.75}}],
  economicHistory:{daily:{1:{[formerKey]:7.125,[unrelatedKey]:2}},monthly:{2:{[formerKey]:4}},annual:{3:{[formerKey]:11}}},
  worksiteActivity:{forest:{output:{wood:2,'oak-logs':1},delivered:{wood:.125},
   lastDelivery:{day:5,settlementId:'town',goods:{wood:.125}},trip:{good:'wood',ticks:125,hours:1},delivery:'in-transit',
   calculation:{targets:{oak:{expected:{wood:1.23456789},actual:{wood:2,'oak-logs':1}}}}}}
 };
 const copy=structuredClone(previous);
 const next=migrateTimber(previous);
 assert.deepEqual(previous,copy,'migration must not mutate archive content');
 assert.deepEqual(next.scenario,{id:'early-tribe',timberLog:'pine-logs',logs:1});
 assert.deepEqual(next.inventories['inventory:town'].goods,{'pine-billets':7.125,stone:40});
 assert.equal(next.inventories['inventory:town'].reservations['reservation:1'].resourceId,'pine-billets');
 assert.equal(next.inventories['inventory:town'].reservations['reservation:1'].amount,1.25);
 assert.deepEqual(next.transportRoutes[0],{...previous.transportRoutes[0],resourceId:'pine-billets'});
 assert.deepEqual(next.transactions,[{resourceId:'pine-billets',amount:7.125,text:'wood history'}]);
 assert.deepEqual(next.economicHistory,{daily:{1:{[nextKey]:7.125,[unrelatedKey]:2}},monthly:{2:{[nextKey]:4}},annual:{3:{[nextKey]:11}}});
 const row=next.worksiteActivity.forest;
 assert.deepEqual(row.lastDelivery.goods,{'pine-billets':.125});
 assert.deepEqual(row.output,{'pine-billets':2,'oak-logs':1});
 assert.deepEqual(row.delivered,{'pine-billets':.125});
 assert.equal(row.calculation.targets.oak.expected['pine-billets'],1.23456789);
 assert.equal(row.trip,undefined);
 assert.equal(row.delivery,'empty');
});

test('release old construction holds together without touching paid production or unrelated holds',()=>{
 const inventoryId='inventory:town',ref=id=>({id,inventoryId});
 const waiting={id:'new-shelter',construction:{phase:'waiting',holds:[ref('reservation:1'),ref('reservation:2')],hours:0}};
 const paid={id:'existing-shelter',construction:{phase:'operational',holds:[],hours:24},recipeId:'haft-stone',batch:{startedDay:1,hours:8}};
 const previous={facilities:[waiting,paid],inventories:{[inventoryId]:{
  goods:{wood:12,stone:5},reservations:{
   'reservation:1':{resourceId:'wood',amount:12},
   'reservation:2':{resourceId:'stone',amount:4},
   'reservation:3':{resourceId:'stone',amount:1}
  }
 }}};
 const next=migrateTimber(previous);
 assert.deepEqual(next.inventories[inventoryId].goods,{'pine-billets':12,stone:5});
 assert.deepEqual(next.inventories[inventoryId].reservations,{'reservation:3':{resourceId:'stone',amount:1}});
 assert.deepEqual(next.facilities[0],{...waiting,construction:{phase:'waiting',holds:[],hours:0}});
 assert.equal(next.facilities[1],paid);
});
