import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {availableDepartments} from '../src/game-ui/departments.js';
import {summarizeSettlementTrends} from '../src/game-ui/settlement-trends.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';

const pageIds=context=>availableDepartments(context).flatMap(department=>department.pages.map(page=>page.id));
test('research unlocks a usable report at completion, with no duplicate unlock state on reload',()=>{
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'records',seed:12},world);
 state=command(state,{type:'found',cell:0,nation:'Vale',capital:'Haven',color:'#6879a0'},world);
 const ctx=()=>({founded:true,nation:state.nations[0]});
 const before=availableDepartments(ctx()).map(d=>d.id);
 assert.deepEqual(before.filter(id=>['trade','government','military','diplomacy'].includes(id)).sort(),['diplomacy','government','military','trade']);
 const economy=availableDepartments(ctx()).find(d=>d.id==='economy');
 assert.deepEqual(economy.pages.map(p=>p.id),['stockpile','food-overview','national-economy','industry'],
  'Economy retains the stockpile landing page while grouping the relocated pages');
 assert.ok(!availableDepartments(ctx()).find(d=>d.id==='atlas').pages.some(p=>['national-economy','industry'].includes(p.id)));
 for(const page of ['overview','logistics','workforce','demographics','research'])assert.ok(pageIds(ctx()).includes(page));
 assert.ok(!pageIds(ctx()).includes('settlement-trends'));
 state=command(state,{type:'start-research',id:'record-keeping',workers:5},world);
 for(let i=0;i<74;i++)state=advanceCampaign(state,1,world);
 assert.ok(!pageIds(ctx()).includes('settlement-trends'));
 state=advanceCampaign(state,1,world);
 assert.ok(pageIds(ctx()).includes('settlement-trends'));
 assert.equal(state.events.filter(e=>e.technology==='record-keeping').length,1);
 state=restore(structuredClone(state),world);
 assert.ok(pageIds(ctx()).includes('settlement-trends'));
 assert.equal(state.events.filter(e=>e.technology==='record-keeping').length,1);
});

test('settlement trends distinguish missing records from zero residents and bound the window',()=>{
 const first={day:30,population:9,workforce:5,births:2,naturalDeaths:1,hungerDeaths:0};
 const state={day:90,populationDynamics:{
  a:{history:[first,{...first,day:90}]},b:{history:[{...first,day:90,population:3,births:0,hungerDeaths:1}]}
 }};
 const rows=summarizeSettlementTrends(state,[{id:'a'},{id:'b'}]);
 assert.deepEqual(rows.map(r=>[r.day,r.coverage,r.population,r.naturalChange]),
  [[30,1,9,1],[60,0,undefined,undefined],[90,2,12,-1]]);
 assert.equal(summarizeSettlementTrends({day:999990},[]).length,12);
});
