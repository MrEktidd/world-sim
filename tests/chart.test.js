import test from 'node:test';
import assert from 'node:assert/strict';
import {chartNumber,chartScale} from '../src/game-ui/chart.js';

test('chart scales label counts with readable whole-number ticks, including all-zero populations',()=>{
 assert.deepEqual(chartScale([0,4,1,2]).ticks,[0,1,2,3,4]);
 assert.deepEqual(chartScale([0,0]).ticks,[0,1]);
 assert.deepEqual(chartScale([21,17,1]).ticks,[0,10,20,30]);
 const scale=chartScale([0,1000000]);
 assert.equal(scale.position(0),0);
 assert.equal(scale.position(1000000),100);
});

test('chart scales handle fractional and signed observations without clipping',()=>{
 const signed=chartScale([-.6,0,.3]);
 assert.ok(signed.min<=-.6&&signed.max>=.3);
 assert.equal(signed.position(signed.min),0);
 assert.equal(signed.position(signed.max),100);
 assert.ok(signed.position(0)>0&&signed.position(0)<100);
 assert.deepEqual(chartScale([-5,-1]).ticks,[-6,-4,-2,0]);
 assert.deepEqual(chartScale([.1,.2]).ticks,[0,.05,.1,.15,.2]);
});

test('small chart values get distinct tick labels rather than all rounding to zero',()=>{
 const values=[0,.001,.002,.003];
 assert.equal(new Set(values.map(chartNumber)).size,values.length);
});
