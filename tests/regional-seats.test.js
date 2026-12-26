import test from 'node:test';
import assert from 'node:assert/strict';
import {developmentStage} from '../src/definitions/development.js';
import {advanceCampaign,command,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {capacity,frontier,frontierPlan,reach,territorialAdministration} from '../src/simulation/council.js';
import {settlementFood} from '../src/simulation/food.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {regionalSeatPlan,regionalSeatStatuses} from '../src/simulation/regional-seats.js';
import {foundation,settlementPosition} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const width=24,side=.16;
const world=foundation(buildCellData({features:Array.from({length:width*8},(_,id)=>{
 const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
 return {properties:{id,type:'land',suitability:100-row,neighbors:[
  ...(col?[id-1]:[]),...(col<width-1?[id+1]:[]),...(row?[id-width]:[]),...(row<7?[id+width]:[])]},
  geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
})}),1180);

function prepared({rivals=0}={}){
 let state=command(null,{type:'initialize',id:'regional-seat-test',seed:25},world);
 const act=input=>{state=command(state,input,world);return state;};
 const tick=days=>{state=advanceCampaign(state,days,world);};
 const nation=()=>state.nations[0];
 const reload=()=>{state=restore(JSON.parse(JSON.stringify(state)),world);};
 const civic=(action,cell)=>act({type:'council',action,cell});
 const nextDistrict=()=>frontier(state,world).filter(cell=>!state.owners[cell])
  .sort((a,b)=>frontierPlan(state,world,a).km-frontierPlan(state,world,b).km)[0];
 const survey=cell=>{
  const travel=frontierPlan(state,world,cell).days;
  assert.ok(travel);
  civic('scout',cell);tick(travel*2);
 };
 const research=id=>{
  if(nation().knowledge.includes(id))return;
  act({type:'start-research',id,workers:8});
  for(let i=0;i<160&&!nation().knowledge.includes(id);i++)tick(1);
  assert.ok(nation().knowledge.includes(id),id);
 };
 const build=(town,definitionId,bearing)=>{
  act({type:'place-entity',definitionId,settlementId:town.id,associationMode:'manual',
   position:destination(town.position,140,bearing,world.radius)});
  const site=state.facilities.at(-1);
  if(site.construction){
   act({type:'queue-construction',id:site.id});
   act({type:'assign-workers',holderId:site.id,workers:3});
   tick(3);
   assert.equal(state.facilities.find(row=>row.id===site.id).lifecycle,'established',definitionId);
  }
  return site.id;
 };
 const stock=(town,id)=>state.inventories[inventoryId(town.id)].goods[id]??0;
 const nationalStock=id=>stock(home,id)+stock(ridge,id)+state.transportRoutes.reduce((sum,route)=>
  sum+(route.originId===home.id&&route.resourceId===id?route.trip?.cargo??0:0),0);
 act({type:'configure-scenario',scenario:{...state.scenario,population:160,foodDays:360,shelterPercent:200,logs:60,stone:110}});
 act({type:'found',cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals});
 const home=state.settlements[0];
 assert.equal(capacity(state),3);
 build(home,'woodworking-shelter',0);build(home,'stockpile',2);
 for(const id of ['pathfinding','colonies','record-keeping','charters','councils'])research(id);
 assert.equal(capacity(state),7);
 const district=nextDistrict();survey(district);civic('claim',district);
 act({type:'place-entity',definitionId:'settlement',name:'Ridge',position:settlementPosition(world.cells,district)});
 const ridge=state.settlements.at(-1);
 act({type:'send-founders',originId:home.id,destinationId:ridge.id,population:64,foodDays:7});
 for(const [resourceId,workers,targetLoad,stockTarget] of [['dried-apples',2,36,100],['pine-logs',6,3,24],['stone',2,12,24]])
  act({type:'configure-route',originId:home.id,destinationId:ridge.id,resourceId,workers,targetLoad,stockTarget});
 tick(24);
 for(const resource of ['pine-logs','stone'])assert.ok(stock(ridge,resource)>=20,resource+' arrived on a regular route');
 assert.notEqual(developmentStage(nation()),'tribe');
 const timber=nationalStock('pine-logs'),stone=nationalStock('stone');
 const hall=build(ridge,'council-hall',0),office=build(ridge,'records-office',2);
 assert.equal(nationalStock('pine-logs'),timber-7,'actual Council hall and Records Office timber');
 assert.equal(nationalStock('stone'),stone-17,'actual Council hall and Records Office stone');
 for(let i=0;i<6;i++){
  act({type:'queue-housing',settlementId:ridge.id});act({type:'assign-workers',holderId:'housing:'+ridge.id,workers:2});tick(2);
 }
 tick(30);reload();
 assert.equal(developmentStage(nation()),'commonwealth');
 act({type:'set-charter',townId:ridge.id,charter:'territory'});
 assert.equal(capacity(state),13,'the first hall preserves the ordinary cap');
 const seat=()=>regionalSeatPlan(state,ridge.id);
 const commission=plan=>act({type:'regional-seat',action:'commission',townId:ridge.id,routeId:plan.route?.id,token:plan.token});
 return {home,ridge,hall,office,stock,seat,commission,act,civic,tick,reload,nextDistrict,survey,get state(){return state;}};
}

test('regional seat capacity enables a paid adjacent claim and safely leaves it above the cap after authority loss',()=>{
 const f=prepared();
 while(territorialAdministration(f.state).used<13){
  const cell=f.nextDistrict();f.survey(cell);f.civic('claim',cell);
 }
 const cell=f.nextDistrict();f.survey(cell);
 const plan=f.seat();
 assert.ok(plan.ready,JSON.stringify(plan.checks));
 assert.ok(plan.route.lastDelivery.amount>0);
 const saved=JSON.parse(JSON.stringify(f.state));
 assert.deepEqual(restore({...saved,version:26},world),saved);
 assert.throws(()=>f.civic('claim',cell),/Administration at capacity/);
 const originalReach=reach(f.state),stateBefore=f.state;
 f.commission(plan);
 assert.equal(f.state.inventories,stateBefore.inventories,'commissioning uses existing institutions');
 assert.deepEqual(territorialAdministration(f.state).available,4);
 assert.equal(reach(f.state),originalReach);
 const before=f.stock(f.home,'stone'),rations=settlementFood(f.state,f.home,world.radius).rations;
 const quoted=frontierPlan(f.state,world,cell);
 f.civic('claim',cell);
 assert.equal(f.stock(f.home,'stone'),before-quoted.stone);
 assert.ok(settlementFood(f.state,f.home,world.radius).rations<=rations-quoted.days*6);
 f.act({type:'assign-workers',holderId:f.office,workers:0});
 f.reload();
 const report=territorialAdministration(f.state);
 assert.deepEqual([report.limit,report.used,report.available,report.overCapacity],[13,14,0,1]);
 assert.equal(f.state.owners[cell],f.state.playerId);
 assert.equal(f.state.council.claims[cell],true);
 assert.equal(report.seats[0].active,false);
 const another=f.nextDistrict();f.survey(another);
 assert.throws(()=>f.civic('claim',another),/Administration at capacity/);
 f.act({type:'assign-workers',holderId:f.office,workers:1});
 assert.equal(capacity(f.state),17);
 f.act({type:'regional-seat',action:'revoke',townId:f.ridge.id,token:f.seat().token});
 f.reload();
 assert.equal(territorialAdministration(f.state).overCapacity,1);
 assert.equal(f.state.owners[cell],f.state.playerId);
});

test('stale, duplicate and foreign seat commands preserve existing designations; a closed route suspends the bonus',()=>{
 const f=prepared({rivals:1}),foreign=f.state.nations[1],quote=f.seat();
 assert.ok(quote.ready);
 assert.throws(()=>f.act({type:'regional-seat',action:'commission',townId:foreign.capitalId,token:quote.token}),/owned non-capital/);
 f.act({type:'pause-route',id:quote.route.id,paused:true});
 assert.throws(()=>f.commission(quote),/Resume the capital supply route/);
 f.act({type:'pause-route',id:quote.route.id,paused:false});
 f.commission(f.seat());
 assert.throws(()=>f.commission(quote),/already has/);
 const active=f.seat();
 f.act({type:'pause-route',id:active.route.id,paused:true});
 f.reload();
 assert.equal(capacity(f.state),13);
 assert.match(f.seat().blocker,/Resume the capital supply route/);
 const territoryLost={...f.state,owners:{...f.state.owners,[f.ridge.cell]:foreign.id}};
 assert.equal(regionalSeatStatuses(territoryLost)[0].active,false);
 const alternateActor={...f.state,playerId:foreign.id};
 assert.deepEqual(regionalSeatStatuses(alternateActor),[]);
 assert.throws(()=>command(alternateActor,{type:'regional-seat',action:'revoke',townId:f.ridge.id,token:active.token},world),/existing regional seat/);
 f.act({type:'regional-seat',action:'revoke',townId:f.ridge.id,token:active.token});
 f.act({type:'pause-route',id:active.route.id,paused:false});f.commission(f.seat());
 assert.throws(()=>f.act({type:'regional-seat',action:'revoke',townId:f.ridge.id,token:active.token}),/designation has changed/);
 const malformed=structuredClone(f.state);
 malformed.nations[0].regionalSeats.push(malformed.nations[0].regionalSeats[0]);
 assert.throws(()=>restore(malformed,world),/Invalid campaign/);
 f.reload();assert.equal(f.state.version,SIMULATION_VERSION);
});
