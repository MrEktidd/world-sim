import {withRemainingResearch} from './research-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileGraph,graph,meets,productivity} from '../src/definitions/technologies.js';
import {activityLog,experience,researchDay} from '../src/simulation/research.js';
import {researchId,workforceReport} from '../src/simulation/economy.js';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {layout} from '../src/game-ui/research.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'learning',seed:25},world);
 const run=(type,options)=>state=command(state,{type,...options},world);
 run('found',{cell:0,nation:'Vale',capital:'Hearthside',color:'#6f8faf'});
 const id=state.playerId,town=state.settlements[0],holderId=researchId(id);
 return {world,run,id,town,holderId,get state(){return state;},get row(){return state.research[id];},
  tick:days=>state=advanceCampaign(state,days,world),load:s=>state=restore(structuredClone(s),world)};
}

test('graph rejects bad content and evaluates ALL, ANY and AT LEAST',()=>{
 const a={id:'a',category:'science',rp:10},b={...a,id:'b',prerequisites:['a']};
 assert.throws(()=>compileGraph([a,a]),/Duplicate/);
 assert.throws(()=>compileGraph([b]),/Invalid prerequisite/);
 assert.throws(()=>compileGraph([{...a,prerequisites:['b']},b]),/Circular/);
 assert.throws(()=>compileGraph([a,{...b,condition:'atLeast',minimum:2}]),/Impossible/);
 assert.throws(()=>compileGraph([{...a,effects:[{type:'policy'}]}]),/Unsupported/);
 assert.equal(meets(graph.get('wedges'),new Set(['stone-tools'])),false);
 assert.ok(meets(graph.get('signals'),new Set(['shoals'])));
 assert.ok(meets(graph.get('apprentices'),new Set(['field-notes','axes'])));
 assert.equal(meets(graph.get('apprentices'),new Set(['axes'])),false);
});

test('large graph compilation and layout avoid recursive traversal',()=>{
 const rows=Array.from({length:10000},(_,i)=>({id:'a'+i,category:'food',rp:1,prerequisites:i?['a'+(i-1)]:[]}));
 const {order,graph}=compileGraph(rows.reverse());
 assert.equal(layout(order.map(id=>graph.get(id))).points.get('a9999').depth,9999);
});

test('retention, staffing, same-day switching, cancellation and reload preserve effort',()=>{
 const f=fixture(),{run,holderId,town}=f;
 run('start-research',{id:'cultivation',workers:2});
 run('set-retention',{holderId,retention:'high'});
 f.tick(1);f.load(f.state);
 const report=workforceReport(f.state,town);
 assert.equal(report.categories.find(c=>c.id==='research').workers,2);
 assert.equal(report.workplaces[0].site.retention,'high');
 assert.equal(f.row.progress.cultivation.rp,16);
 run('start-research',{id:'fishing',workers:0});
 assert.equal(f.state.worksiteLabour.idle[town.id],16);
 assert.equal(f.state.assignments[holderId],undefined);
 f.tick(1);
 assert.equal(f.row.progress.fishing,undefined);
 run('cancel-research');
 run('start-research',{id:'cultivation',workers:8});
 assert.equal(f.row.progress.cultivation.rp,16);
 f.load(withRemainingResearch(f.state,'cultivation',80));f.tick(2);
 assert.equal(f.row.project,null);
 assert.equal(f.state.worksiteLabour.idle[town.id],16);
 assert.equal(f.state.worksiteLabour.hours[town.id],16);
 assert.deepEqual(f.row.rewards,['cultivation']);
 assert.throws(()=>run('start-research',{id:'field-notes'}));
 f.load(f.state);
});

test('legacy days become unstaffed effort without free work or completion',()=>{
 const f=fixture();
 f.tick(5);
 const old={...f.state,version:14,research:{[f.id]:{project:{id:'fishing',days:4,paused:false},rewards:[]}}};
 f.load(old);f.tick(2);
 assert.equal(f.row.progress.fishing.rp,32);
 f.run('assign-workers',{holderId:f.holderId,workers:1});
 f.tick(3);
 assert.equal(f.row.progress.fishing.rp,56);
 assert.ok(!f.state.nations[0].knowledge.includes('fishing'));
 assert.equal(f.state.facilities.length,0);
 f.load(f.state);
 old.research[f.id].project.days=old.day+1;
 assert.throws(()=>f.load(old));
});

test('aggregated practice has diminishing returns and cannot bypass prerequisites',()=>{
 const f=fixture(),log=activityLog();
 log.record(f.id,'hours:farm',20);
 log.record(f.id,'hours:farm',40);
 assert.equal(log.totals.get(f.id).get(graph.get('field-notes')),60);
 assert.ok(experience(60,24)<2*experience(30,24));
 assert.ok(!researchDay(f.state,log.totals).nations[0].knowledge.includes('field-notes'));
});

for(const simultaneous of [false,true])test('XP completes an active project once, RP tie = '+simultaneous,()=>{
 const f=fixture(),log=activityLog(),id='seasonal-rounds';
 f.run('start-research',{id});
 const state=structuredClone(f.state);
 state.research[f.id].progress[id]={rp:simultaneous?graph.get(id).rp-8:0,xp:graph.get(id).xp-1};
 log.record(f.id,'hours:food-gathering',8);
 const result=researchDay(state,log.totals);
 f.load(result);f.tick(1);
 const next=researchDay(f.state,log.totals);
 assert.equal(next.research[f.id].project,null);
 assert.equal(next.assignments[f.holderId],undefined);
 assert.equal(next.worksiteLabour.idle[f.town.id],8);
 assert.deepEqual(next.events.filter(e=>e.technology===id).map(e=>e.type),[simultaneous?'research-complete':'discovery']);
 assert.equal(productivity(next.nations[0],'food-gathering'),1.12);
 assert.equal(productivity(f.load(next).nations[0],'food-gathering'),1.12);
});

test('research retention competes with other jobs during workforce cuts',()=>{
 const f=fixture();
 const timber={id:'crew',definitionId:'wood-gathering',name:'Timber',lifecycle:'established',settlementId:f.town.id,ownerId:f.id};
 f.run('start-research',{id:'fishing',workers:2});
 const base={...f.state,facilities:[timber]};
 const staffed=command(base,{type:'assign-workers',holderId:'crew',workers:2},f.world);
 for(const retention of ['low','high']){
  const ranked=command(staffed,{type:'set-retention',holderId:f.holderId,retention},f.world);
  const reduced=command(ranked,{type:'update-demographics',settlementId:f.town.id,cohorts:{30:2}},f.world);
  assert.deepEqual(Object.keys(reduced.assignments),[retention==='high'?f.holderId:'crew']);
 }
});

test('preservation practice pools hunting and fishing after learning granaries',()=>{
 const f=fixture(),log=activityLog();
 log.record(f.id,'hours:hunting',12);
 log.record(f.id,'hours:fishing',12);
 const progress=state=>researchDay(state,log.totals).research[f.id].progress['food-preservation'];
 assert.equal(progress(f.state),undefined);
 const trained={...f.state,nations:f.state.nations.map(n=>({...n,knowledge:[...n.knowledge,'granaries']}))};
 assert.equal(progress(trained).xp,experience(24,24));
});
