import test from 'node:test';
import assert from 'node:assert/strict';
import {dockWidths} from '../src/studio/dock-widths.js';

const columns=({left,center,right})=>[left,center,right];
test('either open dock can claim the whole workspace after the rail',()=>{
 assert.deepEqual(columns(dockWidths(1533,2000,null)),[1533,0,0]);
 assert.deepEqual(columns(dockWidths(1533,null,2000,'right')),[0,0,1533]);
 assert.deepEqual(columns(dockWidths(1533,null,null)),[0,1533,0]);
});

test('docks can split the full body or leave a gap for the map',()=>{
 assert.deepEqual(columns(dockWidths(1500,750,750)),[750,0,750]);
 assert.deepEqual(columns(dockWidths(1500,450,400)),[450,650,400]);
});

test('the dragged dock gains space without crossing the other dock or rail',()=>{
 assert.deepEqual(columns(dockWidths(1500,1500,600)),[1230,0,270]);
 assert.deepEqual(columns(dockWidths(1500,600,1500,'right')),[300,0,1200]);
 assert.deepEqual(columns(dockWidths(310,900,900,'right')),[300,0,10]);
});
