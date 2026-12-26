import test from 'node:test';
import assert from 'node:assert/strict';
import {firstContactHint,visibleCampaign} from '../src/game-ui/contacts.js';

test('political hint appears only for founded worlds with undiscovered rivals',()=>{
 const state={playerId:'home',nations:[{id:'home'},{id:'other'}],
  facilities:[],settlements:[],owners:{},events:[],council:{relations:{}}};
 assert.equal(firstContactHint(undefined,4),false);
 assert.equal(firstContactHint({...state,playerId:null},4),false);
 assert.equal(firstContactHint({...state,nations:[state.nations[0]]},4),false);
 assert.equal(firstContactHint(state,3),false);
 assert.equal(firstContactHint(state,4),true);
 assert.equal(firstContactHint(state,4,visibleCampaign(state)),true);
 assert.equal(firstContactHint({...state,council:{relations:{other:{}}}},4),false);
});
