import test from 'node:test';
import assert from 'node:assert/strict';
import {researchGamebarReport,researchGamebarCategory} from '../src/game-ui/gamebar-research.js';
import {progressFraction} from '../src/game-ui/progress-indicator.js';
import {projectedResearch} from '../src/simulation/research.js';
import {researchId} from '../src/simulation/economy.js';
import {command,advanceCampaign} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {withRemainingResearch} from './research-fixture.js';

const world=foundation(buildCellData({features:[0,1].map(id=>({
 properties:{id,type:'land',neighbors:[1-id]},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
}))}),1180);
const initial=()=>command(command(null,{type:'initialize',id:'gamebar-research',seed:25},world),
 {type:'found',cell:0,nation:'Vale',capital:'Hearthside',color:'#6f8faf'},world);
const act=(state,type,options={})=>command(state,{type,...options},world);

test('no active project has no fictitious ETA, progress or generated points',()=>{
 const r=researchGamebarReport(initial());
 assert.equal(r.project,null);assert.equal(r.eta,null);assert.equal(r.rate,0);
 assert.equal(researchGamebarCategory.page,'research');
 assert.match(researchGamebarCategory.ariaLabel({state:initial()}),/no active project/);
});

test('active project ETA agrees with staffing, actual daily RP and engine progress',()=>{
 let state=act(initial(),'start-research',{id:'fishing',workers:2});
 let r=researchGamebarReport(state);
 assert.equal(r.name,'Fishing Methods');assert.equal(r.town,'Hearthside');
 assert.equal(r.rpTarget,2400);assert.equal(r.workers,2);
 assert.equal(r.rate,projectedResearch(state,state.nations.find(n=>n.id===state.playerId)));
 assert.equal(r.rate,16);assert.equal(r.eta,150);assert.equal(r.lastRP,0);
 state=advanceCampaign(state,1,world);r=researchGamebarReport(state);
 assert.equal(r.rp,16);assert.equal(r.lastRP,16);assert.equal(r.eta,149);
 assert.equal(researchGamebarCategory.value({state}),'Fishing Methods');
 assert.ok(researchGamebarCategory.detail({state}).rows.some(row=>row[0]==='Estimated completion'&&row[1]==='~149 days'));
});

test('pausing or removing all staff preserves research progress without invented ETA',()=>{
 let state=act(initial(),'start-research',{id:'cultivation',workers:2});
 state=advanceCampaign(state,1,world);
 state=act(state,'pause-research',{paused:true});
 let r=researchGamebarReport(state);
 assert.equal(r.status,'Paused');assert.equal(r.rp,16);assert.equal(r.rate,0);
 assert.equal(r.eta,null);assert.equal(r.workers,0);
 state=act(state,'pause-research',{paused:false,workers:0});
 r=researchGamebarReport(state);
 assert.equal(r.status,'No researchers assigned');assert.equal(r.rp,16);assert.equal(r.eta,null);
 state=act(state,'assign-workers',{holderId:researchId(state.playerId),workers:4});
 r=researchGamebarReport(state);
 assert.equal(r.status,'Researching');assert.equal(r.rate,32);
 assert.equal(r.eta,Math.ceil((7600-16)/32));
});

test('XP is an independent route and is not added to RP or extrapolated into a date',()=>{
 let state=act(initial(),'start-research',{id:'seasonal-rounds',workers:2});
 const row=state.research[state.playerId];
 state={...state,research:{...state.research,[state.playerId]:{
  ...row,progress:{...row.progress,'seasonal-rounds':{rp:180,xp:2900}},
  rates:{'seasonal-rounds':{rp:16,xp:100}}
 }}};
 const r=researchGamebarReport(state);
 assert.equal(r.rp,180);assert.equal(r.xp,2900);assert.equal(r.xpTarget,3000);
 assert.equal(r.eta,102);assert.equal(progressFraction(r.rp,r.rpTarget),.1);
 const detail=researchGamebarCategory.detail({state});
 assert.ok(detail.rows.some(row=>row[0]==='Alternatively, practical discovery'));
 assert.match(detail.note,/separate paths/);
});

test('completion and cancellation return to idle, while progress fractions are bounded',()=>{
 let state=act(initial(),'start-research',{id:'fishing',workers:1});
 state=advanceCampaign(withRemainingResearch(state,'fishing',1),1,world);
 assert.equal(researchGamebarReport(state).project,null);
 state=act(state,'start-research',{id:'cultivation',workers:1});
 state=act(state,'cancel-research');
 assert.equal(researchGamebarReport(state).project,null);
 assert.equal(progressFraction(2,10),.2);
 assert.equal(progressFraction(-2,10),0);
 assert.equal(progressFraction(20,10),1);
 assert.equal(progressFraction(3,0),0);
 assert.equal(progressFraction(NaN,50),0);
});
