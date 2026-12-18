import test from 'node:test';
import assert from 'node:assert/strict';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {researchId} from '../src/simulation/economy.js';

const twoCellWorld=()=>foundation(buildCellData({features:[0,1].map(id=>({
 properties:{id,type:'land',neighbors:[1-id]},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
}))}),1180);

test('paused staffing survives a save; switching preserves both projects without duplicating same-day labour',()=>{
 const world=twoCellWorld();
 let state=command(null,{type:'initialize',id:'research-crew',seed:1},world);
 const run=(type,params)=>state=command(state,{type,...params},world);
 run('found',{cell:0,nation:'Vale',capital:'Hearth',color:'#5c789a'});
 const id=state.playerId,town=state.settlements[0].id,holder=researchId(id);
 const row=()=>state.research[id];
 run('start-research',{id:'cultivation',workers:5});
 state=advanceCampaign(state,1,world);
 assert.equal(row().progress.cultivation.rp,40);
 run('pause-research',{paused:true});
 assert.equal(row().project.resumeWorkers,5);
 assert.equal(state.assignments[holder],undefined);
 state=restore(structuredClone(state),world);
 run('pause-research',{paused:false});
 assert.equal(state.assignments[holder].workers,5);
 assert.equal(state.worksiteLabour.hours[town],40);
 const debited=state.worksiteLabour.crews[holder];
 run('start-research',{id:'fishing',carryCrew:true});
 assert.equal(state.worksiteLabour.crews[holder],debited);
 assert.equal(state.assignments[holder].workers,5);
 assert.equal(state.worksiteLabour.hours[town],40);
 state=advanceCampaign(state,1,world);
 assert.equal(row().progress.fishing.rp,40);
 assert.equal(row().progress.cultivation.rp,40);
 run('start-research',{id:'cultivation',carryCrew:false});
 assert.equal(state.assignments[holder],undefined);
 run('assign-workers',{holderId:holder,workers:5});
 run('pause-research',{paused:true});
 run('update-demographics',{settlementId:town,cohorts:{30:2}});
 run('pause-research',{paused:false});
 assert.equal(state.assignments[holder].workers,2);
 assert.equal(row().progress.cultivation.rp,40);
 assert.equal(row().progress.fishing.rp,40);
});

test('switching with an exact crew keeps spent hours and cannot claim busy workers',()=>{
 const world=twoCellWorld();
 let state=command(null,{type:'initialize',id:'chosen-research-crew',seed:1},world);
 const run=(type,params)=>state=command(state,{type,...params},world);
 run('found',{cell:0,nation:'Vale',capital:'Hearth',color:'#5c789a'});
 const id=state.playerId,town=state.settlements[0].id,holder=researchId(id);
 run('update-demographics',{settlementId:town,cohorts:{30:6}});
 run('start-research',{id:'cultivation',settlementId:town,workers:5});
 state=advanceCampaign(state,1,world);
 assert.equal(state.research[id].progress.cultivation.rp,40);
 run('start-research',{id:'fishing',settlementId:town,workers:6,carryCrew:true});
 assert.equal(state.assignments[holder].workers,6);
 assert.equal(state.worksiteLabour.crews[holder],40);
 assert.equal(state.worksiteLabour.hours[town],40);
 const before=state;
 assert.throws(()=>run('start-research',{id:'cultivation',settlementId:town,workers:7,carryCrew:true}),/too few unassigned eligible workers/);
 assert.throws(()=>run('start-research',{id:'cultivation',settlementId:town,workers:9,carryCrew:true}),/valid workplace staffing level/);
 assert.equal(state,before);
 run('start-research',{id:'cultivation',settlementId:town,workers:3,carryCrew:true});
 assert.equal(state.assignments[holder].workers,3);
 assert.equal(state.worksiteLabour.crews[holder],20);
 assert.equal(state.worksiteLabour.hours[town],40);
 state=advanceCampaign(state,1,world);
 assert.equal(state.research[id].progress.cultivation.rp,64);
});
