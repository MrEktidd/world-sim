import test from 'node:test';
import assert from 'node:assert/strict';
import {assessNation} from '../src/simulation/economic-assessment.js';
import {command,restore} from '../src/simulation/engine.js';
import {foodCrisisMonitor,incomingFood} from '../src/simulation/food-security.js';
import {depositParcel,inventoryId,makeInventory,movedParcelAges,withdrawParcel} from '../src/simulation/inventory.js';
import {projectPantry} from '../src/simulation/food-forecast.js';
import {foodRations} from '../src/simulation/food-outlook.js';
import {foundation} from '../src/simulation/foundation.js';
import {stampPerishables,spoilStores} from '../src/simulation/perishables.js';
import {validAges} from '../src/simulation/stock-age.js';
import {buildCellData} from '../src/world/cell-data.js';

const fish='cooked-fish';

function fixture(day=10){
 const land=[[-.08,-.08],[.08,-.08],[.08,.08],[-.08,.08],[-.08,-.08]];
 const data=buildCellData({features:[34,99].map((id,i)=>({properties:{id,type:'land',height:25,neighbors:[i?34:99]},
  geometry:{type:'Polygon',coordinates:[land.map(([x,y])=>[x+i*.16,y])]}}))});
 const world=foundation(data,1180);
 const initial=command(command(null,{type:'initialize',seed:14,id:'preservation'},world),
  {type:'found',nation:'River League',capital:'Haven',color:'#456789',cell:34},world);
 const town=initial.settlements[0],home=inventoryId(town.id);
 return {world,town,home,state:{...initial,day}};
}

test('cellar and transport turn the same lot into different remaining life without refreshing it',()=>{
 const ambient=makeInventory({id:'home'},'settlement'),cellar=makeInventory({id:'cellar'},'cellar');
 const fresh=depositParcel(ambient,fish,10,undefined,[{born:1,expiry:19,ticks:10000}]);
 const departure={day:2,ageOfExchange:true};
 const {ages}=withdrawParcel(fresh,fish,10);
 const cooled=movedParcelAges(departure,fish,10,ages,ambient,cellar);
 assert.deepEqual(cooled,[{born:1,expiry:53,ticks:10000}]);
 const shelf=depositParcel(cellar,fish,10,undefined,cooled);
 const travelling=movedParcelAges({...departure,day:5},fish,10,shelf.ages[fish],cellar);
 assert.deepEqual(travelling,[{born:1,expiry:21,ticks:10000}]);
 const back=movedParcelAges({...departure,day:5},fish,10,travelling,null,cellar);
 assert.deepEqual(back,cooled,'a same-day round trip does not refresh or discard the lot');
 const middle=makeInventory({id:'provisions'},'provisions');
 const half=movedParcelAges(departure,fish,10,ages,ambient,middle);
 assert.equal(half[0].expiry,27.5);
 assert.equal(validAges(fish,half,10,5),true);
 assert.equal(movedParcelAges(departure,fish,10,half,middle,ambient)[0].expiry,19);
});

test('fresh undated cargo is stamped at dispatch; only old units expire under mixed date cohorts',()=>{
 const {state,world,home}=fixture(), s={...state,day:14};
 const shelf=s.inventories[home], portions=[
  {born:1,expiry:13,ticks:2000},{born:8,expiry:26,ticks:3000}
 ];
 const perishable=depositParcel(shelf,fish,5,undefined,portions);
 const mixed=depositParcel(perishable,fish,7);
 const ages=movedParcelAges(s,fish,12,mixed.ages[fish],mixed);
 assert.deepEqual(ages,[...portions,{born:14,expiry:32,ticks:7000}]);
 const inventories={...s.inventories,[home]:depositParcel(shelf,fish,12,undefined,ages)};
 const restored=restore(JSON.parse(JSON.stringify({...s,inventories})),world);
 const dated=stampPerishables(restored);
 const decayed=spoilStores(dated);
 assert.equal(decayed.inventories[home].goods[fish],10);
 assert.equal(decayed.transactions.at(-1).amount,2);
 assert.deepEqual(decayed.inventories[home].ages[fish],ages.slice(1));
});

test('same-day spoilage excludes part of an inbound route and an entire barter from food forecasts',()=>{
 const {world,town,state}=fixture();
 const route={id:'delivery',originId:'other',destinationId:town.id,resourceId:fish,workers:1,travelHours:16,
  trip:{phase:'outbound',cargo:20,remainingHours:16,
   ages:[{born:1,expiry:12,ticks:12000},{born:4,expiry:18,ticks:8000}]}};
 const cart={key:'rival',due:12,cargo:[
  {from:'other',to:town.id,id:fish,amount:10,ages:[{born:3,expiry:18,ticks:10000}]},
  {from:town.id,to:'other',id:'dried-apples',amount:10,ages:[{born:1,expiry:12,ticks:10000}]}
 ]};
 const draft={...state,transportRoutes:[route],council:{...state.council,missions:[cart]}};
 assert.deepEqual(incomingFood(draft,town),[{kind:'route',id:'delivery',days:2,rations:foodRations(fish,8)}]);
 const report=assessNation(draft,world).byId.get(town.id);
 assert.equal(report.goods.get(fish).inbound,8);
 assert.equal(report.goods.get(fish).inboundAtRisk,12);
 assert.equal(report.food.incoming,foodRations(fish,8));
});

test('stable reserves with known bulk spoilage warn before the first missed meal',()=>{
 const {state,world,town,home}=fixture();
 const inventory=depositParcel({...state.inventories[home],goods:{}},fish,120,undefined,[{born:1,expiry:12,ticks:120000}]);
 const rations=foodRations(fish,120);
 const s={...state,inventories:{...state.inventories,[home]:inventory},
  foodOutlook:{[town.id]:{samples:[7,8,9,10].map(day=>({day,rations:rations*1000}))}}};
 const projection=projectPantry(s,town,world.radius,30,[],120);
 assert.equal(projection.firstShortage,2);
 assert.equal(projection.expired,rations-120);
 assert.equal(assessNation(s,world).byId.get(town.id).food.forecast.firstShortage,2);
 assert.deepEqual(foodCrisisMonitor()(s,world.radius).map(({kind,days})=>({kind,days})),[{kind:'forecast',days:2}]);
});
