import test from 'node:test';
import assert from 'node:assert/strict';
import {governmentProgramStatus} from '../src/game-ui/government-program-status.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {destination} from '../src/world/operating-region.js';
import {regionalFoodPlan} from '../src/simulation/regional-programs.js';
import {regionalIndustryPlan} from '../src/simulation/regional-industry.js';
import {regionalWorksPlan} from '../src/simulation/regional-works.js';

function fixture(){
 const width=24,height=6,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args={})=>state=command(state??null,{type,...args},world);
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const assign=(id,workers)=>act('assign-workers',{holderId:id,workers});
 act('initialize',{id:'program-status',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:60,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99'});
 const home=state.settlements[0],point=(meters,bearing)=>destination(home.position,meters,bearing,world.radius);
 act('place-entity',{definitionId:'settlement',name:'Ridge',position:point(4000,0)});
 const ridge=state.settlements.at(-1);
 act('send-founders',{originId:home.id,destinationId:ridge.id,population:12,foodDays:0});
 tick();
 // This controlled UI fixture seeds recognition/knowledge, not regional
 // commitments. Offices, routes, orders and housing use normal commands.
 state={...state,nations:state.nations.map(n=>({...n,knowledge:[...new Set([...n.knowledge,'record-keeping','charters'])],
  development:{stage:'commonwealth',stageDay:state.day,paths:{industry:state.day}}}))};
 const structure=(definitionId,bearing)=>{
  act('place-entity',{definitionId,position:point(140,bearing),settlementId:home.id,associationMode:'manual'});
  const {id}=state.facilities.at(-1);
  act('queue-construction',{id});assign(id,3);tick(3);
  assert.equal(state.facilities.find(row=>row.id===id).lifecycle,'established');
  return id;
 };
 return {world,home,ridge,structure,act,tick,assign,
  read:id=>governmentProgramStatus(state,world,id),
  reload:()=>state=restore(JSON.parse(JSON.stringify(state)),world),get state(){return state;}};
}

test('Food Security status separates authorization, pantry coverage, real cargo and manual routes',()=>{
 const f=fixture(),office=f.structure('public-works',1.5),target=14,scope=[{townId:f.home.id,carriers:4,keepFree:5},{townId:f.ridge.id,carriers:0,keepFree:3}];
 const apply=(action,options={})=>f.act('regional-program',{id:'food',action,...options});
 const ridge=()=>f.read('food').rows.find(row=>row.townId===f.ridge.id);
 const home=()=>f.read('food').rows.find(row=>row.townId===f.home.id);
 assert.equal(f.read('food'),null);
 const quote=regionalFoodPlan(f.state,f.world,{scope,target});
 assert.equal(quote.shipments.length,1);
 apply('authorize',{scope,target,token:quote.token});
 assert.equal(f.read('food').authorization,'authorized');
 assert.equal(f.read('food').counts.operating,0);
 assert.equal(home().status,'covered');
 assert.equal(ridge().status,'waiting');
 apply('pause');
 assert.equal(f.read('food').authorization,'paused');
 assert.equal(ridge().status,'paused');
 f.assign(office,0);
 assert.ok(f.read('food').blocker);
 f.assign(office,1);apply('resume');f.assign(office,0);
 assert.equal(f.read('food').status,'awaiting-authority');
 assert.equal(ridge().status,'awaiting-authority');
 f.assign(office,1);f.tick();
 assert.equal(ridge().status,'operating');
 assert.ok(f.state.transportRoutes[0].trip?.cargo>0);
 apply('pause');
 assert.equal(f.read('food').authorization,'paused');
 assert.equal(ridge().status,'operating','Paid cargo remains in flight after a program pause');
 f.reload();
 assert.equal(ridge().status,'operating');
 apply('resume');
 const route=f.state.transportRoutes[0];
 f.act('configure-route',{id:route.id});
 assert.equal(f.read('food').authorization,'authorized');
 assert.equal(f.read('food').status,'needs-attention');
 assert.equal(ridge().status,'detached');
 assert.equal(f.read('food').counts.operating,0);
 assert.equal(f.state.transportRoutes[0].id,route.id);
 assert.ok(f.state.transportRoutes[0].trip?.cargo>0);
 assert.notEqual(f.read('food').label,'Active');
});

test('Industrial Development shows real funded batches, missing and unlinked orders, and authority',()=>{
 const f=fixture(),office=f.structure('records-office',3),shop=f.structure('woodworking-shelter',0);
 f.assign(shop,1);
 f.act('set-economic-plan',{townId:f.home.id,resourceId:'pine-planks',amount:16});
 const scope=[{townId:f.home.id,siteId:shop,recipeId:'saw-pine',workers:1,carriers:0,keepFree:0}];
 const apply=(action,options={})=>f.act('regional-program',{id:'industry',action,...options});
 apply('authorize',{scope,token:regionalIndustryPlan(f.state,f.world,scope).token});
 const status=()=>f.read('industry').rows[0].status;
 assert.equal(status(),'waiting');
 f.assign(office,0);assert.equal(f.read('industry').authorization,'awaiting-authority');
 assert.equal(status(),'awaiting-authority');
 f.assign(office,1);f.assign(shop,2);assert.equal(status(),'blocked');f.assign(shop,1);
 f.tick();
 assert.ok(f.state.facilities.find(site=>site.id===shop).batch);
 assert.equal(status(),'operating');
 apply('pause');assert.equal(f.read('industry').authorization,'paused');
 assert.equal(status(),'operating');
 f.tick(3);assert.equal(status(),'paused');
 f.act('production-order',{action:'unlink',id:shop,index:0});
 assert.equal(status(),'unlinked');
 apply('resume');assert.equal(f.read('industry').status,'needs-attention');
 f.act('production-order',{action:'cancel',id:shop,index:0});
 assert.equal(status(),'missing');
 f.reload();assert.equal(status(),'missing');
});

test('Public Works distinguishes approved shelter targets from actual paid work and completion',()=>{
 const f=fixture(),office=f.structure('public-works',1.5),townId=f.home.id;
 const current=f.state.settlements[0].housing;
 const scope=[{townId,kind:'housing',target:current+12,workers:1,keepFree:3,carriers:0}];
 const apply=(action,options={})=>f.act('regional-program',{id:'works',action,...options});
 apply('authorize',{scope,token:regionalWorksPlan(f.state,f.world,scope).token});
 assert.equal(f.read('works').status,'waiting');
 apply('pause');assert.equal(f.read('works').status,'paused');f.tick(8);
 assert.equal(f.state.settlements[0].housing,current);
 apply('resume');f.assign(office,0);
 assert.equal(f.read('works').status,'awaiting-authority');
 f.assign(office,1);
 for(let i=0;i<7&&!f.state.settlements[0].housingProject;i++)f.tick();
 assert.ok(f.state.settlements[0].housingProject);
 assert.equal(f.read('works').rows[0].status,'operating');
 apply('pause');assert.equal(f.read('works').rows[0].status,'operating');
 f.tick(4);assert.equal(f.state.settlements[0].housing,current+12);
 assert.equal(f.read('works').rows[0].status,'fulfilled');
 apply('resume');assert.equal(f.read('works').status,'fulfilled');
 assert.equal(f.read('works').counts.operating,0);
 f.reload();assert.equal(f.read('works').counts.fulfilled,1);
});
