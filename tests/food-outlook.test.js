import {withRemainingResearch} from './research-fixture.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {settlementOutlook} from '../src/game-ui/settlement-outlook.js';
import {foodOutlook,sampleFoodOutlook} from '../src/simulation/food-outlook.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {council} from '../src/simulation/council.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({properties:{id,type:'land',neighbors:[1-id]},geometry:{
  type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]
 }}))}),1180);
 let s=command(null,{type:'initialize',id:'outlook',seed:22},world);
 const run=(type,opts)=>s=command(s,{type,...opts},world);
 run('found',{nation:'Kestrel',capital:'Fieldside',color:'#778899',cell:0});
 const town=s.settlements[0],bin=inventoryId(town.id);
 return {world,town,bin,get state(){return s},run,
  at:distance=>destination(town.position,distance,0,world.radius),step:days=>s=advanceCampaign(s,days,world),
  nearCompletion:(tech,rp)=>s=withRemainingResearch(s,tech,rp),
  report:()=>settlementOutlook(s,world,town)};
}

test('outlook reports baseline food runway and a bounded end-of-day net trend',()=>{
 const f=fixture();
 assert.equal(f.report().food.days,30);
 assert.equal(f.report().food.net,null);
 f.step(3);
 assert.equal(f.report().food.net,null);
 f.step(1);
 assert.equal(f.report().food.net,-120);
 assert.equal(f.report().food.days,26);
 f.step(13);
 assert.equal(f.report().food.days,13);
 assert.equal(f.report().issues[0].key,'falling-food');
 const advice=f.report().issues.find(issue=>issue.key==='available-food-labour');
 assert.equal(advice.action.type,'survey-food');
 assert.match(advice.detail,/separate reserve/);
 assert.equal(f.state.foodOutlook[f.town.id].samples.length,7);
 assert.deepEqual(restore(structuredClone(f.state),f.world),f.state);
 const broken=structuredClone(f.state);
 broken.foodOutlook[f.town.id].samples[0].rations=-1;
 assert.throws(()=>restore(broken,f.world),/Invalid campaign/);
});

test('reserved provisions, uncooked grain and inbound cargo never count as food in storage',()=>{
 const f=fixture();
 f.run('reserve-goods',{inventoryId:f.bin,resourceId:'dried-apples',amount:240,purpose:'Reserved shipment',requester:{type:'project',id:'reserve'}});
 f.run('deposit-goods',{inventoryId:f.bin,resourceId:'barley-crop',amount:8});
 const state={...f.state,transportRoutes:[{originId:'other-town',destinationId:f.town.id,resourceId:'dried-apples',
  trip:{phase:'outbound',cargo:6,remainingHours:16},workers:2,travelHours:16}]};
 const report=settlementOutlook(state,f.world,f.town);
 assert.equal(report.food.days,6);
 assert.equal(report.stored.find(row=>row.id==='barley-crop').stock,8);
 assert.equal(report.nextDelivery.rations,72);
 assert.equal(report.nextDelivery.days,2);
 assert.equal(report.issues[0].key,'low-food');
 assert.ok(report.issues.some(issue=>issue.key==='uncooked:barley-crop'&&issue.action.type==='build-workshops'));
});

test('food delivery is an enduring milestone and starvation points to town storage',()=>{
 const f=fixture();
 f.run('withdraw-goods',{inventoryId:f.bin,resourceId:'dried-apples',amount:300});
 f.step(1);
 const report=f.report();
 assert.equal(report.food.days,0);
 assert.equal(report.issues[0].action.type,'inventory');
 assert.equal(report.guide[1].done,false);
 const positive={...f.state,meals:{[f.town.id]:{...f.state.meals[f.town.id],delivered:{'dried-apples':1}}}};
 const measured=sampleFoodOutlook(positive,f.world.radius);
 assert.equal(foodOutlook(measured,f.town,f.world.radius).everDelivered,true);
 const later=advanceCampaign(measured,8,f.world);
 assert.equal(foodOutlook(later,f.town,f.world.radius).everDelivered,true);
});


test('the Cultivation follow-up advances from research to seed collection, farm placement and sowing',()=>{
 const f=fixture();
 assert.equal(f.report().cultivationNext,null);
 f.run('start-research',{id:'cultivation'});
 assert.equal(f.report().cultivationNext.title,'Cultivation is underway');
 f.run('pause-research',{paused:true});
 assert.equal(f.report().cultivationNext.title,'Resume Cultivation research');
 f.run('pause-research',{paused:false});
 f.nearCompletion('cultivation',8);f.step(1);
 assert.equal(f.report().cultivationNext.title,'Collect the starter seed');
 f.run('claim-research-supplies',{id:'cultivation'});
 assert.equal(f.report().cultivationNext.action.type,'build-worksites');
 f.run('place-entity',{definitionId:'farm',position:f.at(200),region:{type:'circle',radiusM:50}});
 const site=f.state.facilities.at(-1);
 assert.equal(f.report().cultivationNext.action.id,site.id);
 f.run('sow-farm',{id:site.id});
 assert.equal(f.report().cultivationNext.title,'Staff the farm to finish planting');
});

test('Outlook waits for the harvest window rather than prompting crews to harvest a mature crop out of season',()=>{
 const f=fixture();
 f.run('start-research',{id:'cultivation'});
 f.nearCompletion('cultivation',8);f.step(1);
 f.run('claim-research-supplies',{id:'cultivation'});
 f.run('place-entity',{definitionId:'farm',position:f.at(200),region:{type:'circle',radiusM:50}});
 const site=f.state.facilities.at(-1);
 f.run('sow-farm',{id:site.id});
 const state={...f.state,day:30,facilities:f.state.facilities.map(row=>row.id===site.id?
  {...row,position:[row.position[0],50]}:row),
  farmCycles:{...f.state.farmCycles,[site.id]:{...f.state.farmCycles[site.id],maturesDay:20}}};
 const closed=settlementOutlook(state,f.world,f.town);
 assert.equal(closed.ready,null);
 assert.ok(closed.waitingSeason.remaining>0);
 assert.equal(closed.cultivationNext.title,'Wait for the harvest window');
 assert.ok(!closed.issues.some(issue=>issue.key==='crew:'+site.id));
 const open=settlementOutlook({...state,day:150},f.world,f.town);
 assert.equal(open.waitingSeason,null);
 assert.equal(open.cultivationNext.title,'Assign a harvest crew');
});

test('selecting research never completes a First Settlement step',()=>{
 const f=fixture();
 f.run('start-research',{id:'fishing',workers:4});
 assert.equal(f.report().guide[2].done,false);
 assert.deepEqual(f.report().achievements,[]);
 f.step(90);
 assert.equal(f.report().guide[2].done,true);
 assert.ok(f.report().achievements.some(item=>item.includes('Fishing')));
});

test('first generation achievements distinguish player exchange from rival barter',()=>{
 const f=fixture(),state=f.state;
 const c={...council(state),foreignHistory:[{actorId:'rival-a',key:'rival-b'}]};
 assert.ok(!settlementOutlook({...state,council:c},f.world,f.town).achievements.includes('Foreign exchange completed'));
 assert.ok(settlementOutlook({...state,council:{...c,trades:1}},f.world,f.town).achievements.includes('Foreign exchange completed'));
});

test('first generation offers a direct survey and independent national development paths',()=>{
 const f=fixture(),state=f.state;
 assert.equal(f.report().guide[0].action.type,'survey-food');
 assert.equal(f.report().guide[0].alternate.type,'build-worksites');
 const buffered={...state,foodOutlook:{...state.foodOutlook,[f.town.id]:{everDelivered:true,samples:[]}}};
 const titles=report=>report.directions.map(row=>row.title);
 const before=settlementOutlook(buffered,f.world,f.town);
 assert.ok(titles(before).includes('Territory')&&titles(before).includes('Commerce'));
 const outpost={...f.town,id:'frontier-projection',capital:false,cell:1};
 const contact={...buffered,council:{...council(state),relations:{neighbor:{standing:0,access:false,pact:false}}},
  settlements:[...state.settlements,outpost],owners:{...state.owners,1:state.playerId}};
 const after=settlementOutlook(contact,f.world,f.town);
 assert.ok(titles(after).includes('Territory')&&titles(after).includes('Commerce'));
 assert.match(after.directions.find(row=>row.title==='Territory').detail,/National development evidence met/);
 assert.equal(after.directions.find(row=>row.title==='Territory').action.type,'government-development');
});
