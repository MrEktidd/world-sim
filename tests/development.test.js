import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as record} from '../scripts/benchmark-food-labour.mjs';
import {plans} from '../scripts/playtest-first-year.mjs';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {developmentReport,townDevelopmentFacts} from '../src/simulation/development.js';
import {civicHousingPlan,publicWorksAuthority} from '../src/simulation/administration.js';
import {governancePlan} from '../src/simulation/governance-plan.js';
import {frontier,frontierPlan} from '../src/simulation/council.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {destination} from '../src/world/operating-region.js';

test('production earns national recognition and staffed Public Works builds real shelter',()=>{
 const {world,edits}=record,plan=plans[1];
 let state=command({...edits.simulation,scenario:{...edits.simulation.scenario,logs:21,stone:90}},
  {type:'found',nation:'Vale',capital:'Cove',cell:plan.cell,color:'#663322'},world);
 const act=input=>{state=command(state,input,world);};
 const wait=days=>{state=advanceCampaign(state,days,world);};
 const capital=()=>state.settlements[0];
 const position=(distance,bearing)=>destination(capital().position,distance,bearing,world.radius);
 const workers=(id,amount)=>act({type:'assign-workers',holderId:id,workers:amount});
 const structure=(definitionId,distance,bearing,crew)=>{
  act({type:'place-entity',definitionId,position:position(distance,bearing)});
  const {id}=state.facilities.at(-1);
  act({type:'queue-construction',id});
  workers(id,crew);
  return id;
 };
 const research=id=>{
  if(state.nations[0].knowledge.includes(id))return;
  act({type:'start-research',id,workers:6});
  for(let days=0;days<120&&!state.nations[0].knowledge.includes(id);days++)wait(1);
  assert.ok(state.nations[0].knowledge.includes(id),id);
 };
 assert.equal(developmentReport(restore(JSON.parse(JSON.stringify(state)),world)).stage,'tribe');
 assert.throws(()=>act({type:'place-entity',definitionId:'public-works',position:position(130,0)}),/Settled communities/);
 for(const site of plan.sites){
  act({type:'place-entity',definitionId:site.definitionId,position:site.position(capital()),
   resourceTargets:[site.id],region:{type:'circle',radiusM:site.radiusM}});
  workers(state.facilities.at(-1).id,site.workers);
 }
 const workshop=structure('woodworking-shelter',120,0,3);
 research('wedges');
 assert.equal(developmentReport(state).stage,'tribe');
 act({type:'set-facility-recipe',id:workshop,recipeId:'saw-pine'});
 wait(2);
 const completed=state.facilities.find(site=>site.id===workshop);
 assert.ok(completed.lastBatchDay);
 assert.equal(completed.lastManufacturingBatchDay,completed.lastBatchDay);
 const older=structuredClone(state);
 delete older.facilities.find(site=>site.id===workshop).lastManufacturingBatchDay;
 assert.equal(developmentReport(restore(older,world)).paths.find(path=>path.id==='industry').met,true);
 const invalidCompletion=structuredClone(state);
 invalidCompletion.facilities.find(site=>site.id===workshop).lastManufacturingBatchDay=state.day+1;
 assert.throws(()=>restore(invalidCompletion,world),/Invalid campaign/);
 act({type:'set-facility-recipe',id:workshop,recipeId:null});
 wait(30-state.day%30);
 assert.equal(developmentReport(state).stage,'settled');
 assert.ok(developmentReport(state).paths.find(path=>path.id==='industry').earnedDay);
 research('record-keeping');
 research('charters');
 const townId=capital().id,oldBeds=capital().housing;
 const policy={roles:['housing'],keepFree:3,carriers:0,priority:'building',housingTarget:oldBeds+12};
 assert.throws(()=>act({type:'set-administration',townId,policy}),/staff a Public Works/);
 const works=structure('public-works',140,1,3);
 const store=()=>state.inventories[inventoryId(townId)].goods;
 const timber=store()['pine-logs'],stone=store().stone;
 wait(3);
 assert.equal(store()['pine-logs'],timber-3);
 assert.equal(store().stone,stone-8);
 assert.equal(state.assignments[works].workers,1);
 assert.ok(publicWorksAuthority(state,capital()));
 act({type:'set-administration',townId,policy});
 state=restore(JSON.parse(JSON.stringify(state)),world);
 wait(30);
 assert.equal(capital().housing,oldBeds+12);
 assert.equal(store()['pine-logs'],timber-5);
 assert.equal(capital().housingProject,undefined);
 const charterInput={type:'set-charter',townId,charter:'industry'};
 assert.throws(()=>act(charterInput),/Staff a Records Office/);
 const records=structure('records-office',140,2,2);
 wait(3);
 const preview=()=>governancePlan(state,'industry',townId,{includeCharters:true});
 const apply=plan=>act({type:'council',action:'mandate',mandateId:plan.mandateId,scope:plan.scope,token:plan.token,includeCharters:true});
 const available=preview();
 assert.equal(available.charters[0].status,'change');
 workers(records,0);
 assert.throws(()=>apply(available),/changed/);
 workers(records,1);
 apply(preview());
 assert.equal(capital().charter,'industry');
 const malformedCharter=structuredClone(state);
 malformedCharter.settlements[0].charter=['industry'];
 assert.throws(()=>restore(malformedCharter,world),/Invalid campaign/);
 const baseline=command(state,{...charterInput,charter:null},world);
 const startBatch=s=>{
  s=command(s,{type:'assign-workers',holderId:workshop,workers:1},world);
  s=command(s,{type:'set-facility-recipe',id:workshop,recipeId:'saw-pine'},world);
  return advanceCampaign(s,1,world);
 };
 const standard=startBatch(baseline),specialized=startBatch(state);
 assert.ok(Math.abs(specialized.facilities.find(site=>site.id===workshop).batch.hours/
  standard.facilities.find(site=>site.id===workshop).batch.hours-1.2)<1e-9);
 assert.deepEqual(specialized.inventories,standard.inventories);
 state=restore(JSON.parse(JSON.stringify(specialized)),world);
 assert.equal(capital().charter,'industry');

 for(let day=0;day<5&&state.facilities.find(site=>site.id===workshop).batch;day++)wait(1);
 act({type:'set-facility-recipe',id:workshop,recipeId:null});
 research('pathfinding');
 research('colonies');
 research('councils');
 const hall=structure('council-hall',145,4,3);
 wait(6);
 assert.equal(state.facilities.find(site=>site.id===hall).lifecycle,'established',JSON.stringify({site:state.facilities.find(site=>site.id===hall).construction,stock:store(),slot:state.assignments[hall]}));
 const choice=frontier(state,world).map(cell=>({cell,...frontierPlan(state,world,cell)}))
  .filter(row=>row.days&&!state.owners[row.cell]).sort((a,b)=>a.days-b.days||a.stone-b.stone)[0];
 assert.ok(choice);
 const {cell}=choice;
 act({type:'council',action:'expedition',cell});
 wait(choice.days*2);
 act({type:'council',action:'claim',cell});
 act({type:'council',action:'outpost',cell});
 wait(30-state.day%30);
 assert.equal(developmentReport(state).stage,'commonwealth');
 const outpost=state.settlements[1];
 assert.ok(publicWorksAuthority(state,outpost));
 const housingPlan=civicHousingPlan(state,'all',12);
 assert.equal(housingPlan.rows.length,2);
 assert.ok(housingPlan.jobs>0);
 const investment={type:'apply-civic-housing',scope:'all',buffer:12,token:housingPlan.token};
 const before=state.inventories;
 workers(works,0);
 assert.throws(()=>act(investment),/Staff a Public Works Office/);
 workers(works,1);
 act(investment);
 assert.equal(state.inventories,before);
 assert.ok(state.settlements.every(town=>town.administration.roles.includes('housing')));
 assert.equal(restore(JSON.parse(JSON.stringify(state)),world).settlements[1].administration.housingTarget,housingPlan.rows[1].target);

 const bad=structuredClone(state);
 bad.nations[0].development.paths.industry=state.day+1;
 assert.throws(()=>restore(bad,world),/Invalid campaign/);
});

// Mixed-purpose facilities must not infer industry from their currently
// selected recipe or an unspecified earlier food-processing batch.
test('industry evidence distinguishes food, manufacturing and ambiguous legacy batches',()=>{
 const town={id:'town',ownerId:'nation',cell:1,capital:true,cohorts:{20:120}};
 const state={day:30,owners:{1:'nation'},worksiteActivity:{}};
 const site=(definitionId,extra={})=>({definitionId,id:definitionId,ownerId:'nation',
  lifecycle:'established',establishedDay:2,lastBatchDay:15,...extra});
 const facts=sites=>townDevelopmentFacts(state,town,sites).industry;
 assert.equal(facts([site('grain-kitchen'),site('communal-hearth',{recipeId:'make-charcoal'}),site('drying-shed')]),0);
 assert.equal(facts([site('woodworking-shelter',{recipeId:null})]),1); // unambiguous legacy manufacturing
 assert.equal(facts([site('communal-hearth',{recipeId:'cook-apples',lastManufacturingBatchDay:10})]),1);
 assert.equal(facts([site('communal-hearth',{recipeId:'make-charcoal',lastBatchDay:undefined})]),0);
});
