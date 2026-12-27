import test from 'node:test';
import assert from 'node:assert/strict';
import {delegationDraftReview} from '../src/game-ui/national-economy.js';

const current={roles:['housing','staff'],keepFree:4,carriers:2,priority:'building',housingTarget:60};
const baseline=JSON.stringify({...current,roles:['housing','staff']});
const draft=policy=>({baseline,policy:{...current,...policy}});

test('local authority review allows lowering or removing housing but blocks new work authority while office inactive',()=>{
 assert.equal(delegationDraftReview(current,draft({housingTarget:60}),false).blocked,false);
 assert.equal(delegationDraftReview(current,draft({housingTarget:48}),false).blocked,false);
 assert.equal(delegationDraftReview(current,draft({roles:['staff']}),false).blocked,false);
 assert.equal(delegationDraftReview(current,draft({housingTarget:72}),false).housingBlocked,true);
 assert.equal(delegationDraftReview(current,draft({housingTarget:72}),true).blocked,false);
 const noHousing={...current,roles:['staff']};
 const newDraft={baseline:JSON.stringify(noHousing),policy:current};
 assert.equal(delegationDraftReview(noHousing,newDraft,false).blocked,true);
});

test('unchanged authorization survives immutable refresh; external policy change needs explicit review before save',()=>{
 const edited=draft({keepFree:8});
 assert.equal(delegationDraftReview({...current,roles:['staff','housing']},edited,true).changed,false);
 const intervening={...current,priority:'food'};
 assert.equal(delegationDraftReview(intervening,edited,true).changed,true);
 assert.equal(edited.policy.keepFree,8,'Unsaved user input is not changed by the review');
 assert.equal(delegationDraftReview(intervening,{...edited,baseline:JSON.stringify(intervening)},true).blocked,false);
});
