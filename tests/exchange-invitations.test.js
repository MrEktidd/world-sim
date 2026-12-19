import test from 'node:test';
import assert from 'node:assert/strict';
import {invitationBlocker,validExchange} from '../src/simulation/exchange.js';

const offer={day:14,key:'rival',from:'home',to:'away',give:'dried-apples',q:2,get:'stone',k:1};
const state=(invitation,day=14)=>({day,playerId:'ours',council:{relations:{rival:{}},invitations:[invitation]},
 settlements:[{id:'home',ownerId:'ours'},{id:'away',ownerId:'rival'}]});

test('legacy and bounded food scarcity requests can be loaded, contradictory requests cannot',()=>{
 assert.ok(validExchange(state(offer)));
 assert.ok(validExchange(state({...offer,need:{kind:'food',days:1}})));
 assert.equal(validExchange(state({...offer,need:{kind:'food',days:15}})),false);
 assert.equal(validExchange(state({...offer,give:'pine-billets',need:{kind:'food',days:1}})),false);
 assert.equal(validExchange(state({...offer,need:{kind:'food',days:1},get:'cooked-fish'})),false);
});

test('pending legacy invitations reject stale or edited identities without touching an inventory',()=>{
 const terms={...offer,invitationDay:offer.day};
 assert.equal(invitationBlocker(state(offer),null,terms),null);
 assert.match(invitationBlocker(state(offer,56),null,terms),/no longer available/);
 assert.match(invitationBlocker(state(offer),null,{...terms,invitationDay:13}),/no longer available/);
 assert.match(invitationBlocker(state(offer),null,{...terms,k:2}),/no longer available/);
});
