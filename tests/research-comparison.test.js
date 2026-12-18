import test from 'node:test';
import assert from 'node:assert/strict';
import {graph} from '../src/definitions/technologies.js';
import {researchBlockers,researchCardComparison} from '../src/game-ui/research-comparison.js';
import {durationLabel} from '../src/game-ui/research-crew.js';

test('research cards distinguish alternatives, alternative costs, and inherited knowledge',()=>{
 const state={inventories:{},facilities:[]},nation={id:'nation',capitalId:'capital'};
 const view={points:{'seasonal-rounds':{rp:100,xp:200}},known:new Set(),nation};
 const signal=researchCardComparison(graph.get('signals'),'Locked',view,state);
 assert.equal(signal.blocker,'Requires either Coordinated drives or Shoal tracking');
 assert.match(signal.cost,/6[,]?800 RP/);
 assert.equal(researchBlockers(graph.get('signals'),state,nation,new Set(['beats'])).needed,0);
 const apprentices=researchBlockers(graph.get('apprentices'),state,nation,new Set(['signals']));
 assert.equal(apprentices.needed,1);
 assert.deepEqual(apprentices.prerequisites.map(row=>row.id),['axes','field-notes']);
 const rounds=researchCardComparison(graph.get('seasonal-rounds'),'Available',view,state);
 assert.match(rounds.cost,/1[,]?700 RP left or 2[,]?800 XP left/);
 assert.equal(rounds.blocker,'');
 assert.deepEqual(researchCardComparison(graph.get('gathering'),'Inherited',{...view,known:new Set(['gathering'])},state),{cost:'',blocker:''});
});

test('research duration uses the same 30-day months and 360-day years as the campaign clock',()=>{
 assert.equal(durationLabel(950),'2 yr 7 mo 20 d');
 assert.equal(durationLabel(317),'10 mo 17 d');
});
