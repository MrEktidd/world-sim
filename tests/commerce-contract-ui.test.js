import test from 'node:test';
import assert from 'node:assert/strict';
import {currentContractIndex} from '../src/game-ui/commerce.js';
test('contract cancellation resolves current row by terms, not old index or schedule',()=>{
 const first={key:'p',from:'a',to:'b',give:'tools',get:'stone',q:2,k:3,interval:30,due:30};
 const sibling={...first,give:'pine-logs'};
 assert.equal(currentContractIndex([sibling,{...first,due:60,lastSkip:'blocked'}],first),1);
 assert.equal(currentContractIndex([sibling],first),-1);
 assert.equal(currentContractIndex([{...first,k:4}],first),-1);
});
