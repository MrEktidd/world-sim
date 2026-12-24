import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as r} from '../scripts/benchmark-food-labour.mjs';
import {command,advanceCampaign,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {formations,atWar,warBetween,militaryWorkers} from '../src/simulation/military-state.js';
import {deploymentPlan,militaryCommand,militaryDay} from '../src/simulation/military.js';
import {formationPosition} from '../src/game-ui/military-overlay.js';
import {workforceSummary,nationalEconomy} from '../src/simulation/economy.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {cohortTotal} from '../src/simulation/demographics.js';
import {advanceImmigration,immigrationOutlook} from '../src/simulation/immigration.js';

const w=r.world;
const reload=s=>restore(JSON.parse(JSON.stringify(s)),w);
function setup(rivals=1){
 let s=command(r.edits.simulation,{type:'found',nation:'Vale',capital:'Port',color:'#113355',cell:130,rivals},w);
 function act(action,args={}){s=command(s,{type:'military',action,...args},w);return s;}
 const tick=days=>s=advanceCampaign(s,days,w);
 if(rivals){s=command(s,{type:'council',action:'scout',cell:s.settlements[1].cell},w);tick(6);}
 const home=s.settlements[0],other=s.settlements[1];
 return {home,other,act,tick,get s(){return s;},set s(value){s=value;},stock(town){return s.inventories[inventoryId(town.id)].goods;}};
}
test('recruitment spends physical equipment and rations, commits the workforce, and validates a restored deployment',()=>{
 const f=setup(0),before=f.stock(f.home).tools,free=nationalEconomy(f.s).unassigned;
 assert.throws(()=>f.act('recruit',{townId:f.home.id,formationType:'spearmen'}),/Research/);
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 const unit=formations(f.s)[0];
 assert.equal(f.stock(f.home).tools,before-2);
 assert.equal(nationalEconomy(f.s).unassigned,free-4);
 assert.equal(militaryWorkers(f.s,f.home.id),4);
 assert.equal(workforceSummary(f.s,f.home).assigned,4);
 assert.throws(()=>f.act('deploy',{id:unit.id,cell:f.home.cell,intent:'contest'}),/enemy/);
 const plan=deploymentPlan(f.s,w,unit,f.home.cell,'garrison');
 assert.equal(plan.blocker,null);
 f.act('deploy',{id:unit.id,cell:f.home.cell,intent:'garrison'});
 assert.throws(()=>f.act('dismiss',{id:unit.id}),/Recall/);
 assert.deepEqual(formationPosition(f.s,formations(f.s)[0]),f.home.position);
 f.s=reload(f.s);f.tick(plan.days);
 assert.equal(formations(f.s)[0].phase,'stationed');
 f.act('recall',{id:unit.id});f.tick(plan.days);
 assert.equal(formations(f.s)[0].phase,'home');
 f.act('dismiss',{id:unit.id});
 assert.equal(nationalEconomy(f.s).unassigned,free);
 reload(f.s);
});
test('war blocks legacy trade and pact, a raid changes real enemy stocks without annexing a settlement, and peace enforces a saved truce',()=>{
 const f=setup(),enemy=f.other.ownerId,home=f.home.ownerId;
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 let unit=formations(f.s)[0];
 assert.throws(()=>f.act('deploy',{id:unit.id,cell:f.other.cell,intent:'raid'}),/during war/);
 f.act('declare-war',{otherId:enemy});
 assert.ok(atWar(f.s,home,enemy));assert.ok(f.s.council.relations[enemy].embargo);
 assert.throws(()=>command(f.s,{type:'council',action:'embargo',key:enemy},w),/End the war/);
 assert.throws(()=>f.act('peace',{otherId:enemy}),/minimum war/);
 const plan=deploymentPlan(f.s,w,unit,f.other.cell,'raid');
 assert.equal(plan.blocker,null);
 const original=f.stock(f.other).tools;
 f.act('deploy',{id:unit.id,cell:f.other.cell,intent:'raid'});
 f.s=reload(f.s);f.tick(plan.days);
 assert.equal(f.s.owners[f.other.cell],enemy);
 assert.ok(f.stock(f.other).tools<original);
 assert.equal(formations(f.s).find(row=>row.id===unit.id).phase,'returning');
 f.s=reload(f.s);f.tick(15);
 f.act('peace',{otherId:enemy});
 assert.equal(warBetween(f.s,enemy,home).status,'peace');
 assert.throws(()=>f.act('declare-war',{otherId:enemy}),/truce/);
 reload(f.s);
});
test('a contest only annexes a vacant border district, preserves claims and restores in-flight state',()=>{
 const f=setup(),enemy=f.other.ownerId;
 // Give the rival an empty district touching the player frontier; the
 // campaign has no facilities in this district.
 const target=w.cells.neighbors(w.cells.row(f.home.cell)).find(cell=>!f.s.owners[cell]&&cell!==f.other.cell);
 assert.notEqual(target,undefined);
 f.s={...f.s,owners:{...f.s.owners,[target]:enemy}};
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 f.act('declare-war',{otherId:enemy});
 const unit=formations(f.s)[0];
 assert.throws(()=>f.act('deploy',{id:unit.id,cell:f.other.cell,intent:'contest'}),/unoccupied/);
 const plan=deploymentPlan(f.s,w,unit,target,'contest');
 assert.equal(plan.blocker,null);
 f.act('deploy',{id:unit.id,cell:target,intent:'contest'});
 f.s=reload(f.s);f.tick(plan.days);
 assert.equal(f.s.owners[target],f.s.playerId);
 assert.ok(f.s.council.claims[target]);
 reload(f.s);
});
test('loss of military-age cohorts releases formations rather than minting workers',()=>{
 const f=setup(0);
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 const cohorts={16:50,60:25,70:45};
 f.s=command(f.s,{type:'update-demographics',settlementId:f.home.id,cohorts},w);
 assert.equal(formations(f.s).length,0);
 assert.equal(militaryWorkers(f.s,f.home.id),0);
 reload(f.s);
});
test('international migration is opt-in, counts against the existing quota and conserves source cohorts',()=>{
 const f=setup();
 const me=f.s.playerId,enemy=f.other.ownerId;
 // A reachable peaceful foreign town has insufficient shelter. Give it
 // spare workers and an age mix compatible with the admission filter.
 const cohorts={0:3,25:20,30:10,60:5};
 f.s={...f.s,nations:f.s.nations.map(n=>n.id===me?{...n,knowledge:[...n.knowledge,'welcoming-customs']}:n),
  council:{...f.s.council,relations:{...f.s.council.relations,[enemy]:{...f.s.council.relations[enemy],access:true}}},
  settlements:f.s.settlements.map(t=>t.id===f.home.id?{...t,housing:300}:t.id===f.other.id?{...t,cohorts,housing:1}:t)};
 // Reuse the original dynamics sync command instead of inventing residents
 // in the live migration; the test starts with a deliberately constrained source.
 f.s=command(f.s,{type:'update-demographics',ownerId:enemy,settlementId:f.other.id,cohorts},w);
 f.s={...f.s,immigration:{...f.s.immigration,sourcePosition:[150,-50]}};
 const addFood=command(f.s,{type:'deposit-goods',inventoryId:inventoryId(f.home.id),resourceId:'dried-apples',amount:2000,reason:'initialization'},w);
 f.s=command(addFood,{type:'immigration',percentage:25,minAge:18,maxAge:55,townId:f.home.id,foreign:true},w);
 f.s={...f.s,day:30};
 const before=f.s.settlements.find(t=>t.id===f.other.id),next=advanceImmigration(f.s,w);
 assert.equal(cohortTotal(before.cohorts)-cohortTotal(next.settlements.find(t=>t.id===f.other.id).cohorts),2);
 assert.equal(next.immigration.foreignAdmitted,2);
 assert.ok(immigrationOutlook(next,w).admitted>=2);
 assert.equal(next.immigration.admissions.length,0,'unreachable regional households must not appear');
});
test('older save format 20 upgrades without fabricating troops or wars',()=>{
 const f=setup(0),old={...f.s,version:20};
 const next=reload(old);
 assert.equal(next.version,SIMULATION_VERSION);assert.equal(formations(next).length,0);assert.equal(next.military,undefined);
});
test('defending formations use actual recruited members, and a repulsed raid releases a real casualty',()=>{
 const f=setup(),enemy=f.other.ownerId;
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 f.s=militaryCommand(f.s,{action:'recruit',townId:f.other.id,formationType:'warband'},w,command,enemy);
 f.act('declare-war',{otherId:enemy});
 const unit=formations(f.s).find(row=>row.ownerId===f.s.playerId);
 const before=cohortTotal(f.s.settlements[0].cohorts),tools=f.stock(f.other).tools;
 f.act('deploy',{id:unit.id,cell:f.other.cell,intent:'raid'});
 f.tick(formations(f.s).find(row=>row.id===unit.id).order.days);
 assert.equal(formations(f.s).find(row=>row.id===unit.id).members,3);
 assert.equal(cohortTotal(f.s.settlements[0].cohorts),before-1);
 assert.equal(f.stock(f.other).tools,tools);
 reload(f.s);
});
test('foreign-to-foreign wars share the bilateral state without changing the player council',()=>{
 const f=setup(3),a=f.s.nations[1],b=f.s.nations[2],c=f.s.council;
 f.s=militaryCommand(f.s,{action:'declare-war',otherId:b.id},w,command,a.id);
 assert.ok(atWar(f.s,a.id,b.id));assert.ok(atWar(f.s,b.id,a.id));
 assert.equal(f.s.council,c);
 f.s=reload(f.s);
 assert.ok(atWar(f.s,a.id,b.id));assert.equal(atWar(f.s,f.s.playerId,a.id),false);
});

test('two concurrent foreign wars rotate their own actors independently and save turn metadata',()=>{
 const f=setup(4),[me,a,b,c,d]=f.s.nations;
 f.s=militaryCommand(f.s,{action:'declare-war',otherId:b.id},w,command,a.id);
 f.s=militaryCommand(f.s,{action:'declare-war',otherId:d.id},w,command,c.id);
 for(const day of [12,24,36,48]){
  f.tick(day-f.s.day);
  f.s=reload(f.s);
 }
 assert.equal(warBetween(f.s,a.id,b.id).turn,2);
 assert.equal(warBetween(f.s,c.id,d.id).turn,2);
 // Actual staffed units prove more than one side of at least one war received a usable turn.
 assert.ok(new Set(formations(f.s).map(row=>row.ownerId)).size>=3);

});
test('an invalidated paid march records the cancellation and starts its return',()=>{
 const f=setup(),enemy=f.other.ownerId;
 f.act('recruit',{townId:f.home.id,formationType:'warband'});
 f.act('declare-war',{otherId:enemy});
 const unit=formations(f.s)[0];
 f.act('deploy',{id:unit.id,cell:f.other.cell,intent:'raid'});
 const order=formations(f.s)[0].order;
 f.s={...f.s,military:{...f.s.military,wars:f.s.military.wars.map(row=>({...row,status:'peace',since:f.s.day,truceUntil:f.s.day+90}))}};
 f.tick(order.due-f.s.day);
 assert.equal(formations(f.s)[0].phase,'returning');
 assert.ok(f.s.events.some(row=>row.text?.includes('war ended')));
 reload(f.s);
});
