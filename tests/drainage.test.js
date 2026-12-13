import test from 'node:test';
import assert from 'node:assert/strict';
import {floodDrainage,routeRiverNetwork,STAGE_SCALE} from '../src/drainage.js';
import {buildPoolAtlas} from '../src/drainage-pools.js';
import {deriveRivers,makeRiver} from '../src/river-model.js';
import {buildRiverAtlas} from '../src/river-geometry.js';

test('the flood goes through a low pass around a ridge',()=>{
 const width=7,height=7;
 const levels=new Int32Array(width*height).fill(5);
 for(let y=0;y<height;y++)levels[y*width+3]=70;
 const pass=4*width+3;
 levels[pass]=6;
 const start=2*width+1,end=2*width+5;
 levels[start]=12;levels[end]=0;
 const flood=floodDrainage({width,height,levels,kind:new Uint8Array(levels.length).fill(1)},[{i:end}],start);
 let previous=Infinity;
 const path=[];
 for(let i=start;i>=0;i=flood.receiver[i]){
  assert.ok(flood.stage[i]<=previous);
  path.push(i);previous=flood.stage[i];
 }
 assert.ok(path.includes(pass));
 assert.equal(path.at(-1),end);
 assert.equal(flood.stage[start],12);
});

function world(model){
 const width=64,height=32,data=new Uint8Array(width*height*4);
 for(let i=0;i<width*height;i++)data[i*4+2]=1;
 return {width,height,data,riverModel:model};
}

test('a closed basin forms one flat lake at its lowest spill and resumes downstream',async()=>{
 const model=[makeRiver('reach',[[2048.2,1024],[2048.7,1024],[2049.7,1024]],{})];
 const result=await routeRiverNetwork(world(model),{radiusM:6371000},points=>{
  const out=new Float32Array(points.length/2);
  for(let i=0;i<out.length;i++){
   const x=points[i*2]-2048.27,y=points[i*2+1]-1024,r=Math.hypot(x,y);
   out[i]=r<.15?.09:r<.25?(x>0&&Math.abs(y)<.044?.28:.47):Math.max(.03,.16-x*.05);
  }
  return out;
 });
 assert.equal(result.routed,1);
 assert.equal(result.lakeCount,1);
 assert.equal(result.basins.length,1);
 assert.equal(result.basins[0].level,.28);
 assert.ok(result.basins[0].area>0&&result.basins[0].aspect>0);
 assert.ok(result.pools.length>20);
 assert.ok(result.pools.every(cell=>cell.level===.28*STAGE_SCALE));
 const stages=result.model[0].stages;
 assert.ok(stages.every((v,i)=>i===0||v<=stages[i-1]));
 assert.ok(stages.at(-1)<.2);
 const poolAtlas=buildPoolAtlas(result.pools);
 assert.ok(poolAtlas.data[0]>0);
 assert.ok(poolAtlas.data.some(word=>(word&0xfffff)===.28*STAGE_SCALE+1));
 assert.deepEqual(model[0].nodes,[[2048.2,1024],[2048.7,1024],[2049.7,1024]]);
 const river=deriveRivers(result.model,64,32);
 assert.ok(river.stages.every((v,i)=>i%2===0||v<=river.stages[i-1]));
 assert.ok(buildRiverAtlas(river.segments,river.stages).records.some(v=>Math.abs(v-.28)<1e-6));
});

test('a tributary inherits the downstream elevation and joins the actual routed parent',async()=>{
 const main=makeRiver('1',[[2048,1024],[2049.4,1024]],{});
 const tributary=makeRiver('2',[[2048.7,1023.5],[2048.7,1024]],{parent:1});
 const result=await routeRiverNetwork(world([tributary,main]),{radiusM:6371000},points=>{
  const out=new Float32Array(points.length/2);
  for(let i=0;i<out.length;i++)out[i]=.6-(points[i*2]-2048)*.17+Math.abs(points[i*2+1]-1024)*.18;
  return out;
 });
 const [branch,parent]=result.model;
 const where=parent.nodes.findIndex(n=>n[0]===branch.nodes.at(-1)[0]&&n[1]===branch.nodes.at(-1)[1]);
 assert.ok(where>=0);
 assert.equal(branch.stages.at(-1),parent.stages[where]);
});

test('lake tiles wrap at the dateline',()=>{
 const atlas=buildPoolAtlas([{x:0,y:1024,dx:.044,dy:.04,level:400000}]);
 const names=Array.from({length:atlas.data[0]},(_,i)=>atlas.data[i*2+2]).filter(Boolean);
 assert.ok(names.some(k=>(k-1)%8192===8191));
 assert.ok(names.some(k=>(k-1)%8192===0));
});

test('a spill contour crosses a drainage cell at a subcell slope',()=>{
 const atlas=buildPoolAtlas([{x:2048.25,y:1024.25,dx:.10,dy:.10,level:420000,
  corners:[410000,420000,420000,430000]}]);
 const index=Array.from({length:atlas.data[0]},(_,i)=>i).find(i=>atlas.data[i*2+2]);
 const start=atlas.data[index*2+3];
 const depth=(x,y)=>(atlas.data[start+(y+2)*36+x+2]>>>20)-2048;
 assert.ok(depth(14,14)>0);
 assert.ok(depth(17,17)<0);
 assert.equal(depth(14,17),0);
 assert.equal(depth(17,14),0);
});
