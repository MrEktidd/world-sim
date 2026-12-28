import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('browser suites are discoverable without the optional browser driver',()=>{
 const result=spawnSync(process.execPath,['tests/browser-smoke.mjs','--list'],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(result.stdout.trim().split('\n'),['rendering','campaign','gamebar','council','first-generation','geography','production','population','logistics','regional','regional-seats','government-gamebar','delegation-draft','cultivation','release-updates']);
});
test('an unknown browser suite fails rather than silently running no smoke tests',()=>{
 const result=spawnSync(process.execPath,['tests/browser-smoke.mjs','bad-suite'],{encoding:'utf8'});
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/Unknown browser suite "bad-suite"/);
});
