import test from 'node:test';
import assert from 'node:assert/strict';
import {nextEconomicDecisions} from '../src/game-ui/national-economy.js';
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
