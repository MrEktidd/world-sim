import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {assessNation} from '../src/simulation/economic-assessment.js';
import {distributionPlans} from '../src/simulation/distribution-plans.js';
import {regionalFoodPlan} from '../src/simulation/regional-programs.js';
import {regionalIndustryPlan} from '../src/simulation/regional-industry.js';
import {regionalWorksPlan,regionalWorksReport} from '../src/simulation/regional-works.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {foundation} from '../src/simulation/foundation.js';
import {immigrationOutlook} from '../src/simulation/immigration.js';
import {inventoryId,inventoryUsage} from '../src/simulation/inventory.js';
import {quantityTicks} from '../src/simulation/quantity.js';
import {dispatchTransport,supplyRouteTrail,transportTrailDays} from '../src/simulation/transport.js';
import {corridorLevel,roadWorkPlan} from '../src/simulation/corridors.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {landTrail,trailCellIds} from '../src/world/land-trail.js';
import {withRemainingResearch} from './research-fixture.js';

function fixture({rivals=0,population=60,latitude=0,height=6}={}){
 const width=24,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=latitude+row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args={})=>state=command(state??null,{type,...args},world);
 act('initialize',{id:'economic-campaign',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals});
 const home=state.settlements[0];
 const stock=(town,id)=>state.inventories[inventoryId(town.id)].goods[id]??0;
 const put=(town,resourceId,amount)=>act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount,ownerId:town.ownerId,reason:'initialization'});
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const research=id=>{
  act('start-research',{id,workers:1});state=withRemainingResearch(state,id,8);tick();
 };
 const point=(town,meters,bearing)=>destination(town.position,meters,bearing,world.radius);
 const place=(definitionId,town,meters,bearing,options={})=>{
  act('place-entity',{definitionId,position:point(town,meters,bearing),settlementId:town.id,associationMode:'manual',...options});
  return state.facilities.at(-1);
 };
 const settle=(name,meters,bearing,population,foodDays=7)=>{
  act('place-entity',{definitionId:'settlement',name,position:point(home,meters,bearing)});
  const town=state.settlements.at(-1);
  act('send-founders',{originId:home.id,destinationId:town.id,population,foodDays});
  return town;
 };
 const assign=(site,workers)=>act('assign-workers',{holderId:site.id,workers});
 const build=(site,workers)=>{act('queue-construction',{id:site.id});assign(site,workers);};
 const civicAuthority=(definition='public-works')=>{
  if(!state.day)tick();
  // Seed recognition and research for this focused logistics fixture.
  state={...state,nations:state.nations.map(nation=>nation.id!==state.playerId?nation:{...nation,
   knowledge:[...new Set([...nation.knowledge,'record-keeping','charters'])],
   development:{stage:'commonwealth',stageDay:state.day,paths:{industry:state.day}}})};
  const office=place(definition,home,140,definition==='public-works'?1.5:3);
  build(office,3);tick(3);
  assert.equal(state.facilities.find(site=>site.id===office.id).lifecycle,'established');
  return office;
 };
 const resizeStorage=(town,capacity)=>{
  const id=inventoryId(town.id);
  state={...state,inventories:{...state.inventories,[id]:{...state.inventories[id],capacity}}};
 };
 const reload=()=>state=restore(JSON.parse(JSON.stringify(state)),world);
 const report=()=>assessNation(state,world);
 const fork=()=>restore(JSON.parse(JSON.stringify(state)),world);
 return {world,home,act,tick,research,place,settle,assign,build,civicAuthority,report,reload,fork,stock,put,resizeStorage,get state(){return state;}};
}

function audit(state,id){
 const series=economicSeries(state.economicHistory,'annual',{resourceId:id,groupBy:'nation'});
 let ledger=0;
 for(const {rows} of series)for(const {category,amount} of rows){
  if(['production','initialization'].includes(category))ledger+=quantityTicks(id,amount);
  if(['consumption','loss'].includes(category))ledger-=quantityTicks(id,amount);
 }
 const shelves=Object.values(state.inventories).reduce((total,inv)=>total+quantityTicks(id,inv.goods[id]??0),0);
 const cargo=state.transportRoutes.reduce((total,route)=>total+quantityTicks(id,route.resourceId===id?route.trip?.cargo??0:0),0);
 assert.equal(shelves+cargo,ledger,id+' conservation');
}
function workforceNeverDuplicated(state){
 for(const town of state.settlements){
  const {assigned,eligible,activeCarriers}=workforceSummary(state,town);
  assert.ok(assigned<=Math.max(eligible,activeCarriers),town.name);
 }
}
const approve=(f,plan)=>f.act('approve-distribution-plan',{townId:plan.destination.id,resourceId:plan.id,
 originId:plan.origin.id,routeId:plan.cargo.id,expected:plan.cargo});

function foodProgramFixture(){
 const f=fixture(),ridge=f.settle('Stone Ridge',4000,0,12,0),mill=f.settle('Mill',4200,Math.PI,12,0);
 const office=f.civicAuthority();
 const args={target:14,scope:[{townId:f.home.id,carriers:4,keepFree:5},
  {townId:ridge.id,carriers:0,keepFree:3},{townId:mill.id,carriers:0,keepFree:3}]};
 const preview=(options=args)=>regionalFoodPlan(f.state,f.world,options);
 const apply=(action,options={})=>f.act('regional-program',{id:'food',action,...options});
 const authorize=plan=>apply('authorize',{...args,token:plan.token});
 return {f,ridge,mill,office,args,preview,apply,authorize};
}

test('regional Food Security authorizes physical shipments within shared caps and preserves manual stock policy',()=>{
 const {f,ridge,mill,args,preview,authorize}=foodProgramFixture();
 f.act('set-economic-plan',{townId:f.home.id,foodDays:40,specialization:'agriculture'});
 f.act('reserve-goods',{inventoryId:inventoryId(f.home.id),resourceId:'dried-apples',amount:4,
  purpose:'Held supplies',requester:{type:'project',id:'test'}});
 const before=f.state;
 const plan=preview();
 assert.equal(f.state,before);
 assert.equal(plan.shipments.length,2);
 assert.ok(plan.shipments.every(row=>row.origin.id===f.home.id&&row.days>0));
 assert.ok(plan.shipments.reduce((sum,row)=>sum+row.workers,0)<=args.scope[0].carriers);
 assert.ok(plan.rows.find(row=>row.town.id===f.home.id).reserve===40);
 assert.ok(preview({...args,scope:[...args.scope,{townId:'foreign',carriers:1,keepFree:0}]}).blocker);
 assert.throws(()=>authorize({...plan,token:'before-change'}),/proposal has changed/);
 authorize(plan);
 assert.equal(f.state.settlements[0].economicPlan,before.settlements[0].economicPlan);
 assert.equal(f.state.inventories,before.inventories);
 f.tick();
 assert.ok(f.state.transportRoutes.every(route=>route.trip?.phase==='outbound'));
 f.reload();
 f.tick(5);
 for(const town of [ridge,mill]){
  const route=f.state.transportRoutes.find(route=>route.destinationId===town.id);
  assert.ok(route.lastDelivery?.amount>0);
 }
 assert.equal(Object.values(f.state.inventories[inventoryId(f.home.id)].reservations).find(hold=>hold.purpose==='Held supplies').amount,4);
 audit(f.state,'dried-apples');workforceNeverDuplicated(f.state);
});

test('lost authority and pause stop new departures while blocked and recalled program loads remain physical',()=>{
 const {f,ridge,office,preview,authorize,apply}=foodProgramFixture();
 authorize(preview());
 f.assign(office,0);
 f.tick();
 assert.ok(f.state.transportRoutes.every(route=>route.status==='program-authority'&&!route.trip));
 f.assign(office,1);
 f.tick();
 const moving=f.state.transportRoutes.find(route=>route.destinationId===ridge.id);
 assert.ok(moving.trip?.cargo>0);
 f.resizeStorage(ridge,{massKg:0});
 apply('pause');
 f.reload();
 f.tick(2);
 assert.equal(f.state.transportRoutes.find(route=>route.id===moving.id).trip.phase,'blocked');
 f.act('recall-route',{id:moving.id});
 apply('revoke');
 f.reload();
 assert.equal(f.state.regionalPrograms,undefined);
 assert.equal(f.state.transportRoutes.find(route=>route.id===moving.id).trip.phase,'recalling');
 f.tick(3);
 const recalled=f.state.transportRoutes.find(route=>route.id===moving.id);
 assert.equal(recalled.trip,null);
 assert.equal(recalled.paused,true);
 audit(f.state,'dried-apples');
});

test('a stale workforce quote cannot authorize and manual route edits take immediate control',()=>{
 const {f,office,args,preview,authorize,apply}=foodProgramFixture();
 const quote=preview();
 const limited={...args,scope:args.scope.map(row=>({...row,carriers:0}))};
 assert.throws(()=>apply('authorize',{...limited,token:quote.token}),/proposal has changed/);
 f.assign(office,0);
 assert.throws(()=>authorize(quote),/Staff a Public Works Office/);
 f.assign(office,1);
 authorize(preview());
 const original=f.state.transportRoutes[0];
 f.act('configure-route',{id:original.id,stockTarget:20});
 assert.equal(f.state.transportRoutes[0].regionalProgram,undefined);
 apply('revoke');
 assert.equal(f.state.transportRoutes.length,1);
 assert.equal(f.state.transportRoutes[0].stockTarget,20);
 f.reload();
});

test('Industrial Development funds existing workshop batches, follows stock targets and honors pause, authority and manual unlink',()=>{
 const f=fixture(),office=f.civicAuthority('records-office');
 const shop=f.place('woodworking-shelter',f.home,130,0);
 f.build(shop,3);f.tick(2);f.assign(shop,1);
 const site=()=>f.state.facilities.find(row=>row.id===shop.id);
 const apply=(action,options={})=>f.act('regional-program',{id:'industry',action,...options});
 const scope=[{townId:f.home.id,siteId:shop.id,recipeId:'saw-pine',workers:1,carriers:0,keepFree:0}];
 const preview=()=>regionalIndustryPlan(f.state,f.world,scope);
 assert.match(preview().rows[0].blocker,/stock target/);
 f.act('set-economic-plan',{townId:f.home.id,resourceId:'pine-planks',amount:12});
 const quote=preview();
 assert.equal(quote.rows[0].quote.materials[0].id,'pine-logs');
 f.act('set-economic-plan',{townId:f.home.id,resourceId:'pine-planks',amount:16});
 assert.throws(()=>apply('authorize',{scope,token:quote.token}),/proposal has changed/);
 apply('authorize',{scope,token:preview().token});
 assert.equal(site().orders[0].target,16);
 const wood=f.stock(f.home,'pine-logs');
 f.assign(office,0);f.tick();
 assert.equal(f.stock(f.home,'pine-logs'),wood);
 f.assign(office,1);f.assign(shop,2);f.tick();
 assert.equal(f.stock(f.home,'pine-logs'),wood);
 f.assign(shop,1);f.tick();
 assert.ok(site().batch);
 assert.ok(f.stock(f.home,'pine-logs')<wood);
 apply('pause');f.reload();f.tick(3);
 assert.equal(site().batch,null);
 assert.ok(f.stock(f.home,'pine-planks')>0);
 const paid=f.stock(f.home,'pine-logs');
 f.tick(2);assert.equal(f.stock(f.home,'pine-logs'),paid);
 f.act('production-order',{action:'unlink',id:shop.id,index:0});
 apply('revoke');f.reload();
 assert.equal(site().orders[0].regionalProgram,undefined);
 assert.equal(site().orders[0].linkedStockTarget,undefined);
 assert.equal(site().orders[0].target,16);
 f.tick(3);assert.ok(f.stock(f.home,'pine-logs')<paid);
 audit(f.state,'pine-logs');audit(f.state,'pine-planks');
});

test('Public Works waits for committed materials and builds only scoped existing plans and shelter',()=>{
 const f=fixture({population:90}),ridge=f.settle('Ridge',4000,0,20),office=f.civicAuthority();
 const store=f.place('plank-storehouse',ridge,150,0),untouched=f.place('woodworking-shelter',ridge,190,1);
 f.put(ridge,'dried-apples',160);f.put(ridge,'stone',8);
 f.put(ridge,'pine-planks',6);
 const requester={type:'project',id:'manual-planks'},inventory=inventoryId(ridge.id);
 f.act('reserve-goods',{inventoryId:inventory,resourceId:'pine-planks',amount:6,requester,purpose:'Manual construction stock'});
 const hold=Object.values(f.state.inventories[inventory].reservations).find(hold=>hold.purpose==='Manual construction stock');
 const scope=[{townId:ridge.id,kind:'site',siteId:store.id,workers:1,keepFree:1,carriers:0},
  {townId:f.home.id,kind:'housing',target:f.home.housing+12,workers:1,keepFree:5,carriers:0}];
 const act=(action,options={})=>f.act('regional-program',{id:'works',action,...options});
 const preview=()=>regionalWorksPlan(f.state,f.world,scope);
 const plan=preview();
 const status=()=>f.state.facilities.find(site=>site.id===store.id).construction.phase;
 assert.equal(plan.rows.find(row=>row.town.id===ridge.id).status,'Waiting for local materials');
 f.assign(office,0);
 assert.throws(()=>act('authorize',{scope,token:plan.token}),/Staff a Public Works Office/);
 f.assign(office,1);act('authorize',{scope,token:preview().token});
 f.tick(8);assert.equal(status(),'plan');
 assert.equal(f.state.settlements[0].housing,f.home.housing+12);
 f.act('release-reservation',{inventoryId:inventory,reservationId:hold.id,requester});
 act('pause');f.reload();f.tick(7);assert.equal(status(),'plan');
 f.assign(office,0);
 assert.throws(()=>act('resume'),/Staff a Public Works Office/);
 f.assign(office,1);act('resume');
 for(let day=0;day<7&&status()==='plan';day++)f.tick();
 assert.equal(status(),'building',regionalWorksReport(f.state,f.world).rows.find(row=>row.town.id===ridge.id).status);
 assert.equal(f.state.assignments[store.id].workers,1);
 assert.equal(f.stock(ridge,'pine-planks'),0);
 act('revoke');f.reload();f.tick(5);
 assert.equal(status(),'operational');
 assert.equal(f.state.facilities.find(site=>site.id===untouched.id).construction.phase,'plan');
 audit(f.state,'pine-planks');audit(f.state,'stone');
});

test('Public Works pays normal road costs on the one approved corridor and never upgrades it again',()=>{
 const f=fixture(),ridge=f.settle('Ridge',4000,0,12);
 f.civicAuthority();
 f.research('pathfinding');f.research('route-surveying');
 f.act('configure-route',{originId:f.home.id,destinationId:ridge.id,resourceId:'stone',targetLoad:4,workers:0});
 const route=f.state.transportRoutes[0];
 const scope=[{townId:f.home.id,kind:'road',routeId:route.id,level:1,workers:1,keepFree:4,carriers:0}];
 const plan=regionalWorksPlan(f.state,f.world,scope);
 assert.equal(plan.rows[0].status,'Ready to fund');
 const stone=f.stock(f.home,'stone'),logs=f.stock(f.home,'pine-logs');
 f.act('regional-program',{id:'works',action:'authorize',scope,token:plan.token});
 f.tick(12);f.reload();
 assert.equal(corridorLevel(f.state,route),1);
 assert.equal(f.stock(f.home,'stone'),stone-6);
 assert.equal(f.stock(f.home,'pine-logs'),logs-2);
 assert.equal(regionalWorksReport(f.state,f.world).rows[0].status,'Road standard met');
 f.tick(12);
 assert.equal(f.state.facilities.filter(site=>site.definitionId.startsWith('road-')).length,1);
 audit(f.state,'stone');audit(f.state,'pine-logs');
});

test('three complementary towns sustain a physical food, industry and construction chain with regional approvals',()=>{
 const f=fixture({population:120}),farmTown=f.settle('Fieldstead',3100,Math.PI,33,0),ridge=f.settle('Stone Ridge',3700,0,35,0);
 f.civicAuthority();f.civicAuthority('records-office');
 for(const id of ['cultivation','field-systems','granaries','grain-processing','pathfinding','colonies'])f.research(id);
 f.put(farmTown,'dried-apples',220);f.put(ridge,'dried-apples',190);
 f.put(farmTown,'pine-logs',14);f.put(farmTown,'stone',16);f.put(farmTown,'tools',2);
 f.put(farmTown,'barley-crop',32);f.put(farmTown,'pine-billets',300);
 f.put(ridge,'pine-logs',20);f.put(ridge,'stone',4);
 const field=f.place('farm',farmTown,365,1,{region:{type:'circle',radiusM:155}});
 const granary=f.place('granary',farmTown,77,0),kitchen=f.place('grain-kitchen',farmTown,100,2);
 const shop=f.place('woodworking-shelter',f.home,160,2),store=f.place('plank-storehouse',ridge,150,0);
 f.assign(field,4);f.act('configure-farm',{id:field.id,repeat:true});f.act('sow-farm',{id:field.id});
 for(const site of [granary,kitchen,shop])f.build(site,2);
 f.tick(6);f.assign(kitchen,1);f.assign(shop,1);
 f.act('set-facility-recipe',{id:kitchen.id,recipeId:'cook-bulk-barley'});
 const local=(town,resourceId,amount,specialization)=>f.act('set-economic-plan',{townId:town.id,resourceId,amount,specialization});
 local(farmTown,'barley-crop',32,'agriculture');local(f.home,'pine-planks',3,'manufacturing');local(ridge,'pine-logs',4,'frontier');
 local(farmTown,'pine-logs',14,'agriculture');
 const stock=f.stock(f.home,'pine-logs');
 if(stock)f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'pine-logs',amount:stock,reason:'loss'});
 let approvals=0;
 const commit=(id,scope,quote,target)=>{
  f.act('regional-program',{id,action:'authorize',scope,token:quote.token,target});approvals++;
 };
 const industryScope=[{townId:f.home.id,siteId:shop.id,recipeId:'saw-pine',workers:1,carriers:0,keepFree:0,exportBuffer:12}];
 commit('industry',industryScope,regionalIndustryPlan(f.state,f.world,industryScope));
 const worksScope=[{townId:ridge.id,kind:'site',siteId:store.id,workers:1,keepFree:0,carriers:0},
  {townId:farmTown.id,kind:'housing',target:farmTown.housing+24,workers:1,keepFree:1,carriers:0}];
 commit('works',worksScope,regionalWorksPlan(f.state,f.world,worksScope));
 const trail=(origin,town,resourceId)=>{
  const plan=distributionPlans(f.state,f.world,{townId:town.id,resourceId}).find(row=>row.origin?.id===origin.id&&row.cargo);
  assert.ok(plan,origin.name+' can supply '+resourceId+' to '+town.name);
  approve(f,plan);approvals++;
 };
 // A frontier stock objective protects its local construction timber.
 local(f.home,'pine-logs',4,'manufacturing');
 const timber=distributionPlans(f.state,f.world,{townId:f.home.id,resourceId:'pine-logs',newRouteWorkerLimit:()=>2}).find(row=>row.origin?.id===ridge.id&&row.cargo);
 assert.ok(timber,'two carriers fit with a frontier builder');
 f.act('configure-route',timber.cargo);approvals++;
 f.tick(24);f.reload();
 const produced=f.state.facilities.find(site=>site.id===shop.id).orders[0].produced;
 assert.ok(produced>=9);
 trail(f.home,ridge,'pine-planks');
 f.tick(12);f.reload();
 const ridgeWork=regionalWorksReport(f.state,f.world).rows.find(row=>row.town.id===ridge.id);
 assert.equal(f.state.facilities.find(site=>site.id===store.id).lifecycle,'established',JSON.stringify({status:ridgeWork.status,workers:ridgeWork.workers,
  stock:f.stock(ridge,'pine-planks'),stone:f.stock(ridge,'stone'),route:f.state.transportRoutes.find(route=>route.resourceId==='pine-planks')}));
 assert.ok(f.stock(f.home,'pine-planks')>=3,'the industry reserve stays local');
 assert.ok(f.state.settlements.find(town=>town.id===farmTown.id).housing>=farmTown.housing+24);
 f.act('set-charter',{townId:f.home.id,charter:'industry'});
 f.act('set-charter',{townId:ridge.id,charter:'territory'});
 for(let day=0;day<220&&(f.report().byId.get(farmTown.id).goods.get('cooked-grain')?.available??0)<35;day++)f.tick();
 assert.ok((f.report().byId.get(farmTown.id).goods.get('cooked-grain')?.available??0)>=35,JSON.stringify({
  kitchen:f.state.facilities.find(site=>site.id===kitchen.id),field:f.state.farmCycles[field.id],
  supplies:f.report().byId.get(farmTown.id).food.days,day:f.state.day}));
 f.act('set-charter',{townId:farmTown.id,charter:'agriculture'});
 const apples=f.stock(f.home,'dried-apples');
 if(apples)f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'dried-apples',amount:apples,reason:'loss'});
 const foodScope=[{townId:farmTown.id,carriers:3,keepFree:1},{townId:f.home.id,carriers:0,keepFree:1},{townId:ridge.id,carriers:0,keepFree:1}];
 const quote=regionalFoodPlan(f.state,f.world,{scope:foodScope,target:7});
 assert.ok(quote.shipments.some(row=>row.destination.id===f.home.id&&row.origin.id===farmTown.id&&row.id==='cooked-grain'));
 commit('food',foodScope,quote,7);
 f.tick(8);f.reload();
 assert.ok(f.state.transportRoutes.some(route=>route.regionalProgram==='food'&&route.destinationId===f.home.id&&route.lastDelivery));
 assert.deepEqual(new Set(f.state.settlements.map(town=>town.charter)),new Set(['industry','agriculture','territory']));
 // Identical commitments by individual controls need one command per route
 // and order, and both queue and crew commands for each of three projects.
 const equivalentManualOrders=quote.shipments.length+2+1+2*3;
 assert.ok(approvals<equivalentManualOrders);
 for(const good of ['cooked-grain','barley-crop','pine-logs','pine-planks','stone'])audit(f.state,good);
 workforceNeverDuplicated(f.state);
});

test('designation is reversible and leaves real output and eligibility to established sites',()=>{
 const f=fixture();
 f.act('set-economic-plan',{townId:f.home.id,specialization:'agriculture',foodDays:21,resourceId:'stone',amount:12});
 const first=f.report();
 assert.equal(f.report(),first);
 assert.equal(first.towns[0].specialization.designated,'agriculture');
 assert.equal(first.towns[0].specialization.actual,'generalist');
 assert.equal(first.towns[0].goods.get('stone').objective,12);
 assert.throws(()=>f.act('set-economic-plan',{townId:f.home.id,specialization:'unknown'}),/specialization/);
 assert.throws(()=>f.act('set-economic-plan',{townId:f.home.id,resourceId:'stone',amount:.5}),/quantity/);
 assert.throws(()=>f.act('set-economic-plan',{townId:f.home.id,foodDays:366}),/reserve/);
 const old=JSON.parse(JSON.stringify(f.state));old.version=18;delete old.settlements[0].economicPlan;
 assert.equal(restore(old,f.world).version,SIMULATION_VERSION);
 const corrupt=structuredClone(f.state);corrupt.settlements[0].economicPlan.goods.stone=-2;
 assert.throws(()=>restore(corrupt,f.world),/Invalid campaign/);
 f.reload();
 f.act('set-economic-plan',{townId:f.home.id,specialization:'forestry',resourceId:'stone',amount:0});
 assert.equal(f.report().towns[0].specialization.actual,'generalist');
 assert.equal(f.report().towns[0].goods.get('stone').objective,0);
});

test('recommendations require approval and committed blocked shipments stay outside stock and forecasts',()=>{
 const f=fixture(),ridge=f.settle('Stone Ridge',4000,0,12,0);
 f.put(ridge,'stone',24);
 f.act('set-economic-plan',{townId:ridge.id,foodDays:21});
 const plans=distributionPlans(f.state,f.world,{townId:ridge.id});
 const plan=plans.find(row=>row.cargo?.resourceId==='dried-apples');
 assert.ok(plan);
 assert.equal(f.state.transportRoutes.length,0);
 assert.equal(f.report().byId.get(ridge.id).food.forecast.firstShortage,1);
 approve(f,plan);
 assert.equal(f.state.transportRoutes.length,1);
 assert.throws(()=>approve(f,plan),/proposal has changed/);
 f.tick();
 const moving=f.report().byId.get(ridge.id).goods.get('dried-apples');
 assert.equal(moving.available,0);
 assert.equal(moving.inbound,plan.load);
 const outbound=f.report().byId.get(f.home.id).goods.get('dried-apples');
 assert.equal(outbound.outbound,plan.load);
 f.resizeStorage(ridge,{massKg:inventoryUsage(f.state.inventories[inventoryId(ridge.id)]).massKg});
 f.tick(plan.days);
 const blocked=f.report().byId.get(ridge.id).goods.get('dried-apples');
 assert.equal(blocked.blocked,plan.load);
 assert.equal(blocked.inbound,0);
 assert.equal(f.report().byId.get(ridge.id).food.forecast.firstShortage,1);
 f.reload();
 audit(f.state,'dried-apples');workforceNeverDuplicated(f.state);
 f.resizeStorage(ridge,{});
 f.tick();
 const received=f.report().byId.get(ridge.id).goods.get('dried-apples');
 assert.ok(received.history.imported>0&&received.available>0);
 assert.equal(f.report().byId.get(ridge.id).goods.get('stone').stored,24);
 audit(f.state,'dried-apples');
});

test('two years of farm cycles support a workshop capital and a materials outpost',()=>{
 const f=fixture({population:84});
 const granaryTown=f.settle('Fieldstead',3100,Math.PI,30),ridge=f.settle('Stone Ridge',3700,0,16);
 f.research('cultivation');
 f.act('claim-research-supplies',{id:'cultivation'});
 assert.throws(()=>f.place('farm',granaryTown,365,1,{region:{type:'circle',radiusM:155}}),/operating area/);
 f.research('field-systems');f.research('granaries');f.research('grain-processing');
 f.research('wedges');f.research('axes');f.research('food-preservation');
 f.act('set-economic-plan',{townId:granaryTown.id,specialization:'agriculture',resourceId:'barley-crop',amount:32});
 f.act('set-economic-plan',{townId:f.home.id,specialization:'manufacturing'});
 f.act('set-economic-plan',{townId:ridge.id,specialization:'extraction',foodDays:14});
 f.put(granaryTown,'pine-logs',10);f.put(granaryTown,'stone',16);f.put(granaryTown,'tools',2);
 f.put(granaryTown,'barley-crop',32);f.put(granaryTown,'pine-billets',300);
 f.put(ridge,'stone',200);f.put(f.home,'pine-billets',350);
 const farm=f.place('farm',granaryTown,365,1,{region:{type:'circle',radiusM:155}});
 assert.ok(farm.farming.seed>4&&farm.farming.potential.yield>400);
 f.assign(farm,4);
 f.act('configure-farm',{id:farm.id,repeat:true});
 f.act('sow-farm',{id:farm.id});
 const granary=f.place('granary',granaryTown,77,0);
 const kitchen=f.place('grain-kitchen',granaryTown,100,2);
 const tools=f.place('toolmaker',f.home,190,0);
 const shelter=f.place('woodworking-shelter',f.home,160,2);
 f.build(granary,1);f.build(kitchen,1);f.build(tools,2);f.build(shelter,2);f.tick(8);
 f.assign(kitchen,1);
 f.act('set-facility-recipe',{id:kitchen.id,recipeId:'cook-bulk-barley'});
 f.act('set-facility-recipe',{id:tools.id,recipeId:'haft-stone'});
 f.act('set-facility-recipe',{id:shelter.id,recipeId:'saw-pine'});
 for(const town of [f.home,ridge])f.act('configure-route',{originId:granaryTown.id,destinationId:town.id,
  resourceId:'cooked-grain',workers:1,targetLoad:8,stockTarget:18});
 f.act('configure-route',{originId:ridge.id,destinationId:f.home.id,resourceId:'stone',workers:1,targetLoad:16,stockTarget:30,originReserve:10});
 f.tick(353);f.reload();
 assert.ok(f.state.transportRoutes.filter(route=>route.resourceId==='cooked-grain').every(route=>route.lastDelivery));
 assert.ok(f.report().byId.get(granaryTown.id).goods.get('cooked-grain').outputCapacity>0);
 assert.equal(f.report().byId.get(granaryTown.id).specialization.actual,'agriculture');
 assert.equal(f.report().byId.get(f.home.id).specialization.actual,'manufacturing');
 assert.ok(f.stock(f.home,'hafted-stone-axe')>30);
 f.tick(360);f.reload();
 for(const good of ['barley-crop','dried-apples','cooked-grain','pine-billets','hafted-stone-axe','stone'])audit(f.state,good);
 workforceNeverDuplicated(f.state);
 const history=economicSeries(f.state.economicHistory,'annual',{resourceId:'barley-crop',settlementId:granaryTown.id}).flatMap(row=>row.rows);
 assert.ok(history.filter(row=>row.category==='production').reduce((sum,row)=>sum+row.amount,0)>2000);
});

test('immigration alongside industry and domestic logistics reports residents and eligible workers separately',()=>{
 const f=fixture({population:60}),town=f.settle('Junction',4500,0,12);
 f.research('welcoming-customs');
 f.put(town,'dried-apples',1000);
 f.act('immigration',{...immigrationOutlook(f.state,f.world).policy,townId:f.home.id,percentage:25});
 f.act('set-economic-plan',{townId:f.home.id,specialization:'commerce',foodDays:21});
 f.act('set-economic-plan',{townId:town.id,resourceId:'stone',amount:45});
 const plan=distributionPlans(f.state,f.world,{townId:town.id,resourceId:'stone'}).find(row=>row.cargo);
 assert.ok(plan);
 approve(f,plan);
 let admissions=0;
 for(let month=0;month<24;month++){
  const before=f.report().byId.get(f.home.id).workforce;
  f.tick(30);
  const after=f.report().byId.get(f.home.id).workforce;
  const immigration=immigrationOutlook(f.state,f.world);
  assert.ok(immigration.admitted<=immigration.annualLimit);
  assert.ok(after.eligible<=after.population);
  if(f.state.immigration.admissions.length>admissions&&month<4)assert.ok(after.population>=before.population);
  admissions=f.state.immigration.admissions.length;
  if(month===11)f.reload();
 }
 assert.ok(admissions>1);
 assert.equal(f.state.transportRoutes[0].lastDelivery.amount>0,true);
 assert.ok(f.report().byId.get(f.home.id).workforce.population>0);
 audit(f.state,'stone');workforceNeverDuplicated(f.state);f.reload();
});

test('rivals research and found secondary settlements on owned reachable land with normal cohorts and cargo',()=>{
 const f=fixture({rivals:3,population:70});
 assert.equal(f.state.nations.length,4);
 assert.throws(()=>f.act('set-economic-plan',{townId:f.state.settlements[1].id,foodDays:7}),/your settlements/);
 f.tick(310);f.reload();
 const rivals=f.state.nations.slice(1);
 const departures=f.state.events.filter(event=>event.type==='send-founders');
 assert.ok(departures.length>=2,JSON.stringify(rivals.map(n=>n.knowledge)));
 for(const event of departures){
  const town=f.state.settlements.find(t=>t.id===event.entityId);
  const owner=rivals.find(n=>n.id===event.ownerId);
  assert.ok(owner.knowledge.includes('colonies'));
  assert.equal(f.state.owners[town.cell],town.ownerId);
  assert.ok(!town.capital);
 }
 f.tick(420);f.reload();
 workforceNeverDuplicated(f.state);
 audit(f.state,'dried-apples');
});

test('granaries accept reserve goods and preservation converts rather than cloning food',()=>{
 const f=fixture();
 f.research('granaries');f.research('food-preservation');
 const granary=f.place('granary',f.home,200,0);
 const dryer=f.place('drying-shed',f.home,250,1);
 f.build(granary,2);f.build(dryer,2);f.tick(3);
 f.act('set-facility-recipe',{id:dryer.id,recipeId:'dry-apples'});
 f.put(f.home,'apples-crop',150);
 f.act('deposit-local-goods',{settlementId:f.home.id,resourceId:'barley-crop',amount:12,reason:'initialization'});
 assert.equal(f.state.inventories[inventoryId(granary.id)].goods['barley-crop'],12);
 assert.equal(f.stock(f.home,'barley-crop'),0);
 assert.throws(()=>f.act('deposit-goods',{inventoryId:inventoryId(granary.id),resourceId:'stone',amount:1}),/storage/i);
 f.tick(3);f.reload();
 const produced=Object.values(f.state.economicHistory.daily).flatMap(Object.entries)
  .filter(([key])=>key.includes('"dried-apples","production"')).reduce((sum,[,amount])=>sum+amount,0);
 assert.ok(produced>=2);
 assert.ok((f.state.inventories[inventoryId(granary.id)].goods['dried-apples']??0)>0);
 audit(f.state,'apples-crop');audit(f.state,'dried-apples');
});

test('waiting jobs share partial construction stock and the export floor protects it',()=>{
 const f=fixture(),town=f.settle('Ridge',4000,0,12);
 f.put(town,'stone',5);
 const first=f.place('woodworking-shelter',town,190,0),second=f.place('woodworking-shelter',town,190,2);
 f.build(first,0);f.build(second,0);
 const stone=f.report().byId.get(town.id).goods.get('stone');
 assert.equal(stone.available,5);
 assert.equal(stone.constructionCommitted,5);
 assert.equal(stone.constructionMissing,3);
 assert.equal(stone.exportable,0);
 f.act('configure-route',{originId:town.id,destinationId:f.home.id,resourceId:'stone',workers:1,targetLoad:2});
 f.tick();
 assert.equal(f.state.transportRoutes[0].status,'construction-reserve');
 assert.equal(f.stock(town,'stone'),5);
});

test('a building can source an interchangeable construction input in its own unit',()=>{
 const f=fixture(),town=f.settle('Ridge',4000,0,12);
 f.put(town,'pine-logs',2);
 f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'stone',amount:f.stock(f.home,'stone'),reason:'loss'});
 f.put(f.home,'limestone-raw',1);
 const workshop=f.place('woodworking-shelter',town,190,0);
 f.build(workshop,0);
 const plan=distributionPlans(f.state,f.world,{townId:town.id}).find(row=>row.cargo?.resourceId==='limestone-raw');
 assert.ok(plan);
 assert.equal(plan.load,.04);
 approve(f,plan);
 f.assign(workshop,1);
 f.tick(6);
 assert.equal(f.state.facilities.find(site=>site.id===workshop.id).lifecycle,'established');
 audit(f.state,'limestone-raw');
});

test('negotiated exchange uses the selected depot, honors reserves and can recur until an embargo',async()=>{
 const {dynamicMarket}=await import('../src/simulation/exchange.js');
 const {exchangeTravel}=await import('../src/simulation/council.js');
 const f=fixture({rivals:1,population:90}),partner=f.state.nations[1];
 const capital=f.state.settlements.find(town=>town.id===partner.capitalId);
 const depot=f.settle('Exchange Depot',3300,Math.PI/2,30);
 f.act('council',{action:'scout',cell:capital.cell});f.tick(16);
 assert.ok(f.state.council.relations[partner.id]);
 for(let i=0;i<2;i++){
  f.act('council',{action:'gift',key:partner.id});
  f.tick(16);
 }
 f.act('council',{action:'trade-pact',key:partner.id});
 f.put(depot,'dried-apples',300);f.put(depot,'tools',60);f.put(depot,'pine-billets',150);
 f.put(capital,'stone',120);
 const travel=exchangeTravel(f.state,f.world,partner.id,depot.id,capital.id);
 const quote=()=>dynamicMarket(f.state,f.world,partner.id,depot,capital,travel);
 const offer=quote().find(row=>row.give==='tools'&&row.get==='stone')??quote()[0];
 assert.ok(offer);
 const terms={key:partner.id,from:depot.id,to:capital.id,give:offer.give,get:offer.get,q:offer.q,k:offer.k,interval:30};
 f.act('set-economic-plan',{townId:depot.id,resourceId:offer.give,amount:f.stock(depot,offer.give)});
 assert.throws(()=>f.act('council',{action:'exchange',...terms}),/protected stock/);
 f.act('set-economic-plan',{townId:depot.id,resourceId:offer.give,amount:0});
 const before=f.stock(depot,offer.give),capitalWorkers=workforceSummary(f.state,f.home).assigned;
 const consumed=()=>f.state.economicHistory.daily[f.state.day]?.[JSON.stringify([depot.ownerId,depot.id,offer.give,'consumption'])]??0;
 const priorConsumed=consumed();
 f.act('council',{action:'charter-exchange',...terms});
 const provisions=quantityTicks(offer.give,consumed())-quantityTicks(offer.give,priorConsumed);
 assert.equal(quantityTicks(offer.give,f.stock(depot,offer.give)),quantityTicks(offer.give,before)-quantityTicks(offer.give,offer.q)-provisions,'Outgoing lot and any rations taken from the same food are debited exactly once');
 assert.equal(f.state.council.duty[depot.id],2);
 assert.equal(workforceSummary(f.state,f.home).assigned,capitalWorkers);
 f.reload();f.tick(travel);
 assert.equal(f.state.council.tradeHistory.at(-1).to,capital.id);
 const first=f.state.council.trades;
 f.tick(36);assert.ok(f.state.council.trades>first);
 f.act('council',{action:'embargo',key:partner.id});
 const suspended=f.state.council.trades;
 f.tick(360*2);
 assert.equal(f.state.council.trades,suspended);
 assert.equal(f.state.council.relations[partner.id].tradePact,false);
 assert.ok(f.state.council.relations[partner.id].grievances);
 f.reload();
});

test('roads and depot pack frames raise actual freight capacity after paid construction',async()=>{
 const {transportReport}=await import('../src/simulation/transport.js');
 const {corridorLevel}=await import('../src/simulation/corridors.js');
 const f=fixture(),town=f.settle('Road End',13000,Math.PI/2,12);
 for(const id of ['pathfinding','route-surveying','road-construction','pack-trains'])f.research(id);
 f.put(f.home,'pack-frame',2);f.put(f.home,'pine-billets',200);
 f.act('configure-route',{originId:f.home.id,destinationId:town.id,resourceId:'pine-billets',targetLoad:80,workers:2,stockTarget:100});
 const id=f.state.transportRoutes.at(-1).id;
 const base=transportReport(f.state,id);
 const logs=f.stock(f.home,'pine-logs');
 f.act('pause-route',{id,paused:true});
 f.act('order-road',{routeId:id,workers:2});
 assert.equal(corridorLevel(f.state,f.state.transportRoutes[0]),0);
 f.tick(3);
 assert.ok(f.stock(f.home,'pine-logs')<logs);
 assert.equal(corridorLevel(f.state,f.state.transportRoutes[0]),1);
 f.act('order-road',{routeId:id,workers:2});f.tick(4);
 assert.equal(corridorLevel(f.state,f.state.transportRoutes[0]),2);
 f.act('equip-route-frames',{id,equipped:true});
 assert.ok(transportReport(f.state,id).capacity>base.capacity);
 assert.throws(()=>f.act('remove-route',{id}),/pack frames/);
 f.act('pause-route',{id,paused:false});f.tick();
 assert.ok(f.state.transportRoutes[0].trip.cargo>base.capacity);
 f.reload();f.tick(6);
 audit(f.state,'pine-billets');audit(f.state,'pack-frame');workforceNeverDuplicated(f.state);
});

test('food age survives local transfers and logs spoilage aboard a physical route',()=>{
 const f=fixture(),town=f.settle('Far Store',37000,Math.PI/2,12);
 f.tick();
 f.put(f.home,'cooked-fish',20);
 f.tick(17);
 const food=f.state.inventories[inventoryId(f.home.id)];
 assert.ok(food.ages['cooked-fish']?.[0]?.expiry>f.state.day);
 const stockpile=f.place('stockpile',f.home,120,0);
 f.act('transfer-goods',{inventoryId:food.id,toInventoryId:inventoryId(stockpile.id),resourceId:'cooked-fish',amount:2});
 const moved=f.state.inventories[inventoryId(stockpile.id)].ages['cooked-fish'][0];
 assert.equal(moved.expiry,food.ages['cooked-fish'][0].expiry);
 f.act('configure-route',{originId:f.home.id,destinationId:town.id,resourceId:'cooked-fish',targetLoad:12,workers:1});
 f.tick();
 const trip=f.state.transportRoutes[0].trip;
 assert.equal(trip?.ages?.[0].expiry,moved.expiry);
 f.reload();f.tick(5);
 assert.equal(f.stock(town,'cooked-fish'),0);
 assert.ok(f.state.transactions.some(t=>t.resourceId==='cooked-fish'&&t.reason==='loss'&&t.from.startsWith('cargo:')));
 audit(f.state,'cooked-fish');
});

test('a chartered administration queues existing plans and respects its worker reserve and revocation',()=>{
 const f=fixture(),warehouse=f.place('plank-storehouse',f.home,180,0);
 const town=()=>f.state.settlements.find(row=>row.id===f.home.id);
 assert.throws(()=>f.act('set-administration',{townId:f.home.id,policy:{roles:['construction'],keepFree:4,carriers:0,priority:'building'}}),/charters/);
 f.research('record-keeping');f.research('charters');
 f.put(f.home,'pine-planks',6);
 const free=workforceSummary(f.state,town()).unassigned;
 f.act('set-administration',{townId:f.home.id,policy:{roles:['construction'],keepFree:free,carriers:0,priority:'building'}});
 f.tick(24);assert.equal(f.state.facilities.find(site=>site.id===warehouse.id).construction.phase,'plan');
 f.act('set-administration',{townId:f.home.id,policy:{roles:['construction','reserves'],keepFree:4,carriers:0,priority:'building'}});
 f.tick(42);f.reload();
 assert.equal(f.state.facilities.find(site=>site.id===warehouse.id).lifecycle,'established');
 assert.equal(town().economicPlan.foodDays,14);
 f.act('set-administration',{townId:f.home.id,policy:null});
 f.research('permanent-storage');
 const other=f.place('pottery-kiln',f.home,175,2);
 f.tick(36);
 assert.equal(f.state.facilities.find(site=>site.id===other.id).construction.phase,'plan');
});

test('temperate seasonal windows follow the hemisphere and persistent saves migrate to format 20',async()=>{
 const {farmWindow}=await import('../src/simulation/farm-calendar.js');
 const {barley}=await import('../src/definitions/cultivation.js');
 assert.equal(farmWindow(barley,[10,50],5,'sow').open,false);
 assert.equal(farmWindow(barley,[10,-50],5,'sow').open,true);
 assert.equal(farmWindow(barley,[10,4],5,'sow').open,true);
 assert.ok(farmWindow(barley,[10,50],340,'harvest').next>360);
 const f=fixture(),saved=JSON.parse(JSON.stringify(f.state));
 saved.version=19;delete saved.ageOfExchange;
 const restored=restore(saved,f.world);
 assert.equal(restored.version,SIMULATION_VERSION);
 assert.deepEqual(restored.inventories,saved.inventories);
 assert.equal(restored.ageOfExchange,true);
});

test('a northern farm trades its surplus and supplies its capital after an in-flight reload',async()=>{
 const {farmWindow}=await import('../src/simulation/farm-calendar.js');
 const {barley}=await import('../src/definitions/cultivation.js');
 const {exchangeTravel}=await import('../src/simulation/council.js');
 const {transportReport}=await import('../src/simulation/transport.js');
 const f=fixture({rivals:1,population:90,latitude:45}),partner=f.state.nations[1];
 const market=f.state.settlements.find(town=>town.id===partner.capitalId);
 const fieldstead=f.settle('Fieldstead',3100,Math.PI,30);
 for(const id of ['cultivation','field-systems','granaries','grain-processing'])f.research(id);
 f.put(fieldstead,'pine-logs',10);f.put(fieldstead,'stone',16);f.put(fieldstead,'tools',2);
 f.put(fieldstead,'barley-crop',32);f.put(fieldstead,'pine-billets',240);
 const farm=f.place('farm',fieldstead,365,1,{region:{type:'circle',radiusM:155}});
 f.assign(farm,4);
 assert.equal(farmWindow(barley,farm.position,f.state.day,'sow').open,false);
 assert.throws(()=>f.act('sow-farm',{id:farm.id}),/sowing|season|planting window/i);
 const granary=f.place('granary',fieldstead,77,0),kitchen=f.place('grain-kitchen',fieldstead,100,2);
 f.build(granary,1);f.build(kitchen,1);
 f.act('council',{action:'scout',cell:market.cell});f.tick(16);
 assert.ok(f.state.council.relations[partner.id]);
 const sow=farmWindow(barley,farm.position,f.state.day,'sow');
 f.tick(sow.next-f.state.day);
 f.act('sow-farm',{id:farm.id});
 const production=id=>Object.values(f.state.economicHistory.daily).flatMap(Object.entries)
  .filter(([key])=>key.includes(JSON.stringify(id)+',"production"')).reduce((total,[,amount])=>total+amount,0);
 for(let day=0;day<180&&!production('barley-crop');day++)f.tick();
 assert.ok(production('barley-crop')>100,'the open window produces an actual crop');
 f.assign(kitchen,1);
 f.act('set-facility-recipe',{id:kitchen.id,recipeId:'cook-bulk-barley'});
 f.act('configure-route',{originId:fieldstead.id,destinationId:f.home.id,
  resourceId:'cooked-grain',workers:1,targetLoad:8,stockTarget:18});
 for(let day=0;day<12&&!f.state.transportRoutes[0].trip?.cargo;day++)f.tick();
 const route=f.state.transportRoutes[0];
 assert.ok(route.trip?.cargo>0&&route.trip.ages?.length,'domestic load is physical and aged');
 const travel=exchangeTravel(f.state,f.world,partner.id,fieldstead.id,market.id);
 assert.ok(travel>0);
 f.put(market,'stone',150);
 f.act('transfer-goods',{inventoryId:inventoryId(granary.id),toInventoryId:inventoryId(fieldstead.id),resourceId:'barley-crop',amount:20});
 f.act('council',{action:'exchange',key:partner.id,from:fieldstead.id,to:market.id,give:'barley-crop',get:'stone',q:16,k:1});
 const flight=f.state.council.missions.find(m=>m.negotiated);
 assert.ok(flight?.cargo[0].ages?.length,'foreign load retains the age of the harvested grain');
 f.reload();
 assert.deepEqual(f.state.transportRoutes[0].trip,route.trip);
 assert.deepEqual(f.state.council.missions.find(m=>m.negotiated),flight);
 f.tick(Math.max(travel,transportReport(f.state,route.id).etaDays)+4);
 assert.ok(f.state.transportRoutes[0].lastDelivery?.amount>0);
 const received=f.state.council.tradeHistory.at(-1);
 assert.equal(received.from,fieldstead.id);
 assert.equal(received.to,market.id);
 assert.equal(received.q,16);
 assert.equal(received.k,1);
 for(const good of ['barley-crop','cooked-grain','stone'])audit(f.state,good);
 workforceNeverDuplicated(f.state);
});


test('a shortage invitation makes accepting, declining, and embargoing different physical choices',async()=>{
 const {exchangeTravel}=await import('../src/simulation/council.js');
 const f=fixture({rivals:1,population:90,height:20}),partner=f.state.nations[1];
 const foreign=f.state.settlements.find(t=>t.id===partner.capitalId);
 const supplier=f.settle('Ridge supplies',43000,0,16,7);
 f.put(supplier,'stone',120);
 f.put(supplier,'dried-apples',120);
 f.act('council',{action:'scout',cell:foreign.cell});f.tick(16);
 assert.ok(f.state.council.relations[partner.id]);
 while(f.state.day%14!==13)f.tick();
 const store=inventoryId(foreign.id);
 for(const [resourceId,amount] of Object.entries(f.state.inventories[store].goods))
  if(amount)f.act('withdraw-goods',{inventoryId:store,resourceId,amount,ownerId:foreign.ownerId,reason:'loss'});
 f.put(foreign,'dried-apples',20);f.put(foreign,'stone',120);
 f.tick();
 const offer=f.state.council.invitations?.find(o=>o.key===partner.id);
 assert.equal(offer?.need?.kind,'food');
 assert.equal(offer.get,'stone');
 const travel=exchangeTravel(f.state,f.world,offer.key,offer.from,offer.to);
 assert.ok(travel>0);
 const order=(state,type,args)=>command(state,{type,...args},f.world);
 const civic=(state,action,args)=>order(state,'council',{action,...args});
 const go=(state,n)=>advanceCampaign(state,n,f.world);
 const baseline=f.fork();
 const terms={...offer,invitationDay:offer.day};
 const loaded=civic(f.fork(),'exchange',terms);
 const closure=civic(f.fork(),'embargo',{key:partner.id});
 assert.throws(()=>civic(closure,'exchange',terms),/embargo|suspended|offer|invitation/i);
 assert.equal(closure.council.missions.filter(m=>m.negotiated).length,0);
 const moving=loaded.council.missions.find(m=>m.negotiated);
 assert.ok(moving?.cargo.length===2);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(loaded)),f.world).council.missions,loaded.council.missions);
 const alreadySent=civic(loaded,'embargo',{key:partner.id});
 const horizon=travel+14;
 const [comparison,traded,embargoed,inFlightEmbargo]=[baseline,loaded,closure,alreadySent].map(s=>go(s,horizon));
 const imports=s=>s.council.tradeHistory?.filter(t=>t.key===partner.id).length??0;
 assert.deepEqual([comparison,traded,embargoed,inFlightEmbargo].map(imports),[0,1,0,1]);
 const stone=s=>s.inventories[inventoryId(f.home.id)].goods.stone??0;
 assert.equal(stone(traded)-stone(comparison),offer.k);
 const consumed=s=>economicSeries(s.economicHistory,'annual',{resourceId:offer.give,settlementId:foreign.id})
  .flatMap(p=>p.rows).filter(r=>r.category==='consumption').reduce((n,r)=>n+r.amount,0);
 assert.ok(consumed(traded)>consumed(comparison),'the rival ate supplied food, not just receiving cargo');
 const domestic=order(f.fork(),'configure-route',{originId:supplier.id,destinationId:f.home.id,resourceId:'stone',
  workers:3,targetLoad:offer.k,stockTarget:stone(baseline)+offer.k});
 const alternative=go(domestic,horizon);
 assert.ok(alternative.transportRoutes[0].lastDelivery,'no foreign deal is required to supply the capital');
 assert.equal(alternative.transportRoutes[0].lastDelivery.amount,offer.k);
 assert.ok(alternative.transportRoutes[0].lastDelivery.day>traded.council.tradeHistory.at(-1).day);
 assert.ok(alternative.transportRoutes[0].workers>moving.crew);
 if(process.env.WORLD_SIM_EXCHANGE_PROOF)console.log(JSON.stringify({offered:{give:offer.give,quantity:offer.q,
  get:offer.get,returnQuantity:offer.k},etaDays:travel,rivalFoodConsumed:{declined:consumed(comparison),accepted:consumed(traded)},
  playerStone:{declined:stone(comparison),accepted:stone(traded),domestic:stone(alternative)},
  domesticWorkers:alternative.transportRoutes[0].workers,tradeWorkers:moving.crew,
  domesticFirstDeliveryDay:alternative.transportRoutes[0].lastDelivery.day-baseline.day,
  tradeDeliveryDay:traded.council.tradeHistory.at(-1).day-baseline.day}));
 for(const state of [comparison,traded,embargoed,inFlightEmbargo,alternative]){
  audit(state,'stone');audit(state,offer.give);workforceNeverDuplicated(state);
 }
});

test('a town can supply household goods to a neighbour after covering local needs and its stock goal',()=>{
 const f=fixture(),ridge=f.settle('Stone Ridge',4000,0,12,7);
 f.put(ridge,'dried-apples',40);
 const id='housewares',row=town=>f.report().byId.get(town.id).goods.get(id);
 f.act('set-economic-plan',{townId:f.home.id,resourceId:id,amount:3});
 const local=row(f.home).domestic,requested=row(ridge).domestic;
 assert.ok(local>0&&requested>0);
 f.put(f.home,id,local+3);
 assert.equal(row(f.home).exportable,0);
 f.put(f.home,id,requested);
 assert.equal(row(f.home).exportable,requested);
 const plan=distributionPlans(f.state,f.world,{townId:ridge.id,resourceId:id}).find(row=>row.cargo);
 assert.equal(plan.load,requested);
 approve(f,plan);
 f.tick();
 assert.equal(row(f.home).outbound,requested);
 f.reload();
 f.tick(29);
 assert.equal(f.stock(f.home,id),3);
 assert.equal(f.stock(ridge,id),0);
 assert.equal(row(f.home).domestic,0);
 assert.equal(row(ridge).domestic,0);
 assert.equal(row(ridge).shortage,0,'a durable issue must not imply daily consumption');
 audit(f.state,id);
});

test('a completed workshop target does not propose importing its former materials',()=>{
 const f=fixture({population:120}),ridge=f.settle('Timber Ridge',4000,0,40,7);
 f.put(ridge,'pine-logs',20);
 const shop=f.place('woodworking-shelter',f.home,145,0);
 f.build(shop,2);f.tick(3);
 f.act('production-order',{id:shop.id,action:'add',recipeId:'saw-pine',mode:'maintain',target:6});
 f.tick(5);
 assert.equal(f.stock(f.home,'pine-planks'),6);
 const available=f.stock(f.home,'pine-logs');
 if(available)f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'pine-logs',amount:available});
 const plans=()=>distributionPlans(f.state,f.world,{townId:f.home.id,resourceId:'pine-logs'}).filter(p=>p.cargo);
 assert.equal(plans().length,0);
 f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'pine-planks',amount:6});
 assert.ok(plans().length>0,'a newly unmet order needs actual supplies');
});

test('Food Security discounts spoiled inbound lots while honoring viable in-flight and same-day cargo',()=>{
 const {f,ridge,args,preview,apply}=foodProgramFixture();
 const options={target:7,scope:args.scope.slice(0,2)};
 f.put(f.home,'cooked-fish',12);
 f.act('configure-route',{originId:f.home.id,destinationId:ridge.id,resourceId:'cooked-fish',
  targetLoad:12,stockTarget:12,workers:1,priority:'high'});
 const plan=preview(options);
 assert.equal(plan.shipments[0]?.id,'dried-apples');
 apply('authorize',{...options,token:plan.token});
 const byGood=(state,id)=>state.transportRoutes.find(route=>route.resourceId===id);
 const supplies=state=>byGood(state,'dried-apples');
 const immediate=dispatchTransport(f.state,f.world);
 assert.equal(byGood(immediate,'cooked-fish').trip.cargo,12);
 assert.equal(supplies(immediate).status,'target-met','a viable same-day shipment reserves the target');
 const id=inventoryId(f.home.id),inventory=f.state.inventories[id],expiry=f.state.day+1;
 const aging={...inventory,ages:{...inventory.ages,'cooked-fish':[{born:f.state.day,expiry,ticks:quantityTicks('cooked-fish',12)}]}};
 const sameDay=dispatchTransport({...f.state,inventories:{...f.state.inventories,[id]:aging}},f.world);
 assert.equal(byGood(sameDay,'cooked-fish').trip.cargo,12);
 assert.ok(supplies(sameDay).trip?.cargo>0,'same-day cargo reserves only food arriving fresh');
 apply('pause');f.tick();apply('resume');
 const state=f.fork(),manual=byGood(state,'cooked-fish');
 assert.equal(manual.trip.phase,'outbound');
 assert.ok(manual.trip.ages[0].expiry>state.day+1);
 const withManual=route=>({...state,transportRoutes:state.transportRoutes.map(row=>row===manual?route:row)});
 const viable=dispatchTransport(state,f.world);
 assert.equal(supplies(viable).status,'target-met');
 const expiring=withManual({...manual,trip:{...manual.trip,ages:manual.trip.ages.map(lot=>({...lot,expiry:state.day+1}))}});
 assert.ok(supplies(dispatchTransport(expiring,f.world)).trip?.cargo>0,'cargo expiring on arrival needs a stable replacement');
 const blocked=withManual({...manual,status:'blocked',trip:{...manual.trip,phase:'blocked',remainingHours:0}});
 assert.ok(supplies(dispatchTransport(blocked,f.world)).trip?.cargo>0);
 const recalled=command(state,{type:'recall-route',id:manual.id},f.world);
 assert.ok(supplies(dispatchTransport(recalled,f.world)).trip?.cargo>0);
});

test('format 25 loads without creating regional authorizations or altering manual orders',()=>{
 const f=fixture(),ridge=f.settle('Ridge',4000,0,12);
 f.act('configure-route',{originId:f.home.id,destinationId:ridge.id,resourceId:'dried-apples',targetLoad:6,stockTarget:12,workers:1});
 f.tick();
 const saved=JSON.parse(JSON.stringify(f.state));
 const older=restore({...saved,version:25},f.world);
 assert.deepEqual(older,saved);
 assert.equal(older.regionalPrograms,undefined);
});

test('natural supply geometry preserves paid roads and checks intermediate foreign districts',()=>{
 const f=fixture(),town=f.settle('Road End',13000,Math.PI/2,12);
 f.act('configure-route',{originId:f.home.id,destinationId:town.id,resourceId:'pine-logs',targetLoad:2,workers:1});
 const route=f.state.transportRoutes[0],points=route.trail.points;
 const endpointIds=new Set([f.home.position,town.position].map(p=>f.world.cells.data.ids[f.world.cells.pick(...p)]));
 const intermediate=trailCellIds(f.world,points).find(id=>!endpointIds.has(id));
 assert.notEqual(intermediate,undefined);
 assert.equal(route.trail.points.length,2,'fixture direct road skips the old centers');
 const foreign={...f.state,owners:{...f.state.owners,[intermediate]:'foreign'}};
 assert.match(roadWorkPlan(foreign,{routeId:route.id,workers:1},f.world).blocker,/outside foreign territory/);
 const old=landTrail(f.world,f.home.position,town.position),pair=[f.home.id,town.id].sort();
 const oldPoints=f.home.id===pair[0]?old.points:old.points.toReversed();
 const oldState={...f.state,transportRoutes:[],corridors:{[JSON.stringify(pair)]:{from:pair[0],to:pair[1],path:JSON.stringify(oldPoints),level:2,visits:20}}};
 const retained=supplyRouteTrail(oldState,f.world,f.home,town);
 assert.deepEqual(retained.points,old.points);
 assert.deepEqual(supplyRouteTrail(oldState,f.world,town,f.home).points,old.points.toReversed());
 // A legacy alternate route must not displace a paid road of the same pair.
 assert.deepEqual(supplyRouteTrail({...oldState,transportRoutes:[route]},f.world,f.home,town).points,old.points);
 assert.throws(()=>f.act('configure-route',{originId:f.home.id,destinationId:town.id,resourceId:'stone',targetLoad:1,workers:1,surveyMode:'distribution',surveyDays:transportTrailDays(route.trail)+1}),/journey has changed/);
});

test('Inspect supply finds an isolated plank target despite surplus and only previews a route',async()=>{
 const {supplyTown}=await import('../src/game-ui/national-economy.js');
 const f=fixture({population:90}),ridge=f.settle('Ridge',4000,0,20),resourceId='pine-planks';
 f.tick(2);
 f.put(f.home,resourceId,24);
 f.put(ridge,resourceId,6);
 f.act('reserve-goods',{inventoryId:inventoryId(ridge.id),resourceId,amount:6,
  requester:{type:'project',id:'manual-planks'},purpose:'Construction'});
 f.act('set-economic-plan',{townId:ridge.id,resourceId,amount:8});
 for(const reload of [false,true]){
  if(reload)f.reload();
  const before=JSON.stringify(f.state),report=f.report();
  const townId=supplyTown(report.resources.get(resourceId));
  assert.equal(townId,ridge.id);
  const row=report.byId.get(townId).goods.get(resourceId);
  assert.deepEqual([row.stored,row.reserved,row.available,row.exportable],[6,6,0,0]);
  const plans=distributionPlans(f.state,f.world,{townId,resourceId});
  assert.ok(plans.some(p=>p.origin?.id===f.home.id&&p.destination?.id===ridge.id&&p.id===resourceId));
  assert.equal(JSON.stringify(f.state),before);
 }
});

test('focused supply advice is not displaced by six blocked shipments for another good',()=>{
 const f=fixture({population:120}),ridge=f.settle('Ridge',4000,0,20,0);
 f.put(ridge,'stone',8);
 for(let i=0;i<6;i++)f.act('configure-route',{originId:f.home.id,destinationId:ridge.id,
  resourceId:'stone',workers:1,targetLoad:1});
 f.tick();
 assert.equal(f.state.transportRoutes.filter(route=>route.trip?.phase==='outbound').length,6);
 f.resizeStorage(ridge,{massKg:inventoryUsage(f.state.inventories[inventoryId(ridge.id)]).massKg});
 f.tick(transportTrailDays(f.state.transportRoutes[0].trail));
 assert.equal(f.state.transportRoutes.filter(route=>route.trip?.phase==='blocked').length,6);
 // The player restores compatible space. Old loads remain blocked until
 // the next committed simulation step; planning must still be possible.
 f.resizeStorage(ridge,{});
 f.put(f.home,'pine-planks',24);
 f.act('set-economic-plan',{townId:ridge.id,resourceId:'pine-planks',amount:8});
 const before=JSON.stringify(f.state);
 const plans=distributionPlans(f.state,f.world,{townId:ridge.id,resourceId:'pine-planks'});
 assert.ok(plans.length>0);
 assert.ok(plans.every(plan=>(plan.id??plan.route?.resourceId)==='pine-planks'));
 const plan=plans.find(plan=>plan.cargo);
 assert.ok(plan);
 assert.deepEqual([plan.origin.id,plan.destination.id,plan.load],[f.home.id,ridge.id,8]);
 assert.equal(distributionPlans(f.state,f.world,{townId:ridge.id,resourceId:'stone'}).length,6);
 assert.equal(JSON.stringify(f.state),before);
 approve(f,plan);
 assert.equal(f.state.transportRoutes.at(-1).resourceId,'pine-planks');
});

test('focused construction advice honors a valid alternate even when general advice prefers another',()=>{
 const f=fixture(),town=f.settle('Ridge',4000,0,12);
 f.put(town,'pine-logs',2);
 f.put(f.home,'limestone-raw',1);
 const workshop=f.place('woodworking-shelter',town,190,0);
 f.build(workshop,0);
 const selected=f.report().byId.get(town.id);
 const gap=selected.jobs.find(job=>job.kind==='materials'&&job.site.id===workshop.id&&job.id==='stone');
 assert.ok(gap?.alternates.some(option=>option.id==='limestone-raw'));
 const before=JSON.stringify(f.state);
 assert.ok(distributionPlans(f.state,f.world,{townId:town.id}).some(plan=>plan.cargo?.resourceId==='stone'));
 const plans=distributionPlans(f.state,f.world,{townId:town.id,resourceId:'limestone-raw'});
 const plan=plans.find(plan=>plan.cargo?.resourceId==='limestone-raw');
 assert.ok(plan);
 assert.equal(plan.load,.04);
 assert.ok(plans.every(item=>(item.id??item.route?.resourceId)==='limestone-raw'));
 assert.equal(JSON.stringify(f.state),before);
 approve(f,plan);
 f.assign(workshop,1);
 f.tick(6);
 assert.equal(f.state.facilities.find(site=>site.id===workshop.id).lifecycle,'established');
 audit(f.state,'limestone-raw');
});

test('general and focused construction quotes both require an exact current approval',()=>{
 const f=fixture({population:90}),town=f.settle('Ridge',4000,0,12);
 f.put(town,'pine-logs',3);
 f.put(f.home,'limestone-raw',1);
 f.act('withdraw-goods',{inventoryId:inventoryId(f.home.id),resourceId:'stone',amount:f.stock(f.home,'stone')-4,reason:'loss'});
 f.build(f.place('woodworking-shelter',town,190,0),0);
 f.build(f.place('communal-hearth',town,190,2),0);
 const general=distributionPlans(f.state,f.world,{townId:town.id}).find(plan=>plan.cargo?.resourceId==='limestone-raw');
 const focused=distributionPlans(f.state,f.world,{townId:town.id,resourceId:'limestone-raw'}).find(plan=>plan.cargo);
 assert.equal(general?.load,.08);
 assert.equal(focused?.load,.12);
 // Do not accept a quote altered by the caller, or one with a different good.
 const approval=expected=>f.act('approve-distribution-plan',{townId:town.id,resourceId:general.id,
  originId:general.origin.id,routeId:general.cargo.id,expected});
 assert.throws(()=>approval({...general.cargo,targetLoad:.09}),/proposal has changed/);
 assert.throws(()=>approval({...general.cargo,resourceId:'stone'}),/proposal has changed/);
 approve(f,general);
 assert.equal(f.state.transportRoutes.at(-1).targetLoad,.08);
 assert.throws(()=>approve(f,general),/proposal has changed/);
});
