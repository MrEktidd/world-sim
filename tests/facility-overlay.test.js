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


test('cloned worker coordinates preserve geometry, but actual region and location changes invalidate it',()=>{
 const site={id:'harvest',position:[0,0],region:{type:'polygon',vertices:[[0,0],[1,0],[1,1]]},
  lifecycle:'established',definitionId:'hunting-ground'};
 const before=[site],after=structuredClone(before);
 assert.equal(sameFacilityPresentation(before,after),true);
 after[0].region.vertices[0]=[0,1];
 assert.equal(sameFacilityPresentation(before,after),false);
 const circle=[{...site,region:{type:'circle',radiusM:500}}],clone=structuredClone(circle);
 assert.equal(sameFacilityPresentation(circle,clone),true);
 clone[0].region.radiusM=501;
 assert.equal(sameFacilityPresentation(circle,clone),false);
});
