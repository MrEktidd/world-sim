import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foodCrisis,foodCrisisMonitor,incomingFood,decliningFoodRisk} from '../src/simulation/food-security.js';
import {foodFlow,foodOutlook,foodRations,validFoodOutlook} from '../src/simulation/food-outlook.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {starterFood} from '../src/resources/goods.js';

const input={rations:350,demand:100,net:-100};
test('food warnings consider timely physical arrivals, not blocked or late cargo',()=>{
 assert.deepEqual(foodCrisis(input),{kind:'forecast',days:3.5});
 assert.equal(foodCrisis(input,()=>[{rations:200,days:2}]),null);
 for(const days of [5,null]){
  assert.equal(foodCrisis(input,()=>[{rations:1000,days}]).kind,'forecast');
 }
 assert.equal(foodCrisis({...input,net:0}),null,'a steady reserve is not a projected crisis');
 assert.equal(foodCrisis({...input,net:-30}),null,'the small pantry will last longer at observed burn');
 assert.equal(foodCrisis({...input,rations:0,net:0,shortfall:40}).kind,'shortage');
 assert.equal(foodCrisis({...input,rations:0,net:0,shortfall:3,shortageDays:3}).kind,'shortage');
 assert.equal(foodCrisis({...input,demand:0}),null);
 assert.equal(foodCrisis({...input,rations:0,net:null},()=>[{rations:500,days:1}]),null,
  'tomorrow’s delivery comes before tomorrow’s meal');
 assert.equal(foodCrisis({...input,rations:0,net:null},()=>[{rations:500,days:2}]).kind,'forecast');
});

function fixture(){
 const land=[[-.08,-.08],[.08,-.08],[.08,.08],[-.08,.08],[-.08,-.08]];
 const data=buildCellData({features:[34,99].map((id,i)=>({properties:{id,type:'land',height:25,neighbors:[i?34:99]},
  geometry:{type:'Polygon',coordinates:[land.map(([x,y])=>[x+i*.16,y])]}}))});
 const world=foundation(data,1180);
 const act=(state,input)=>command(state,input,world);
 const initial=act(act(null,{type:'initialize',seed:14,id:'food-forecast'}),
  {type:'found',nation:'River League',capital:'Haven',color:'#456789',cell:34});
 const id=initial.settlements[0].id;
 const tick=(state,count,options)=>advanceCampaign(state,count,world,options);
 return {initial,id,act,tick,world};
}

test('a high-speed batch stops on the warning day, then re-arms only after recovery',()=>{
 const {initial,id,tick,act}=fixture(),monitor=foodCrisisMonitor();
 let alerts;
 const options={stopAfterDay:next=>(alerts=monitor(next)).length>0};
 const paused=tick(initial,60,options);
 assert.ok(paused.day>1&&paused.day<30);
 assert.equal(alerts[0].town.id,id);
 assert.equal(alerts[0].kind,'forecast');
 assert.equal(paused.meals[id].shortfall,0);
 assert.deepEqual(paused,tick(initial,paused.day),'warning must not modify daily outcomes');
 const ignored=tick(paused,15,options);
 assert.equal(ignored.day,paused.day+15);
 assert.ok(ignored.meals[id].shortfall>0);
 const stocked=act(ignored,{type:'deposit-goods',inventoryId:inventoryId(id),resourceId:starterFood,amount:240});
 const recovered=tick(stocked,1,options);
 assert.deepEqual(alerts,[]);
 assert.equal(recovered.meals[id].shortfall,0);
 const secondPause=tick(recovered,60,options);
 assert.ok(secondPause.day<recovered.day+60);
 assert.equal(alerts[0].kind,'forecast');
});

test('old pantry-only points still restore without biasing meal averages',()=>{
 const {initial,id,tick,world}=fixture();
 const advanced=tick(initial,5);
 const legacy=structuredClone(advanced);
 for(const point of legacy.foodOutlook[id].samples){delete point.eaten;delete point.delivered;}
 assert.deepEqual(restore(legacy,world),legacy);
 assert.equal(foodFlow(legacy.foodOutlook[id].samples),null);
 const updated=tick(legacy,1);
 assert.deepEqual(foodFlow(updated.foodOutlook[id].samples),{readings:1,delivered:0,eaten:120});
 assert.equal(foodOutlook(updated,updated.settlements[0],world.radius).flow.readings,1);
 updated.foodOutlook[id].samples[0].eaten=-1;
 assert.equal(validFoodOutlook(updated),false);
});

test('delivery ETA excludes overseas stock and treats blocked cargo separately',()=>{
 const {initial,id}=fixture();
 const outbound={id:'en-route',destinationId:id,resourceId:starterFood,workers:1,travelHours:48,
  trip:{phase:'outbound',cargo:10,remainingHours:27}};
 const blocked={...outbound,id:'blocked',trip:{phase:'blocked',cargo:4}};
 const remote={...outbound,id:'elsewhere',destinationId:'other-town'};
 const arrivals=incomingFood({...initial,transportRoutes:[blocked,remote,outbound]},initial.settlements[0]);
 assert.deepEqual(arrivals,[{rations:foodRations(starterFood,10),days:4,kind:'route',id:'en-route'},
  {rations:foodRations(starterFood,4),days:null,kind:'route',id:'blocked'}]);
});

test('a single big hunt does not re-arm a running shortage',()=>{
 const {initial,id,tick,act}=fixture(),monitor=foodCrisisMonitor();
 const options={stopAfterDay:next=>monitor(next).length>0};
 const paused=tick(initial,60,options);
 const hungry=tick(paused,15,options);
 // Enough for eight meals, but not enough to rebuild a buffer while recovering.
 const brief=act(hungry,{type:'deposit-goods',inventoryId:inventoryId(id),resourceId:starterFood,amount:80});
 assert.equal(tick(brief,18,options).day,brief.day+18);
});

test('shrinking food source warns before a missed meal even above the scarce threshold',()=>{
 const {initial,id}=fixture(),town=initial.settlements[0];
 const site={id:'deer-ground',definitionId:'hunting',name:'North deer ground',
  ownerId:initial.playerId,settlementId:id,region:{type:'circle',radiusM:1000}};
 const samples=Array.from({length:7},(_,i)=>({day:i+1,rations:(492-42*i)*1000}));
 const day=7, state={...initial,day,facilities:[site],assignments:{[site.id]:{workers:12}},
  foodOutlook:{[id]:{samples}},meals:{[id]:{demand:120,met:120,shortfall:0,shortageDays:0}},
  worksiteActivity:{[site.id]:{calculation:{targets:{deer:{reserveShare:.55}}},
   foodSupply:{expected:80,peak:110,workers:12,samples:samples.map(x=>({day:x.day,rations:80}))}}}};
 const data={rations:240,demand:120,net:-42};
 assert.equal(foodCrisis(data),null,'the default four-day alert is not the reason');
 assert.equal(decliningFoodRisk(state,town,data).kind,'declining');
 assert.equal(decliningFoodRisk(state,town,data,()=>[{days:2,rations:800}]),null);
 const [warning]=foodCrisisMonitor()(state);
 assert.equal(warning.kind,'declining');
 assert.equal(warning.site.name,'North deer ground');
 assert.equal(state.meals[id].shortfall,0);
});
