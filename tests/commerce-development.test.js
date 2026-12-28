import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId,availableQuantity} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {frontierPlan,exchangeTravel} from '../src/simulation/council.js';
import {developmentReport} from '../src/simulation/development.js';
import {settlementOutlook} from '../src/game-ui/settlement-outlook.js';
import {publicWorksAuthority} from '../src/simulation/administration.js';

test('completed physical commerce earns recognition without agriculture or industry qualification',()=>{
 // Controlled economy fixture like the existing foreign-commerce tests:
 // starting provisions and raw fibre isolate the trade/progression chain.
 // No finished goods, learned technologies, events, or recognition are injected.
 const width=24,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:144},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row<5?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=input=>state=command(state??null,input,world);
 const tick=days=>state=advanceCampaign(state,days,world);
 const home=()=>state.settlements[0],nation=()=>state.nations[0];
 const stock=(id,town=home())=>availableQuantity(state.inventories[inventoryId(town.id)],id);
 act({type:'initialize',id:'commerce-progression',seed:25});
 act({type:'configure-scenario',scenario:{...state.scenario,foodDays:270,population:120,shelterPercent:200,logs:40,stone:85}});
 act({type:'found',cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:1});
 const foreign=state.settlements[1];
 act({type:'deposit-goods',inventoryId:inventoryId(home().id),resourceId:'flax-crop',amount:3,reason:'initialization'});
 for(const id of ['pathfinding','pack-trains','record-keeping','charters','guilds']){
  act({type:'start-research',id,workers:8});
  for(let i=0;i<140&&!nation().knowledge.includes(id);i++)tick(1);
  assert.ok(nation().knowledge.includes(id),id);
 }
 function build(definitionId,distance,bearing){
  act({type:'place-entity',definitionId,position:destination(home().position,distance,bearing,world.radius)});
  const site=state.facilities.at(-1);
  act({type:'queue-construction',id:site.id});
  act({type:'assign-workers',holderId:site.id,workers:2});
  tick(5);
  assert.equal(state.facilities.find(row=>row.id===site.id).lifecycle,'established');
  return site.id;
 }
 const loom=build('loom-house',130,0);
 act({type:'production-order',action:'add',id:loom,recipeId:'weave-cloth',mode:'quantity',target:2});
 tick(4);
 assert.equal(stock('flax-crop'),0);
 assert.equal(stock('woven-cloth'),2);
 const beforeMarketLogs=stock('pine-logs'),beforeMarketStone=stock('stone');
 build('marketplace',150,2);
 assert.equal(stock('woven-cloth'),0);
 assert.equal(stock('pine-logs'),beforeMarketLogs-3);
 assert.equal(stock('stone'),beforeMarketStone-6);
 tick(30-state.day%30);
 assert.notEqual(home().rank,'Encampment');
 assert.equal(developmentReport(state).stage,'tribe','Building a market alone earns no recognition');
 const scouting=frontierPlan(state,world,foreign.cell);
 assert.ok(scouting.days);
 act({type:'council',action:'scout',cell:foreign.cell});
 tick(scouting.days*2);
 assert.ok(state.council.relations[foreign.ownerId]);
 const terms={key:foreign.ownerId,from:home().id,to:foreign.id,give:'tools',q:4,get:'stone',k:2};
 const travel=exchangeTravel(state,world,terms.key,terms.from,terms.to);
 assert.ok(travel);
 const outbound=stock('tools'),incoming=stock('stone'),foreignStone=stock('stone',foreign);
 act({type:'council',action:'exchange',...terms});
 assert.equal(stock('tools'),outbound-terms.q);
 assert.equal(stock('stone',foreign),foreignStone-terms.k);
 assert.equal(developmentReport(state).paths.find(row=>row.id==='commerce').met,false);
 assert.ok(!settlementOutlook(state,world,home()).achievements.includes('Foreign exchange completed'));
 state=restore(JSON.parse(JSON.stringify(state)),world);
 tick(travel);
 const receipt=state.council.tradeHistory.at(-1);
 assert.equal(receipt.give,terms.give);
 assert.equal(receipt.get,terms.get);
 assert.ok(settlementOutlook(state,world,home()).achievements.includes('Foreign exchange completed'));
 assert.equal(stock('stone'),incoming+terms.k);
 assert.ok(developmentReport(state).paths.find(row=>row.id==='commerce').met);
 tick(30-state.day%30);
 assert.equal(developmentReport(state).stage,'settled');
 assert.deepEqual(Object.keys(nation().development.paths),['commerce']);
 assert.ok(!nation().knowledge.includes('wedges')&&!nation().knowledge.includes('cultivation'));
 const works=build('public-works',170,4);
 assert.ok(publicWorksAuthority(state,home()));
 act({type:'assign-workers',holderId:works,workers:0});
 assert.equal(publicWorksAuthority(state,home()),false);
 state=restore(JSON.parse(JSON.stringify(state)),world);
 assert.deepEqual(Object.keys(nation().development.paths),['commerce']);
});
