// Cold, synthetic large-geography founding comparison. No resource layer: this
// isolates the real cell geometry, suitability scan and legal placement work.
// Regular starting-sites tests and the Amber Sound browser flow cover resources.
import assert from 'node:assert/strict';
import {buildCellData} from '../src/world/cell-data.js';
import {foundation,claim,settlementPosition} from '../src/simulation/foundation.js';
import {command} from '../src/simulation/engine.js';
import {startingSiteSteps} from '../src/game-ui/starting-sites.js';
const large=process.argv.includes('--300k');
const width=large?600:400,height=large?500:250;
const side=.12,offsetX=-width*side/2,offsetY=-height*side/2;
const cells=buildCellData({features:Array.from({length:width*height},(_,id)=>{
 const col=id%width,row=Math.floor(id/width),x=offsetX+col*side,y=offsetY+row*side;
 return {properties:{id,type:'land',suitability:(id*71)%100,elevation:row%80,neighbors:[
  ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
  geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}}; 
})});
const world=foundation(cells,6371);
const state=command(null,{type:'initialize',id:'large-founding',seed:8500},world);
const sites=startingSiteSteps(state,world),start=performance.now();
let next,steps=0,longest=0;
do{
 const before=performance.now();
 next=sites.next();
 longest=Math.max(longest,performance.now()-before);
 steps++;
}while(!next.done);
assert.equal(next.value.length,4);
assert.equal(new Set(next.value.map(site=>site.id)).size,4);
for(const site of next.value){
 assert.ok(claim(world,site.id,state.rules,state.owners).ids.length);
 assert.deepEqual(settlementPosition(world.cells,site.id),site.position);
}
assert.equal(Object.keys(state.owners).length,0);
console.log(JSON.stringify({cells:width*height,choices:next.value.length,timingMs:+(performance.now()-start).toFixed(2),longestStepMs:+longest.toFixed(2),steps}));
