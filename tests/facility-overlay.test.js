import assert from 'node:assert/strict';
import test from 'node:test';
import {GeographicOverlay,sameFacilityPresentation} from '../src/game-ui/geographic-overlay.js';

test('job progress updates live records without rebuilding facility geometry',()=>{
 const overlay=new GeographicOverlay({getContext:()=>({})}),nations=[{id:'owner',color:'#126345'}];
 const first=[{id:'woodshop',definitionId:'woodworking-shelter',name:'Woodshop',ownerId:'owner',
  lifecycle:'planned',position:[0,0],construction:{phase:'building',hours:1}}];
 overlay.bind(first,1180,nations);
 const index=overlay.index;
 overlay.key='unchanged';
 overlay.hits=[{entity:first[0],point:{x:10,y:15}}];
 const progress=[{...first[0],construction:{phase:'building',hours:2}}];
 assert.equal(sameFacilityPresentation(first,progress),true);
 overlay.bind(progress,1180,nations);
 assert.equal(overlay.index,index);
 assert.equal(overlay.key,'unchanged');
 assert.equal(overlay.hit(10,15),progress[0]);
 const completed=[{...progress[0],lifecycle:'established',construction:{phase:'complete',hours:2}}];
 overlay.bind(completed,1180,nations);
 assert.equal(overlay.index,index);
 assert.equal(overlay.key,null);
 overlay.bind([{...completed[0],position:[1,1]}],1180,nations);
 assert.notEqual(overlay.index,index);
});

test('only a visible farm stage transition invalidates the field drawing',()=>{
 const overlay=new GeographicOverlay({getContext:()=>({})});
 overlay.visibleFields=new Map([['field','growing']]);
 overlay.key='cached';
 const farmCycles={field:{maturesDay:20},other:{maturesDay:19}};
 assert.equal(overlay.updateCrops({day:19,farmCycles}),false);
 assert.equal(overlay.key,'cached');
 assert.equal(overlay.updateCrops({day:20,farmCycles}),true);
 assert.equal(overlay.key,null);
});
