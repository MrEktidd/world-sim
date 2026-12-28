import test from 'node:test';
import assert from 'node:assert/strict';
import {nextEconomicDecisions,foodReview} from '../src/game-ui/national-economy.js';
import {processingRecipes} from '../src/definitions/production.js';
const recipe=processingRecipes.get('carve-housewares');
const town=(id,detail={})=>({
 town:{id,name:id},food:{forecast:{firstShortage:null}},workforce:{unassigned:0},
 vacantJobs:0,goods:new Map(),blocked:[],...detail
});
const state=extra=>({playerId:'p',nations:[{id:'p',knowledge:[recipe.knowledge]}],facilities:[],settlements:[],assignments:{},...extra});

test('bounded next decisions prioritize recorded hunger, actual blocked routes, local workers and real known producer',()=>{
 const blocked={id:'route-b',resourceId:'stone',trip:{phase:'blocked',cargo:3}};
 const site={id:'shop',settlementId:'industry',definitionId:recipe.site,lifecycle:'established'};
 const report={towns:[
  town('projected',{food:{forecast:{firstShortage:1}}}),
  town('hungry',{food:{meal:{shortfall:8},forecast:{firstShortage:5}}}),
  town('route',{blocked:[blocked]}),
  town('workers',{workforce:{unassigned:8},vacantJobs:4}),
  town('industry',{workforce:{unassigned:2},goods:new Map([['housewares',{id:'housewares',shortage:12,domestic:12,outputCapacity:0}]])})
 ]};
 const result=nextEconomicDecisions(report,state({facilities:[site]}));
 assert.deepEqual(result.map(row=>row.kind),['food','blocked','staff','production']);
 assert.equal(result[0].town.id,'hungry');assert.match(result[0].detail,/last meal/);
 assert.equal(result[1].route,blocked);assert.equal(result[2].town.id,'workers');
 assert.equal(result[3].site,site);assert.equal(result[3].recipe.site,recipe.site);
});
test('omit speculative production or false blocked claims; free workers remain visible',()=>{
 const report={towns:[town('start',{workforce:{unassigned:7},
  goods:new Map([['housewares',{id:'housewares',shortage:12,domestic:12}]]),
  blocked:[{trip:{phase:'outbound'}}]})]};
 assert.deepEqual(nextEconomicDecisions(report,state()).map(row=>row.kind),['free']);
 const site={id:'shop',settlementId:'start',definitionId:recipe.site,lifecycle:'established'};
 report.towns[0].goods.get('housewares').outputCapacity=20;
 assert.deepEqual(nextEconomicDecisions(report,state({facilities:[site]})).map(row=>row.kind),['free']);
 assert.deepEqual(nextEconomicDecisions({towns:[town('empty')]},state()),[]);
});

test('blocked unload points to receiving storage and keeps the source route',()=>{
 const route={resourceId:'stone',destinationId:'receiver',trip:{phase:'blocked',cargo:3}};
 const report={towns:[town('origin',{blocked:[route]}),town('receiver')]};
 const [action]=nextEconomicDecisions(report,state());
 assert.equal(action.town.id,'receiver');
 assert.equal(action.route,route);
});

test('local construction gaps outrank remote surplus in the stockpile link',async()=>{
 const {supplyTown}=await import('../src/game-ui/national-economy.js');
 const surplus={town:town('exporter'),row:{stored:500,available:500}};
 const gap={town:town('isolated'),row:{stored:10,available:0,reserved:10,constructionMissing:8}};
 assert.equal(supplyTown([surplus,gap]),'isolated');
 assert.equal(supplyTown([gap,surplus]),'isolated');
});

test('only active routes without crews prompt carrier assignment',()=>{
 const route={resourceId:'stone',originId:'source',workers:0,status:'no-crew'};
 const report={towns:[town('source')]};
 const decisions=paused=>nextEconomicDecisions(report,state({transportRoutes:[{...route,paused}]}));
 assert.deepEqual(decisions(true),[]);
 assert.equal(decisions(false)[0].kind,'carriers');
});

test('food route storage limits identify the receiver without claiming cargo is blocked',()=>{
 const route={originId:'a',destinationId:'b',resourceId:'dried-apples',workers:1,status:'program-storage'};
 const [decision]=nextEconomicDecisions({towns:[town('a'),town('b')]},state({transportRoutes:[route]}));
 assert.equal(decision.kind,'storage');
 assert.equal(decision.town.id,'b');
 assert.equal(decision.route,route);
});


test('food review separates actual shortage, reserve target and no-production scenario',()=>{
 assert.equal(foodReview({days:50,targetDays:7,forecast:{firstShortage:null}}),null);
 const scenario=foodReview({days:20,targetDays:7,forecast:{firstShortage:21}});
 assert.equal(scenario.priority,1);assert.match(scenario.detail,/Modeled.*no new production/);
 const reserve=foodReview({days:40,targetDays:60,forecast:{firstShortage:null}});
 assert.equal(reserve.priority,2);assert.match(reserve.detail,/60-day reserve/);
 const actual=foodReview({days:40,meal:{shortfall:4},targetDays:30,forecast:{firstShortage:null}});
 assert.equal(actual.priority,3);assert.match(actual.detail,/last meal/);
 const report={towns:[town('scenario',{food:{days:20,targetDays:7,forecast:{firstShortage:21}}}),
  town('reserve',{food:{days:40,targetDays:60,forecast:{firstShortage:null}}})]};
 const [decision]=nextEconomicDecisions(report,state());
 assert.equal(decision.town.id,'reserve');assert.equal(decision.tone,'review');
});

test('paused program or missing current authority does not advertise crew and storage issues',()=>{
 const routes=[{resourceId:'dried-apples',originId:'a',destinationId:'b',workers:0,status:'no-crew',regionalProgram:'food'},
  {resourceId:'dried-apples',originId:'b',destinationId:'a',workers:1,status:'program-storage',regionalProgram:'food'}];
 const report={towns:[town('a'),town('b')]};
 for(const paused of [true,false]){
  const campaign=state({transportRoutes:routes,regionalPrograms:{food:{ownerId:'p',paused}}});
  assert.deepEqual(nextEconomicDecisions(report,campaign),[]);
 }
});

test('review bypasses paused producer and an actually completed order to find another usable workshop',async()=>{
 const {buildCellData}=await import('../src/world/cell-data.js');
 const {foundation}=await import('../src/simulation/foundation.js');
 const {command,advanceCampaign}=await import('../src/simulation/engine.js');
 const {inventoryId}=await import('../src/simulation/inventory.js');
 const {destination}=await import('../src/world/operating-region.js');
 const {orderReport}=await import('../src/simulation/production.js');
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let campaign=command(null,{type:'initialize',id:'review',seed:12},world);
 const run=(type,args={})=>campaign=command(campaign,{type,...args},world);
 run('configure-scenario',{scenario:{...campaign.scenario,population:100,foodDays:365,logs:40,stone:85,shelterPercent:200}});
 run('found',{cell:0,nation:'North',capital:'Vale',color:'#79ac91'});
 const home=campaign.settlements[0];
 const shops=[];
 for(const bearing of [0,Math.PI/2,Math.PI]){
  run('place-entity',{definitionId:recipe.site,position:destination(home.position,150,bearing,world.radius)});
  const id=campaign.facilities.at(-1).id;shops.push(id);
  run('queue-construction',{id});run('assign-workers',{holderId:id,workers:1});
 }
 campaign=advanceCampaign(campaign,4,world);
 run('deposit-goods',{inventoryId:inventoryId(home.id),resourceId:'pine-planks',amount:1});
 run('production-order',{id:shops[0],action:'add',mode:'quantity',recipeId:recipe.id,target:4,priority:1});
 campaign=advanceCampaign(campaign,4,world);
 const first=campaign.facilities.find(site=>site.id===shops[0]);
 assert.equal(orderReport(campaign,first,0,world.radius).status,'Complete');
 run('production-order',{id:shops[1],action:'add',mode:'quantity',recipeId:recipe.id,target:4,priority:1});
 run('production-order',{id:shops[2],action:'add',mode:'quantity',recipeId:recipe.id,target:4,priority:1});
 // A paused second order shouldn't hide the third real candidate.
 campaign={...campaign,facilities:campaign.facilities.map(site=>site.id===shops[1]?{...site,orders:site.orders.map(order=>({...order,paused:true}))}:site)};
 const report={towns:[town(home.id,{town:home,workforce:{unassigned:2},goods:new Map([['housewares',{id:'housewares',shortage:12,domestic:12,outputCapacity:0,forecast:{firstShortage:1}}]])})]};
 const chosen=nextEconomicDecisions(report,campaign,world.radius).find(row=>row.kind==='production');
 assert.equal(chosen.site.id,shops[2]);assert.match(chosen.detail,/Order check/);
});
