// Controlled, real-command economy fixture. A compact synthetic land map
// and ample STARTING food and raw materials isolate market mechanics;
// this does not claim autonomous rivals or random geography are balanced.
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId,availableQuantity} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {exchangeTravel} from '../src/simulation/council.js';
import {tradeableStock,validateDeal} from '../src/simulation/exchange.js';
import {assessNation} from '../src/simulation/economic-assessment.js';
import {domesticNeeds} from '../src/simulation/domestic.js';

const width=24,height=6,side=.16;
const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
 const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
 return {properties:{id,type:'land',suitability:100-row,neighbors:[
  ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
  geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
})}),1180);
let state;
const act=(type,args={})=>state=command(state??null,{type,...args},world);
const tick=(days=1)=>{for(let i=0;i<days;i++)state=advanceCampaign(state,1,world);};
act('initialize',{id:'industry-trade',seed:25});
act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200,logs:40,stone:85}});
act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:1});
assert.ok(state.ageOfExchange);
const home=state.settlements[0],rival=state.nations[1],foreign=state.settlements.find(t=>t.id===rival.capitalId);
const live=town=>state.settlements.find(row=>row.id===town.id);
const stock=(town,id)=>availableQuantity(state.inventories[inventoryId(town.id)],id);
const terms={key:rival.id,from:home.id,to:foreign.id};
const deposit=(town,resourceId,amount)=>act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount,ownerId:town.ownerId,reason:'initialization'});
// Raw-only supplemental stock at the foreign source, before any trade.
// No finished goods are ever injected; all housewares must come from the saw/carver.
deposit(foreign,'stone',80);
act('place-entity',{definitionId:'woodworking-shelter',position:destination(home.position,150,0,world.radius)});
const mill=state.facilities.at(-1).id;
act('queue-construction',{id:mill});act('assign-workers',{holderId:mill,workers:2});
tick(4);
act('production-order',{id:mill,action:'add',mode:'maintain',recipeId:'saw-pine',target:6,priority:1});
act('production-order',{id:mill,action:'add',mode:'quantity',recipeId:'carve-housewares',target:96,priority:2});
act('set-economic-plan',{townId:home.id,specialization:'manufacturing'});
act('set-economic-plan',{townId:home.id,resourceId:'housewares',amount:4});
tick(10);
const spec=assessNation(state,world).byId.get(home.id).specialization;
assert.equal(spec.designated,'manufacturing');
assert.equal(spec.actual,'manufacturing','Actual specialization requires observed industry, not a label');
act('place-entity',{definitionId:'settlement',name:'Ridge',position:destination(home.position,4000,Math.PI/2,world.radius)});
const ridge=state.settlements.at(-1);
act('send-founders',{originId:home.id,destinationId:ridge.id,population:12,foodDays:7});
tick(4);
act('configure-route',{originId:home.id,destinationId:ridge.id,resourceId:'dried-apples',
 workers:2,targetLoad:36,minLoad:0,stockTarget:72,priority:'high'});
act('configure-route',{originId:home.id,destinationId:ridge.id,resourceId:'housewares',
 workers:1,targetLoad:4,minLoad:1,stockTarget:4,originReserve:4,priority:'normal'});
act('council',{action:'scout',cell:foreign.cell});
tick(16);
assert.ok(state.council.relations[rival.id],'contact is earned by visiting the rival');
for(let i=0;i<3;i++){act('council',{action:'gift',key:rival.id});tick(16);}
act('council',{action:'trade-pact',key:rival.id});
const travel=exchangeTravel(state,world,terms.key,terms.from,terms.to);
assert.ok(travel);
const before={day:state.day,home:stock(home,'stone'),foreignStock:stock(foreign,'housewares'),foreignHouseholds:domesticNeeds(state,live(foreign)).find(r=>r.id==='household').equipped,exports:tradeableStock(state,world,live(home),'housewares'),household:domesticNeeds(state,live(home)).find(r=>r.id==='household').equipped};
const deal={...terms,give:'housewares',q:4,get:'stone',k:2,interval:30};
validateDeal(state,world,deal,travel);
act('council',{action:'charter-exchange',...deal});
const targetDay=state.day+120;
const arrivals=[];
let lastCount=0;
while(state.day<targetDay){
 tick();
 if(state.council.trades>lastCount){
  arrivals.push(state.council.tradeHistory.at(-1));
  lastCount=state.council.trades;
 }
 if(state.day===targetDay-60){
  const saved=JSON.parse(JSON.stringify(state));
  state=restore(saved,world);assert.deepEqual(state,saved);
 }
}
const household=town=>domesticNeeds(state,live(town)).find(row=>row.id==='household').equipped;
const workshop=state.facilities.find(site=>site.id===mill);
const output=workshop.orders.find(order=>order.recipeId==='carve-housewares').produced;
const after={day:state.day,output,homeHouseholds:household(home),ridgeHouseholds:household(ridge),
 foreignHouseholds:household(foreign),homeStone:stock(home,'stone'),foreignStone:stock(foreign,'stone'),
 homeHousewares:stock(home,'housewares'),exports:arrivals.length,
 agreement:state.council.contracts[0],arrivals};
console.log(JSON.stringify({travel,actualSpecialization:spec.actual,before,after},null,2));
assert.ok(output>=48,'Actual manufactured output, not a seeded finished commodity');
assert.ok(arrivals.length>=3,'At least three chartered deliveries must complete');
assert.ok(arrivals.every(row=>row.give==='housewares'&&row.get==='stone'&&row.q===deal.q&&row.k===deal.k));
assert.ok(after.homeHouseholds>0&&after.ridgeHouseholds>0&&after.foreignHouseholds>0,'Manufactured goods must reach households in all three towns');
assert.ok(after.homeStone>=before.home+deal.k*arrivals.length,'Raw goods are physically received at the origin');
assert.ok(after.homeHousewares>=4,'Protected stock objective survives the exchanges');
// Finish any in-flight caravan and demonstrate a real reserve blocker and recovery.
tick(travel);
const held=stock(home,'housewares');
const tradeCount=state.council.trades;
act('set-economic-plan',{townId:home.id,resourceId:'housewares',amount:held});
const due=state.council.contracts[0].due;
tick(due-state.day);
assert.match(state.council.contracts[0].lastSkip,/protected stock/);
assert.equal(state.council.trades,tradeCount);
assert.equal(stock(home,'housewares'),held);
const skip=state.council.contracts[0].lastSkip;
const retry=state.council.contracts[0].due;
act('set-economic-plan',{townId:home.id,resourceId:'housewares',amount:4});
tick(retry-state.day+travel);
assert.equal(state.council.trades,tradeCount+1);
assert.equal(state.council.contracts[0].lastSkip,undefined);
console.log(JSON.stringify({reserveTest:{held,skip,recoveredDay:state.day,trades:state.council.trades}},null,2));
