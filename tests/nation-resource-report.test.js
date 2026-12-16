import test from 'node:test';
import assert from 'node:assert/strict';
import {vector} from '../src/planet-model.js';
import {importedResources,paintedResources,territoryWeights,generatedShare} from '../src/nation-resource-report.js';

test('resource reports respect political ownership, including brush overlap across a border',()=>{
 const width=360,height=180,index=89*width+180;
 const data=new Uint8Array(width*height*4),ownership=new Uint16Array(width*height);
 data[index*4+2]=data[(index-1)*4+2]=1;
 ownership[index]=1;
 ownership[index-1]=2;
 const surface={width,height,data,ownership,goods:{deposits:[
  {goodId:3,position:[.5,.5]},{goodId:4,position:[-.5,.5]},{goodId:3,position:[.5,.5]}
 ]}};
 assert.deepEqual(importedResources(surface,1),new Map([['3',2]]));
 const center=vector({lon:-.5,lat:.5});
 const strokes=[
  {resource:'copper',radius:.035,phase:0,centers:[center]},
  {resource:'iron',radius:.001,phase:0,centers:[center]},
  {resource:'timber',radius:.035,phase:0,centers:[center]},
  {resource:'fish',radius:.035,phase:0,centers:[center]}
 ];
 assert.deepEqual(paintedResources(surface,1,strokes),new Map([['copper',1]]));
 const territory=territoryWeights(surface,1,2,1);
 assert.equal(generatedShare(Uint8Array.of(255,25),territory),0);
 assert.equal(generatedShare(Uint8Array.of(0,26),territory),1);
});
