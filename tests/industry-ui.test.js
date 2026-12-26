import test from 'node:test';
import assert from 'node:assert/strict';
import {nextHouseholdReplacement,workshopCrewStatus} from '../src/game-ui/industry.js';

test('household replacement uses the earliest still-issued cohort, not the service-life constant',()=>{
 const town={domestic:{issued:{household:{lots:[{expires:1,amount:9},{expires:5,amount:4},{expires:8,amount:5}]}}}};
 assert.deepEqual(nextHouseholdReplacement({day:62},town,{id:'household'}),{day:150,amount:4,date:{year:1,month:6,day:1}});
 assert.equal(nextHouseholdReplacement({day:240},town,{id:'household'}),null);
 assert.equal(nextHouseholdReplacement({day:62},{},{id:'household'}),null);
});

test('workshop crew readout distinguishes covered work from blocked work without implying another free worker',()=>{
 const report={workers:2,status:'Stock target met'};
 assert.match(workshopCrewStatus(report,{},[{status:'Stock target met'},{status:'Paused'}]),/No active order.*remains assigned/);
 assert.match(workshopCrewStatus(report,{},[{status:'Stock target met'},{status:'Missing inputs'}]),/No batch can start.*remains assigned/);
 assert.equal(workshopCrewStatus({workers:0,status:'No crew assigned'},{},[]),null);
 assert.equal(workshopCrewStatus(report,{batch:{}},[]),null);
 assert.equal(workshopCrewStatus({workers:2,status:'Ready for the next day'},{},[]),null);
});
